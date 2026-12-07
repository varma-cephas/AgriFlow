using System.Net;
using System.Net.Http.Json;
using backend.Models.Admin;
using Microsoft.EntityFrameworkCore;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    [Collection(SqlServerCollection.Name)]
    public class AdminUsersAndAssignmentsTests(SqlServerFixture fx)
    {
        private static string NewEmail() => $"agent-{Guid.NewGuid():N}"[..20] + "@agriflow.test";

        private static Task<HttpResponseMessage> CreateUserAsync(HttpClient admin, string? role, string email, string? district) =>
            admin.PostAsJsonAsync("/api/admin/users", new CreateAdminUserRequest
            {
                FullName = "Test Field Agent",
                Role = role,
                Email = email,
                Phone = "078 000 0000",
                District = district
            });

        [SkippableFact]
        public async Task CreatingAnAgent_SavesTheUser_WithAnAuditRow_AndADuplicateEmailReturns409()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var email = NewEmail();

            await FarmScenario.ExpectAsync(await CreateUserAsync(admin, "Agent", email, "Nyagatare"), HttpStatusCode.Created);
            await FarmScenario.ExpectAsync(await CreateUserAsync(admin, "Agent", email, "Nyagatare"), HttpStatusCode.Conflict);

            await using var db = fx.CreateDbContext();
            var user = await db.Users.AsNoTracking().SingleAsync(u => u.Email == email);
            Assert.Equal("Agent", user.Role);
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "AppUser" && a.EntityId == user.Id.ToString() && a.Action == "CreateUser"));
        }

        [SkippableFact]
        public async Task CreatingAUser_WithAWrongRoleOrAnAgentWithoutDistrict_Returns400()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var buyerEmail = NewEmail();
            var agentEmail = NewEmail();

            await FarmScenario.ExpectAsync(await CreateUserAsync(admin, "Buyer", buyerEmail, null), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await CreateUserAsync(admin, "Agent", agentEmail, null), HttpStatusCode.BadRequest);

            await using var db = fx.CreateDbContext();
            Assert.False(await db.Users.AnyAsync(u => u.Email == buyerEmail || u.Email == agentEmail));
        }

        [SkippableFact]
        public async Task AnAdmin_CannotChangeTheirOwnRole()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var adminId = await AdminScenario.UserIdAsync(fx, FarmScenario.Admin);

            var response = await admin.PutAsJsonAsync($"/api/admin/users/{adminId}/role", new ChangeUserRoleRequest { Role = "Agent", District = "Gasabo" });

            await FarmScenario.ExpectAsync(response, HttpStatusCode.BadRequest);
            await using var db = fx.CreateDbContext();
            Assert.Equal("Admin", await db.Users.Where(u => u.Id == adminId).Select(u => u.Role).SingleAsync());
        }

        [SkippableFact]
        public async Task AssigningAFarmer_GivesTheAgentAccess_AndRemovingItTakesItAway()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var agent = await fx.SignIn.ClientForAsync(FarmScenario.Agent);
            var agentId = await AdminScenario.UserIdAsync(fx, FarmScenario.Agent);
            var farmerId = await AdminScenario.CreateFarmAsync(fx, "Verified");
            var seedStockUrl = $"/api/agents/farmers/{farmerId}/seed-stock";

            await FarmScenario.ExpectAsync(await agent.GetAsync(seedStockUrl), HttpStatusCode.Forbidden);

            var assign = await admin.PostAsJsonAsync("/api/admin/assignments", new AssignFarmersRequest { AgentId = agentId, FarmerIds = [farmerId] });
            await FarmScenario.ExpectAsync(assign, HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await agent.GetAsync(seedStockUrl), HttpStatusCode.OK);

            await FarmScenario.ExpectAsync(await admin.DeleteAsync($"/api/admin/assignments/{farmerId}"), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await agent.GetAsync(seedStockUrl), HttpStatusCode.Forbidden);

            await using var db = fx.CreateDbContext();
            Assert.False(await db.AgentFarmerAssignments.AnyAsync(a => a.FarmerId == farmerId));
            Assert.True(await db.AuditLogs.AnyAsync(a =>
                a.Entity == "AgentFarmerAssignment" && a.EntityId == farmerId.ToString() && a.Action == "Assigned farmer to agent"));
        }

        [SkippableFact]
        public async Task AssigningToAUserWhoIsNotAnAgent_Returns400()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var farmerId = await AdminScenario.CreateFarmAsync(fx, "Verified");
            var notAnAgentId = await AdminScenario.UserIdAsync(fx, FarmScenario.Buyer);

            var response = await admin.PostAsJsonAsync("/api/admin/assignments", new AssignFarmersRequest { AgentId = notAnAgentId, FarmerIds = [farmerId] });

            await FarmScenario.ExpectAsync(response, HttpStatusCode.BadRequest);
            await using var db = fx.CreateDbContext();
            Assert.False(await db.AgentFarmerAssignments.AnyAsync(a => a.FarmerId == farmerId));
        }
    }
}
