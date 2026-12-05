using System.Net;
using System.Net.Http.Headers;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class AccessControlTests(SqlServerFixture fx)
    {
        [SkippableFact]
        public async Task NoToken_Returns401()
        {
            fx.SkipIfNoDocker();
            var response = await fx.Factory.CreateClient().GetAsync("/api/seed-stock");
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        }

        [SkippableFact]
        public async Task WrongRole_Returns403()
        {
            fx.SkipIfNoDocker();
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);

            var response = await buyer.GetAsync("/api/seed-stock");

            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }

        [SkippableFact]
        public async Task PasswordOnlyToken_CannotCallProtectedEndpoints()
        {
            fx.SkipIfNoDocker();
            var challenge = await fx.SignIn.PasswordOnlyAsync(FarmScenario.Admin);
            var client = fx.Factory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", challenge.MfaToken);

            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/admin/users")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/auth/me")).StatusCode);
        }

        [SkippableFact]
        public async Task Agent_WithUnassignedFarmer_Gets403_AndBlockedAuditRow()
        {
            fx.SkipIfNoDocker();
            int agentId, farmerId;
            await using (var db = fx.CreateDbContext())
            {
                agentId = await db.Users.Where(u => u.Email == FarmScenario.Agent).Select(u => u.Id).SingleAsync();
                farmerId = await db.Users.Where(u => u.Email == FarmScenario.Farmer).Select(u => u.Id).SingleAsync();
                Assert.False(await db.AgentFarmerAssignments.AnyAsync(a => a.AgentId == agentId && a.FarmerId == farmerId));
            }
            var startedAt = DateTime.UtcNow.AddSeconds(-5);
            var agent = await fx.SignIn.ClientForAsync(FarmScenario.Agent);

            var response = await agent.GetAsync($"/api/seed-stock?farmerId={farmerId}");

            await FarmScenario.ExpectAsync(response, HttpStatusCode.Forbidden);
            Assert.Contains("isn't assigned to you", await response.Content.ReadAsStringAsync());

            await using (var db = fx.CreateDbContext())
            {
                var blocked = await db.AuditLogs.AsNoTracking()
                    .Where(a => a.ActorUserId == agentId && a.OnBehalfOfFarmerId == farmerId && a.At >= startedAt)
                    .OrderByDescending(a => a.Id)
                    .FirstOrDefaultAsync();
                Assert.NotNull(blocked);
                Assert.Equal("Blocked", blocked!.Result);
                Assert.Equal("Farmer", blocked.Entity);
            }
        }

        [SkippableFact]
        public async Task HealthCheck_IsAnonymousAndHealthy()
        {
            fx.SkipIfNoDocker();
            var response = await fx.Factory.CreateClient().GetAsync("/health");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }
    }
}
