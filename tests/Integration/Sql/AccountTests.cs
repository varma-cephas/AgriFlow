using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using backend.Models.Auth;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    // The signed-in user's own account: profile, password, other devices, closing
    [Collection(SqlServerCollection.Name)]
    public class AccountTests(SqlServerFixture fx)
    {
        private const string Password = "Farm@2026pass";

        // A new farm with a known password, and a client signed in as its farmer
        private async Task<(int UserId, HttpClient Client)> FarmerWithPasswordAsync(string status = "Verified")
        {
            var userId = await AdminScenario.CreateFarmAsync(fx, status);
            await using (var db = fx.CreateDbContext())
            {
                var user = await db.Users.SingleAsync(u => u.Id == userId);
                user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(Password);
                user.Phone = "+250788000111";
                await db.SaveChangesAsync();
            }
            return (userId, await ClientForUserAsync(userId));
        }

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
            return ClientWithToken(token);
        }

        private HttpClient ClientWithToken(string token)
        {
            var client = fx.Factory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return client;
        }

        [SkippableFact]
        public async Task UpdatingTheProfile_ChangesNamePhoneAndLanguage_AndChecksThem()
        {
            fx.SkipIfNoDocker();
            var (userId, farmer) = await FarmerWithPasswordAsync();

            await FarmScenario.ExpectAsync(await farmer.PutAsJsonAsync("/api/account/profile",
                new UpdateMyProfileRequest { FullName = "Aline Uwase", Phone = "call me" }), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await farmer.PutAsJsonAsync("/api/account/profile",
                new UpdateMyProfileRequest { FullName = "Aline Uwase", Phone = "+250788123456", PreferredLanguage = "Klingon" }), HttpStatusCode.BadRequest);

            var update = await farmer.PutAsJsonAsync("/api/account/profile",
                new UpdateMyProfileRequest { FullName = "  Aline Uwase ", Phone = "+250 788 123 456", PreferredLanguage = "english" });
            await FarmScenario.ExpectAsync(update, HttpStatusCode.OK);
            var account = (await update.Content.ReadFromJsonAsync<AccountDto>())!;
            Assert.Equal("Aline Uwase", account.FullName);
            Assert.Equal("+250 788 123 456", account.Phone);
            Assert.Equal("English", account.PreferredLanguage);
            Assert.True(account.CanClose);

            await using var db = fx.CreateDbContext();
            Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityId == userId.ToString() && a.Action == "UpdatedOwnProfile"));
        }

        [SkippableFact]
        public async Task AFarmersLanguageChoice_IsSaved_OnlyFarmersHaveOne()
        {
            fx.SkipIfNoDocker();
            var (userId, farmer) = await FarmerWithPasswordAsync();

            await FarmScenario.ExpectAsync(await farmer.PutAsJsonAsync("/api/account/language",
                new SetLanguageRequest { Language = "Klingon" }), HttpStatusCode.BadRequest);

            var response = await farmer.PutAsJsonAsync("/api/account/language", new SetLanguageRequest { Language = "english" });
            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            Assert.Equal("English", (await response.Content.ReadFromJsonAsync<AccountDto>())!.PreferredLanguage);

            await using (var db = fx.CreateDbContext())
                Assert.Equal("English", await db.FarmerProfiles.Where(f => f.UserId == userId).Select(f => f.PreferredLanguage).SingleAsync());

            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            await FarmScenario.ExpectAsync(await admin.PutAsJsonAsync("/api/account/language",
                new SetLanguageRequest { Language = "Kinyarwanda" }), HttpStatusCode.BadRequest);
        }

        [SkippableFact]
        public async Task ChangingThePassword_NeedsTheCurrentOne_AndSignsOutOtherDevices()
        {
            fx.SkipIfNoDocker();
            var (userId, farmer) = await FarmerWithPasswordAsync();
            var otherDevice = await ClientForUserAsync(userId);

            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync("/api/account/change-password",
                new ChangePasswordRequest { CurrentPassword = "wrong-password", NewPassword = "Brand@New2026" }), HttpStatusCode.BadRequest);
            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync("/api/account/change-password",
                new ChangePasswordRequest { CurrentPassword = Password, NewPassword = Password }), HttpStatusCode.BadRequest);

            var change = await farmer.PostAsJsonAsync("/api/account/change-password",
                new ChangePasswordRequest { CurrentPassword = Password, NewPassword = "Brand@New2026" });
            await FarmScenario.ExpectAsync(change, HttpStatusCode.OK);
            var renewed = (await change.Content.ReadFromJsonAsync<SessionRenewedResponse>())!;

            // Both old tokens stop working; the new one works
            await FarmScenario.ExpectAsync(await otherDevice.GetAsync("/api/account"), HttpStatusCode.Unauthorized);
            await FarmScenario.ExpectAsync(await farmer.GetAsync("/api/account"), HttpStatusCode.Unauthorized);
            await FarmScenario.ExpectAsync(await ClientWithToken(renewed.Auth.Token).GetAsync("/api/account"), HttpStatusCode.OK);

            await using var db = fx.CreateDbContext();
            var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId);
            Assert.True(BCrypt.Net.BCrypt.Verify("Brand@New2026", user.PasswordHash));
        }

        [SkippableFact]
        public async Task SigningOutOtherDevices_KeepsOnlyThisDevice()
        {
            fx.SkipIfNoDocker();
            var (userId, farmer) = await FarmerWithPasswordAsync();
            var otherDevice = await ClientForUserAsync(userId);

            var response = await farmer.PostAsync("/api/account/sign-out-other-devices", null);
            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);
            var renewed = (await response.Content.ReadFromJsonAsync<SessionRenewedResponse>())!;

            await FarmScenario.ExpectAsync(await otherDevice.GetAsync("/api/account"), HttpStatusCode.Unauthorized);
            await FarmScenario.ExpectAsync(await ClientWithToken(renewed.Auth.Token).GetAsync("/api/account"), HttpStatusCode.OK);
        }

        [SkippableFact]
        public async Task ClosingTheAccount_NeedsThePassword_AndEndsTheSession()
        {
            fx.SkipIfNoDocker();
            var (userId, farmer) = await FarmerWithPasswordAsync();

            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync("/api/account/close",
                new CloseAccountRequest { Password = "wrong-password" }), HttpStatusCode.BadRequest);

            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync("/api/account/close",
                new CloseAccountRequest { Password = Password, Reason = "Stopped farming this season" }), HttpStatusCode.NoContent);

            await FarmScenario.ExpectAsync(await farmer.GetAsync("/api/account"), HttpStatusCode.Unauthorized);

            await using var db = fx.CreateDbContext();
            var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId);
            Assert.False(user.IsActive);
            Assert.Equal("Closed by the user: Stopped farming this season", user.SuspendedReason);
            Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityId == userId.ToString() && a.Action == "ClosedOwnAccount"));
        }

        [SkippableFact]
        public async Task StaffCannotCloseTheirOwnAccount()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);

            var account = await admin.GetFromJsonAsync<AccountDto>("/api/account");
            Assert.False(account!.CanClose);
            await FarmScenario.ExpectAsync(await admin.PostAsJsonAsync("/api/account/close",
                new CloseAccountRequest { Password = SeedUserSignIn.Password }), HttpStatusCode.Conflict);
        }

        [SkippableFact]
        public async Task AFarmerWithAnOpenOrder_CannotClose()
        {
            fx.SkipIfNoDocker();
            var farmer = await fx.SignIn.ClientForAsync(FarmScenario.Farmer);
            var buyer = await fx.SignIn.ClientForAsync(FarmScenario.Buyer);
            var listing = await FarmScenario.CreateAvailableListingAsync(farmer, 5m, price: 300m);
            await FarmScenario.ExpectAsync(await FarmScenario.OrderAsync(buyer, listing.ListingId, 5m), HttpStatusCode.Created);

            var account = await farmer.GetFromJsonAsync<AccountDto>("/api/account");
            Assert.False(account!.CanClose);
            Assert.NotNull(account.CloseBlockedReason);
            // Refused before the password is even checked, so the seeded farmer is never closed
            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync("/api/account/close",
                new CloseAccountRequest { Password = "not-checked" }), HttpStatusCode.Conflict);
        }
    }
}
