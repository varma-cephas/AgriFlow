using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    // Deactivate / reactivate
    [Collection(SqlServerCollection.Name)]
    public class AccountControlsTests(SqlServerFixture fx)
    {
        // Signs a full token straight from the API's token service, so no auth requests are spent
        private async Task<HttpClient> ClientForUserAsync(int userId)
        {
            await using var db = fx.CreateDbContext();
            var user = await db.Users
                .Include(u => u.FarmerProfile)
                .Include(u => u.BuyerBusiness)
                .SingleAsync(u => u.Id == userId);
            var status = user.FarmerProfile?.VerificationStatus ?? user.BuyerBusiness?.VerificationStatus ?? "Verified";

            using var scope = fx.Factory.Services.CreateScope();
            var token = scope.ServiceProvider.GetRequiredService<ITokenService>().GenerateToken(user, status);

            var client = fx.Factory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return client;
        }

        // ---------------- Deactivate / reactivate ----------------

        [SkippableFact]
        public async Task DeactivatingAUser_NeedsAReason_EndsTheirSession_AndReactivatingRestoresIt()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var farmerId = await AdminScenario.CreateFarmAsync(fx, "Verified");
            var farmer = await ClientForUserAsync(farmerId);

            await FarmScenario.ExpectAsync(await farmer.GetAsync("/api/auth/me"), HttpStatusCode.OK);

            await FarmScenario.ExpectAsync(
                await admin.PostAsJsonAsync($"/api/admin/users/{farmerId}/deactivate", new DeactivateUserRequest { Reason = " " }),
                HttpStatusCode.BadRequest);

            var deactivate = await admin.PostAsJsonAsync($"/api/admin/users/{farmerId}/deactivate",
                new DeactivateUserRequest { Reason = "Selling produce that is not theirs" });
            await FarmScenario.ExpectAsync(deactivate, HttpStatusCode.OK);
            var body = await deactivate.Content.ReadFromJsonAsync<UserAccountActionResponse>();
            Assert.Equal("Suspended", body!.User.Status);
            Assert.Equal("Selling produce that is not theirs", body.User.SuspendedReason);

            // The token is still in date but the account is off
            await FarmScenario.ExpectAsync(await farmer.GetAsync("/api/auth/me"), HttpStatusCode.Unauthorized);

            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/users/{farmerId}/reactivate", null), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await farmer.GetAsync("/api/auth/me"), HttpStatusCode.OK);

            await using var db = fx.CreateDbContext();
            Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityId == farmerId.ToString() && a.Action == "DeactivateUser"));
            Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityId == farmerId.ToString() && a.Action == "ReactivateUser"));
        }

        [SkippableFact]
        public async Task AnAdminCannotDeactivateTheirOwnAccount()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var adminId = await AdminScenario.UserIdAsync(fx, FarmScenario.Admin);

            await FarmScenario.ExpectAsync(
                await admin.PostAsJsonAsync($"/api/admin/users/{adminId}/deactivate", new DeactivateUserRequest { Reason = "Testing" }),
                HttpStatusCode.BadRequest);
        }
    }
}
