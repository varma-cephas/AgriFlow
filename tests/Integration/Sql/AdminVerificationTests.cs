using System.Net;
using System.Net.Http.Json;
using backend.Models.Admin;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class AdminVerificationTests(SqlServerFixture fx)
    {
        private static Task<HttpResponseMessage> RejectAsync(HttpClient admin, string kind, int id, string? reason) =>
            admin.PostAsJsonAsync($"/api/admin/verification/{kind}/{id}/reject", new RejectVerificationRequest { Reason = reason });

        [SkippableFact]
        public async Task ApprovingAPendingBusiness_VerifiesIt_WithAnAuditRow()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var businessId = await AdminScenario.CreatePendingBusinessAsync(fx);
            await AdminScenario.AddBusinessDocumentsAsync(fx, businessId);

            var response = await admin.PostAsync($"/api/admin/verification/businesses/{businessId}/approve", null);

            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            await using var db = fx.CreateDbContext();
            var business = await db.BuyerBusinesses.AsNoTracking().SingleAsync(b => b.Id == businessId);
            Assert.Equal("Verified", business.VerificationStatus);
            Assert.NotNull(business.VerifiedAt);
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "BuyerBusiness" && a.EntityId == businessId.ToString() && a.Action == "ApproveBusiness"));
        }

        [SkippableFact]
        public async Task RejectingABusiness_NeedsAReason_AndStoresIt()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var businessId = await AdminScenario.CreatePendingBusinessAsync(fx);

            await FarmScenario.ExpectAsync(await RejectAsync(admin, "businesses", businessId, null), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await RejectAsync(admin, "businesses", businessId, "RDB code does not match the certificate"), HttpStatusCode.OK);

            await using var db = fx.CreateDbContext();
            var business = await db.BuyerBusinesses.AsNoTracking().SingleAsync(b => b.Id == businessId);
            Assert.Equal("Rejected", business.VerificationStatus);
            Assert.Equal("RDB code does not match the certificate", business.RejectionReason);
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "BuyerBusiness" && a.EntityId == businessId.ToString() && a.Action == "RejectBusiness"));
        }

        [SkippableFact]
        public async Task ApprovingAFarm_VerifiesIt_AndASecondApprovalReturns400()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var farmerId = await AdminScenario.CreateFarmAsync(fx);
            await AdminScenario.AddFarmDocumentsAsync(fx, farmerId);

            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/verification/farms/{farmerId}/approve", null), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/verification/farms/{farmerId}/approve", null), HttpStatusCode.BadRequest);

            await using var db = fx.CreateDbContext();
            Assert.Equal("Verified", await db.FarmerProfiles.Where(f => f.UserId == farmerId).Select(f => f.VerificationStatus).SingleAsync());
            Assert.Equal(1, await db.AuditLogs.CountAsync(a =>
                a.Entity == "FarmerProfile" && a.EntityId == farmerId.ToString() && a.Action == "ApproveFarm"));
        }

        [SkippableFact]
        public async Task ABusiness_CantBeApproved_UntilItsRdbCertificateIsUploaded()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var businessId = await AdminScenario.CreatePendingBusinessAsync(fx);

            var refused = await admin.PostAsync($"/api/admin/verification/businesses/{businessId}/approve", null);
            await FarmScenario.ExpectAsync(refused, HttpStatusCode.BadRequest);
            Assert.Contains("RDB certificate", await refused.Content.ReadAsStringAsync());

            await AdminScenario.AddBusinessDocumentsAsync(fx, businessId);
            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/verification/businesses/{businessId}/approve", null), HttpStatusCode.OK);
        }

        [SkippableFact]
        public async Task AFarm_CantBeApproved_UntilBothDocumentsAreUploaded()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var farmerId = await AdminScenario.CreateFarmAsync(fx);

            var none = await admin.PostAsync($"/api/admin/verification/farms/{farmerId}/approve", null);
            await FarmScenario.ExpectAsync(none, HttpStatusCode.BadRequest);
            Assert.Contains("land title and National ID photo", await none.Content.ReadAsStringAsync());

            await AdminScenario.AddDocumentsAsync(fx, farmerUserId: farmerId, types: ["LandTitle"]);
            var one = await admin.PostAsync($"/api/admin/verification/farms/{farmerId}/approve", null);
            await FarmScenario.ExpectAsync(one, HttpStatusCode.BadRequest);
            Assert.Contains("National ID photo hasn't", await one.Content.ReadAsStringAsync());

            await AdminScenario.AddDocumentsAsync(fx, farmerUserId: farmerId, types: ["NationalId"]);
            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/verification/farms/{farmerId}/approve", null), HttpStatusCode.OK);

            await using var db = fx.CreateDbContext();
            Assert.Equal("Verified", await db.FarmerProfiles.Where(f => f.UserId == farmerId).Select(f => f.VerificationStatus).SingleAsync());
        }

        [SkippableFact]
        public async Task RejectingAFarm_StoresTheReason_WithAnAuditRow()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var farmerId = await AdminScenario.CreateFarmAsync(fx);

            await FarmScenario.ExpectAsync(await RejectAsync(admin, "farms", farmerId, "Land UPI belongs to another owner"), HttpStatusCode.OK);

            await using var db = fx.CreateDbContext();
            var farm = await db.FarmerProfiles.AsNoTracking().SingleAsync(f => f.UserId == farmerId);
            Assert.Equal("Rejected", farm.VerificationStatus);
            Assert.Equal("Land UPI belongs to another owner", farm.RejectionReason);
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "FarmerProfile" && a.EntityId == farmerId.ToString() && a.Action == "RejectFarm"));
        }

        [SkippableFact]
        public async Task ApprovingAnUnknownBusinessOrFarm_Returns404()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);

            await FarmScenario.ExpectAsync(await admin.PostAsync("/api/admin/verification/businesses/999999/approve", null), HttpStatusCode.NotFound);
            await FarmScenario.ExpectAsync(await admin.PostAsync("/api/admin/verification/farms/999999/approve", null), HttpStatusCode.NotFound);
        }

        [SkippableFact]
        public async Task FarmVisitRequest_ChecksTheDateAndTheAgent_ThenCreatesTheVisit()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var farmerId = await AdminScenario.CreateFarmAsync(fx);
            var agentId = await AdminScenario.UserIdAsync(fx, FarmScenario.Agent);
            var notAnAgentId = await AdminScenario.UserIdAsync(fx, FarmScenario.Farmer);
            var url = $"/api/admin/verification/farms/{farmerId}/visit-request";

            var past = await admin.PostAsJsonAsync(url, new CreateFarmVisitRequest { AgentId = agentId, VisitBy = FarmScenario.KigaliToday.AddDays(-1) });
            var wrongRole = await admin.PostAsJsonAsync(url, new CreateFarmVisitRequest { AgentId = notAnAgentId, VisitBy = FarmScenario.KigaliToday.AddDays(3) });
            var valid = await admin.PostAsJsonAsync(url, new CreateFarmVisitRequest { AgentId = agentId, VisitBy = FarmScenario.KigaliToday.AddDays(3), Note = "Check the parcel" });

            await FarmScenario.ExpectAsync(past, HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(wrongRole, HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(valid, HttpStatusCode.Created);
            await using var db = fx.CreateDbContext();
            var visit = await db.FarmVisitRequests.AsNoTracking().SingleAsync(v => v.FarmerId == farmerId);
            Assert.Equal(agentId, visit.AgentId);
            Assert.Equal("Requested", visit.Status);
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "FarmVisitRequest" && a.EntityId == visit.Id.ToString() && a.Action == "RequestFarmVisit"));
        }
    }
}
