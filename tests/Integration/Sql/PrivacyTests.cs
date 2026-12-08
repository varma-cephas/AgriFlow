using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Models.Auth;
using backend.Models.Privacy;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    // Privacy notice acceptance, "download my data" and erasure requests
    [Collection(SqlServerCollection.Name)]
    public class PrivacyTests(SqlServerFixture fx)
    {
        private const string Password = "Farm@2026pass";

        private async Task<(int UserId, HttpClient Client)> FarmerWithPasswordAsync()
        {
            var userId = await AdminScenario.CreateFarmAsync(fx, "Verified");
            await using (var db = fx.CreateDbContext())
            {
                var user = await db.Users.SingleAsync(u => u.Id == userId);
                user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(Password);
                user.Phone = "+250788000222";
                await db.SaveChangesAsync();
            }

            await using var read = fx.CreateDbContext();
            var fresh = await read.Users.SingleAsync(u => u.Id == userId);
            using var scope = fx.Factory.Services.CreateScope();
            var token = scope.ServiceProvider.GetRequiredService<ITokenService>().GenerateToken(fresh, "Verified");
            var client = fx.Factory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return (userId, client);
        }

        [SkippableFact]
        public async Task Registering_WithoutAcceptingThePrivacyNotice_IsRefused()
        {
            fx.SkipIfNoDocker();
            var response = await SeedUserSignIn.PostAuthAsync(fx.Factory.CreateClient(), "/api/auth/register/buyer", new RegisterBuyerRequest
            {
                AcceptPrivacyPolicy = false,
                FullName = "No Consent",
                Email = "no-consent@agriflow.test",
                Phone = "078 555 0888",
                Password = "Another@1234",
                BusinessName = "No Consent Ltd",
                BusinessType = "Supermarket",
                RdbCompanyCode = "188888888",
                Address = "Remera, Kigali",
                City = "Kigali"
            });

            await FarmScenario.ExpectAsync(response, HttpStatusCode.BadRequest);
            await using var db = fx.CreateDbContext();
            Assert.False(await db.Users.AnyAsync(u => u.Email == "no-consent@agriflow.test"));
        }

        [SkippableFact]
        public async Task AnExistingUser_IsAskedOnce_UntilTheyAccept()
        {
            fx.SkipIfNoDocker();
            var (userId, farmer) = await FarmerWithPasswordAsync();

            // /api/privacy carries the same flag as the profile, without the sign-in rate limit
            var before = await farmer.GetFromJsonAsync<PrivacyStatusDto>("/api/privacy");
            Assert.True(before!.AcceptanceNeeded);

            var accept = await farmer.PostAsync("/api/privacy/accept", null);
            await FarmScenario.ExpectAsync(accept, HttpStatusCode.OK);
            Assert.False((await accept.Content.ReadFromJsonAsync<PrivacyStatusDto>())!.AcceptanceNeeded);

            var after = await farmer.GetFromJsonAsync<PrivacyStatusDto>("/api/privacy");
            Assert.False(after!.AcceptanceNeeded);

            await using var db = fx.CreateDbContext();
            var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId);
            Assert.Equal(PrivacyRules.CurrentVersion, user.PrivacyPolicyVersion);
            Assert.NotNull(user.PrivacyAcceptedAt);
        }

        [SkippableFact]
        public async Task DownloadingMyData_ReturnsAJsonFile_WithTheAccount()
        {
            fx.SkipIfNoDocker();
            var (userId, farmer) = await FarmerWithPasswordAsync();

            var response = await farmer.GetAsync("/api/privacy/export");
            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
            Assert.EndsWith(".json", response.Content.Headers.ContentDisposition?.FileName?.Trim('"'));

            var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
            Assert.Equal(userId, json.GetProperty("account").GetProperty("id").GetInt32());
            Assert.Equal(JsonValueKind.Object, json.GetProperty("farm").ValueKind);
            Assert.Equal(JsonValueKind.Null, json.GetProperty("business").ValueKind);

            await using var db = fx.CreateDbContext();
            Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityId == userId.ToString() && a.Action == "ExportedOwnData"));
        }

        [SkippableFact]
        public async Task AnErasureRequest_CompletedByAnAdmin_RemovesThePersonalData_AndEndsTheSession()
        {
            fx.SkipIfNoDocker();
            var (userId, farmer) = await FarmerWithPasswordAsync();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);

            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync("/api/privacy/erasure",
                new RequestErasureRequest { Password = "wrong-password" }), HttpStatusCode.BadRequest);

            var sent = await farmer.PostAsJsonAsync("/api/privacy/erasure", new RequestErasureRequest { Password = Password, Reason = "Moving abroad" });
            await FarmScenario.ExpectAsync(sent, HttpStatusCode.OK);
            Assert.Equal("Pending", (await sent.Content.ReadFromJsonAsync<PrivacyStatusDto>())!.LatestRequest!.Status);

            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync("/api/privacy/erasure",
                new RequestErasureRequest { Password = Password }), HttpStatusCode.Conflict);

            var list = await admin.GetFromJsonAsync<AdminPrivacyRequestListResponse>("/api/admin/privacy-requests?status=Pending");
            var request = Assert.Single(list!.Items, r => r.UserId == userId);
            Assert.Null(request.BlockedReason);

            await FarmScenario.ExpectAsync(await admin.PostAsJsonAsync($"/api/admin/privacy-requests/{request.Id}/complete",
                new ReviewPrivacyRequest()), HttpStatusCode.OK);

            // The old token stops working
            await FarmScenario.ExpectAsync(await farmer.GetAsync("/api/account"), HttpStatusCode.Unauthorized);

            await using var db = fx.CreateDbContext();
            var user = await db.Users.AsNoTracking().Include(u => u.FarmerProfile).SingleAsync(u => u.Id == userId);
            Assert.False(user.IsActive);
            Assert.Null(user.Email);
            Assert.Null(user.Phone);
            Assert.Equal($"Deleted user #{userId}", user.FullName);
            Assert.Equal($"DELETED-{userId}", user.FarmerProfile!.LandUpi);
            Assert.Equal("Deleted", user.FarmerProfile.NationalIdMasked);
            Assert.Empty(user.FarmerProfile.NationalIdEncrypted);

            var stored = await db.PrivacyRequests.AsNoTracking().SingleAsync(r => r.Id == request.Id);
            Assert.Equal("Completed", stored.Status);
            Assert.Null(stored.Reason);
        }

        [SkippableFact]
        public async Task ARequest_CanBeWithdrawn_OrRejectedWithAReason()
        {
            fx.SkipIfNoDocker();
            var (userId, farmer) = await FarmerWithPasswordAsync();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);

            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync("/api/privacy/erasure",
                new RequestErasureRequest { Password = Password }), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await farmer.DeleteAsync("/api/privacy/erasure"), HttpStatusCode.OK);
            await using (var db = fx.CreateDbContext())
                Assert.False(await db.PrivacyRequests.AnyAsync(r => r.UserId == userId));

            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync("/api/privacy/erasure",
                new RequestErasureRequest { Password = Password }), HttpStatusCode.OK);
            int requestId;
            await using (var db = fx.CreateDbContext())
                requestId = await db.PrivacyRequests.Where(r => r.UserId == userId).Select(r => r.Id).SingleAsync();

            await FarmScenario.ExpectAsync(await admin.PostAsJsonAsync($"/api/admin/privacy-requests/{requestId}/reject",
                new ReviewPrivacyRequest()), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await admin.PostAsJsonAsync($"/api/admin/privacy-requests/{requestId}/reject",
                new ReviewPrivacyRequest { Note = "You are still listed as the land owner in a court case." }), HttpStatusCode.OK);

            var status = await farmer.GetFromJsonAsync<PrivacyStatusDto>("/api/privacy");
            Assert.Equal("Rejected", status!.LatestRequest!.Status);
            await using (var db = fx.CreateDbContext())
            {
                Assert.True((await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId)).IsActive);
                Assert.True(await db.Notifications.AnyAsync(n => n.UserId == userId && n.Type == "PrivacyRequestRejected"));
            }
        }

        [SkippableFact]
        public async Task AFarmerWithAnOpenOrder_CannotAskForErasure()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 5m, price: 300m);
            await FarmScenario.ExpectAsync(await FarmScenario.OrderAsync(buyer, listing.ListingId, 5m), HttpStatusCode.Created);

            var status = await farmer.GetFromJsonAsync<PrivacyStatusDto>("/api/privacy");
            Assert.NotNull(status!.ErasureBlockedReason);
            // Refused before the password is checked
            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync("/api/privacy/erasure",
                new RequestErasureRequest { Password = "not-checked" }), HttpStatusCode.Conflict);
        }
    }
}
