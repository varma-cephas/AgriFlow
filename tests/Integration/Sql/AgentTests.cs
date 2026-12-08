using System.Net;
using System.Net.Http.Json;
using backend.Models.Admin;
using backend.Models.Agent;
using backend.Services;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class AgentTests(SqlServerFixture fx)
    {
        private static string Digits(int length) =>
            string.Concat(Enumerable.Range(0, length).Select(_ => Random.Shared.Next(0, 10)));

        private static RegisterNonDigitalFarmerRequest NewFarmer(string? nationalId = null, bool consent = true)
        {
            var suffix = Guid.NewGuid().ToString("N")[..8];
            return new RegisterNonDigitalFarmerRequest(
                FullName: $"Mukamana Test {suffix}",
                Phone: $"07{Digits(8)}",
                NationalId: nationalId ?? $"1{Digits(15)}",
                LandUpi: $"8/88/88/{suffix}",
                Village: "Ryabega",
                PreferredLanguage: "Kinyarwanda",
                FarmName: $"Agent Farm {suffix}",
                Province: "Eastern",
                District: "Nyagatare",
                FarmSizeAcres: 2m,
                ConsentConfirmed: consent);
        }

        /// <summary>Admin asks the seeded agent to visit a fresh farm. Returns (farmerId, visitId).</summary>
        private async Task<(int FarmerId, int VisitId)> RequestVisitAsync(HttpClient admin)
        {
            var farmerId = await AdminScenario.CreateFarmAsync(fx);
            var agentId = await AdminScenario.UserIdAsync(fx, FarmScenario.Agent);
            await FarmScenario.ExpectAsync(await admin.PostAsJsonAsync($"/api/admin/verification/farms/{farmerId}/visit-request",
                new CreateFarmVisitRequest { AgentId = agentId, VisitBy = FarmScenario.KigaliToday.AddDays(5) }), HttpStatusCode.Created);
            await using var db = fx.CreateDbContext();
            return (farmerId, await db.FarmVisitRequests.Where(v => v.FarmerId == farmerId).Select(v => v.Id).SingleAsync());
        }

        [SkippableFact]
        public async Task RegisteringANonDigitalFarmer_CreatesTheFarm_WithAnAuditRow()
        {
            fx.SkipIfNoDocker();
            var agent = await fx.SignIn.ClientForAsync(FarmScenario.Agent);
            var agentId = await AdminScenario.UserIdAsync(fx, FarmScenario.Agent);
            var request = NewFarmer();

            var response = await agent.PostAsJsonAsync("/api/agents/farmers", request);

            await FarmScenario.ExpectAsync(response, HttpStatusCode.Created);
            var created = (await response.Content.ReadFromJsonAsync<RegisterNonDigitalFarmerResponse>())!;
            await using var db = fx.CreateDbContext();
            var farm = await db.FarmerProfiles.AsNoTracking().SingleAsync(f => f.UserId == created.FarmerId);
            Assert.Equal(request.FarmName, farm.FarmName);
            Assert.Equal(agentId, farm.RegisteredByAgentId);
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "FarmerProfile" && a.EntityId == created.FarmerId.ToString() && a.Action == "RegisterNonDigitalFarmer"));
        }

        [SkippableFact]
        public async Task RegisteringWithoutConsent_Returns400()
        {
            fx.SkipIfNoDocker();
            var agent = await fx.SignIn.ClientForAsync(FarmScenario.Agent);
            var request = NewFarmer(consent: false);

            var response = await agent.PostAsJsonAsync("/api/agents/farmers", request);

            await FarmScenario.ExpectAsync(response, HttpStatusCode.BadRequest);
            await using var db = fx.CreateDbContext();
            Assert.False(await db.FarmerProfiles.AnyAsync(f => f.FarmName == request.FarmName));
        }

        [SkippableFact]
        public async Task RegisteringTheSameNationalIdTwice_Returns409()
        {
            fx.SkipIfNoDocker();
            var agent = await fx.SignIn.ClientForAsync(FarmScenario.Agent);
            var nationalId = $"1{Digits(15)}";
            await FarmScenario.ExpectAsync(await agent.PostAsJsonAsync("/api/agents/farmers", NewFarmer(nationalId)), HttpStatusCode.Created);
            var second = NewFarmer(nationalId);

            var response = await agent.PostAsJsonAsync("/api/agents/farmers", second);

            await FarmScenario.ExpectAsync(response, HttpStatusCode.Conflict);
            await using var db = fx.CreateDbContext();
            Assert.False(await db.FarmerProfiles.AnyAsync(f => f.FarmName == second.FarmName));
        }

        [SkippableFact]
        public async Task ConfirmingAFarmVisit_VerifiesTheFarm_AndASecondConfirmReturns400()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var agent = await fx.SignIn.ClientForAsync(FarmScenario.Agent);
            var (farmerId, visitId) = await RequestVisitAsync(admin);
            var body = new ConfirmFarmVisitRequest(FarmScenario.KigaliToday, "Parcel matches the UPI; maize planted.");

            await FarmScenario.ExpectAsync(await agent.PostAsJsonAsync($"/api/agents/farm-visits/{visitId}/confirm", body), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await agent.PostAsJsonAsync($"/api/agents/farm-visits/{visitId}/confirm", body), HttpStatusCode.BadRequest);

            await using var db = fx.CreateDbContext();
            Assert.Equal("Done", await db.FarmVisitRequests.Where(v => v.Id == visitId).Select(v => v.Status).SingleAsync());
            Assert.Equal("Verified", await db.FarmerProfiles.Where(f => f.UserId == farmerId).Select(f => f.VerificationStatus).SingleAsync());
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "FarmVisitRequest" && a.EntityId == visitId.ToString() && a.Action == "ConfirmFarmVisit"));
        }

        [SkippableFact]
        public async Task RejectingAFarmVisit_RejectsTheFarm_WithTheReason()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var agent = await fx.SignIn.ClientForAsync(FarmScenario.Agent);
            var (farmerId, visitId) = await RequestVisitAsync(admin);

            var response = await agent.PostAsJsonAsync($"/api/agents/farm-visits/{visitId}/reject", new RejectFarmVisitRequest("Nobody farms this parcel"));

            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            await using var db = fx.CreateDbContext();
            Assert.Equal("Cancelled", await db.FarmVisitRequests.Where(v => v.Id == visitId).Select(v => v.Status).SingleAsync());
            var farm = await db.FarmerProfiles.AsNoTracking().SingleAsync(f => f.UserId == farmerId);
            Assert.Equal("Rejected", farm.VerificationStatus);
            Assert.Equal("Nobody farms this parcel", farm.RejectionReason);
            Assert.Equal(1, farm.RejectionCount);
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "FarmVisitRequest" && a.EntityId == visitId.ToString() && a.Action == "RejectFarmVisit"));
        }

        [SkippableFact]
        public async Task AFailedFarmVisit_CountsAsARejection_AndTheLastOneBansTheAccount()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var agent = await fx.SignIn.ClientForAsync(FarmScenario.Agent);
            var (farmerId, visitId) = await RequestVisitAsync(admin);

            // One rejection short of the limit
            await using (var db = fx.CreateDbContext())
            {
                var farm = await db.FarmerProfiles.SingleAsync(f => f.UserId == farmerId);
                farm.RejectionCount = AccountRules.MaxVerificationRejections - 1;
                await db.SaveChangesAsync();
            }

            var response = await agent.PostAsJsonAsync($"/api/agents/farm-visits/{visitId}/reject", new RejectFarmVisitRequest("Parcel is someone else's"));

            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            await using var check = fx.CreateDbContext();
            var user = await check.Users.Include(u => u.FarmerProfile).AsNoTracking().SingleAsync(u => u.Id == farmerId);
            Assert.Equal(AccountRules.MaxVerificationRejections, user.FarmerProfile!.RejectionCount);
            Assert.False(user.IsActive);
            Assert.Equal(AccountRules.RejectionBanReason, user.SuspendedReason);
            Assert.True(await check.AuditLogs.AnyAsync(a => a.EntityId == farmerId.ToString() && a.Action == "BanAfterRejections"));
        }

        [SkippableFact]
        public async Task AgentAddsSeedStock_ForAnAssignedFarmer_WithAnAuditRow()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var agent = await fx.SignIn.ClientForAsync(FarmScenario.Agent);
            var agentId = await AdminScenario.UserIdAsync(fx, FarmScenario.Agent);
            var farmerId = await AdminScenario.CreateFarmAsync(fx, "Verified");
            await FarmScenario.ExpectAsync(await admin.PostAsJsonAsync("/api/admin/assignments",
                new AssignFarmersRequest { AgentId = agentId, FarmerIds = [farmerId] }), HttpStatusCode.OK);
            int cropId;
            await using (var db = fx.CreateDbContext())
                cropId = await db.Crops.OrderBy(c => c.Id).Select(c => c.Id).FirstAsync();

            var response = await agent.PostAsJsonAsync($"/api/agents/farmers/{farmerId}/seed-stock",
                new UpsertSeedStockRequest(cropId, "Agent variety", "Cooperative store", 25m, "kg"));

            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            await using (var db = fx.CreateDbContext())
            {
                var seed = await db.SeedStocks.AsNoTracking().SingleAsync(s => s.FarmerId == farmerId);
                Assert.Equal(25m, seed.Quantity);
                Assert.True(await db.AuditLogs.AnyAsync(a =>
                    a.Entity == "SeedStock" && a.EntityId == seed.Id.ToString() && a.Action == "CreateSeedStock" && a.ActorUserId == agentId));
            }
        }
    }
}
