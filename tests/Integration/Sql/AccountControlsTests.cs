using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using backend.Models.Admin;
using backend.Models.Auth;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using tests.Infrastructure;

namespace tests.Integration.Sql
{
    // Deactivate / reactivate, resubmitting after a rejection and the rejection limit
    [Collection(SqlServerCollection.Name)]
    public class AccountControlsTests(SqlServerFixture fx)
    {
        private static Task<HttpResponseMessage> RejectFarmAsync(HttpClient admin, int farmerId, string reason) =>
            admin.PostAsJsonAsync($"/api/admin/verification/farms/{farmerId}/reject", new RejectVerificationRequest { Reason = reason });

        private static ResubmitFarmRequest CorrectedFarm(string suffix, string? nationalId = null) => new()
        {
            FarmName = $"Corrected Farm {suffix}",
            NationalId = nationalId,
            LandUpi = $"8/88/88/{suffix}",
            Province = "Eastern Province",
            District = "Nyagatare",
            Sector = "Rukomo",
            Cell = "Gahurura",
            Village = "Ryabega",
            MainCrops = "Maize, Beans",
            FarmSizeHa = 2.0m
        };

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

        private static string NewSuffix() => Guid.NewGuid().ToString("N")[..8];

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

        // ---------------- Edit ----------------

        [SkippableFact]
        public async Task EditingAFarmer_SavesTheirDetails_ButNotTheirEmailOrLandUpi_WithAnAuditRow()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var farmerId = await AdminScenario.CreateFarmAsync(fx, "Verified");

            var detail = await admin.GetFromJsonAsync<AdminUserDetailDto>($"/api/admin/users/{farmerId}");
            Assert.NotNull(detail!.Farm);

            var response = await admin.PutAsJsonAsync($"/api/admin/users/{farmerId}", new UpdateAdminUserRequest
            {
                FullName = "Renamed Farmer",
                Phone = "0788000111",
                Farm = new UpdateFarmDetails
                {
                    FarmName = "Renamed Farm",
                    Province = detail.Farm!.Province,
                    District = detail.Farm.District,
                    Sector = detail.Farm.Sector,
                    Cell = detail.Farm.Cell,
                    Village = "Nyagatare Village",
                    MainCrops = "Beans",
                    FarmSizeHa = 3.5m
                }
            });
            await FarmScenario.ExpectAsync(response, HttpStatusCode.OK);

            await using var db = fx.CreateDbContext();
            var user = await db.Users.Include(u => u.FarmerProfile).AsNoTracking().SingleAsync(u => u.Id == farmerId);
            Assert.Equal("Renamed Farmer", user.FullName);
            Assert.Equal("0788000111", user.Phone);
            Assert.Equal("Renamed Farm", user.FarmerProfile!.FarmName);
            Assert.Equal("Beans", user.FarmerProfile.MainCrops);
            Assert.Equal(detail.Email, user.Email);
            Assert.Equal(detail.Farm.LandUpi, user.FarmerProfile.LandUpi);
            Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityId == farmerId.ToString() && a.Action == "EditUser"));
        }

        [SkippableFact]
        public async Task EditingABusiness_WithAnRdbCodeUsedByAnotherBusiness_Returns409()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var otherBusinessId = await AdminScenario.CreatePendingBusinessAsync(fx);
            var businessId = await AdminScenario.CreatePendingBusinessAsync(fx);

            int buyerId;
            string takenRdb;
            await using (var db = fx.CreateDbContext())
            {
                buyerId = await db.Users.Where(u => u.BuyerBusinessId == businessId).Select(u => u.Id).SingleAsync();
                takenRdb = await db.BuyerBusinesses.Where(b => b.Id == otherBusinessId).Select(b => b.RdbCompanyCode).SingleAsync();
            }

            var detail = await admin.GetFromJsonAsync<AdminUserDetailDto>($"/api/admin/users/{buyerId}");
            var response = await admin.PutAsJsonAsync($"/api/admin/users/{buyerId}", new UpdateAdminUserRequest
            {
                FullName = detail!.FullName,
                Business = new UpdateBusinessDetails
                {
                    Name = detail.Business!.Name,
                    BusinessType = detail.Business.BusinessType,
                    RdbCompanyCode = takenRdb,
                    Address = detail.Business.Address,
                    City = detail.Business.City
                }
            });

            await FarmScenario.ExpectAsync(response, HttpStatusCode.Conflict);
        }

        // ---------------- Resubmit and the rejection limit ----------------

        [SkippableFact]
        public async Task ARejectedFarm_CanBeResubmitted_WithCorrectedDetails_BackToUnverified()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var farmerId = await AdminScenario.CreateFarmAsync(fx);
            var farmer = await ClientForUserAsync(farmerId);

            await FarmScenario.ExpectAsync(await RejectFarmAsync(admin, farmerId, "Land UPI unreadable"), HttpStatusCode.OK);

            var request = CorrectedFarm(NewSuffix());
            var resubmit = await farmer.PostAsJsonAsync("/api/verification/farm/resubmit", request);
            await FarmScenario.ExpectAsync(resubmit, HttpStatusCode.OK);
            Assert.Equal("Unverified", (await resubmit.Content.ReadFromJsonAsync<ResubmitVerificationResponse>())!.VerificationStatus);

            await using var db = fx.CreateDbContext();
            var farm = await db.FarmerProfiles.AsNoTracking().SingleAsync(f => f.UserId == farmerId);
            Assert.Equal("Unverified", farm.VerificationStatus);
            Assert.Equal(request.FarmName, farm.FarmName);
            Assert.Equal(request.LandUpi, farm.LandUpi);
            Assert.Null(farm.RejectionReason);
            Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityId == farmerId.ToString() && a.Action == "ResubmitFarm"));
        }

        [SkippableFact]
        public async Task AWaitingFarm_CanCorrectItsDetails_WithoutUsingAnAttempt_AVerifiedOneCannot()
        {
            fx.SkipIfNoDocker();
            var farmerId = await AdminScenario.CreateFarmAsync(fx, "Unverified");
            var farmer = await ClientForUserAsync(farmerId);

            var request = CorrectedFarm(NewSuffix());
            var update = await farmer.PostAsJsonAsync("/api/verification/farm/resubmit", request);
            await FarmScenario.ExpectAsync(update, HttpStatusCode.OK);
            Assert.Equal("Unverified", (await update.Content.ReadFromJsonAsync<ResubmitVerificationResponse>())!.VerificationStatus);

            await using (var db = fx.CreateDbContext())
            {
                var farm = await db.FarmerProfiles.AsNoTracking().SingleAsync(f => f.UserId == farmerId);
                Assert.Equal(request.FarmName, farm.FarmName);
                Assert.Equal(0, farm.RejectionCount);
                Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityId == farmerId.ToString() && a.Action == "UpdatedFarmDetails"));
            }

            var verified = await ClientForUserAsync(await AdminScenario.CreateFarmAsync(fx, "Verified"));
            await FarmScenario.ExpectAsync(
                await verified.PostAsJsonAsync("/api/verification/farm/resubmit", CorrectedFarm(NewSuffix())), HttpStatusCode.BadRequest);
        }

        [SkippableFact]
        public async Task ARejectedFarm_CanBeResubmitted_ButTheThirdRejectionBansTheAccount()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var farmerId = await AdminScenario.CreateFarmAsync(fx);
            var farmer = await ClientForUserAsync(farmerId);

            for (var attempt = 1; attempt < AccountRules.MaxVerificationRejections; attempt++)
            {
                await FarmScenario.ExpectAsync(await RejectFarmAsync(admin, farmerId, $"Land UPI unreadable ({attempt})"), HttpStatusCode.OK);

                var resubmit = await farmer.PostAsJsonAsync("/api/verification/farm/resubmit", CorrectedFarm(NewSuffix()));
                await FarmScenario.ExpectAsync(resubmit, HttpStatusCode.OK);
                var result = (await resubmit.Content.ReadFromJsonAsync<ResubmitVerificationResponse>())!;
                Assert.Equal("Unverified", result.VerificationStatus);
                Assert.Equal(attempt, result.RejectionCount);
            }

            var final = await RejectFarmAsync(admin, farmerId, "Land UPI still unreadable");
            await FarmScenario.ExpectAsync(final, HttpStatusCode.OK);
            Assert.True((await final.Content.ReadFromJsonAsync<VerificationDecisionResponse>())!.AccountBanned);

            await using (var db = fx.CreateDbContext())
            {
                var user = await db.Users.Include(u => u.FarmerProfile).AsNoTracking().SingleAsync(u => u.Id == farmerId);
                Assert.False(user.IsActive);
                Assert.Equal(AccountRules.RejectionBanReason, user.SuspendedReason);
                Assert.Equal(AccountRules.MaxVerificationRejections, user.FarmerProfile!.RejectionCount);
                Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityId == farmerId.ToString() && a.Action == "BanAfterRejections"));
            }

            // Banned: the session ends, so there is no fourth attempt
            await FarmScenario.ExpectAsync(
                await farmer.PostAsJsonAsync("/api/verification/farm/resubmit", CorrectedFarm(NewSuffix())), HttpStatusCode.Unauthorized);

            // Reactivating gives the farmer a fresh set of attempts
            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/users/{farmerId}/reactivate", null), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(
                await farmer.PostAsJsonAsync("/api/verification/farm/resubmit", CorrectedFarm(NewSuffix())), HttpStatusCode.OK);
        }

        [SkippableFact]
        public async Task ResubmittingAFarm_WithALandUpiUsedByAnotherFarm_Returns409()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var otherFarmerId = await AdminScenario.CreateFarmAsync(fx);
            var farmerId = await AdminScenario.CreateFarmAsync(fx);
            var farmer = await ClientForUserAsync(farmerId);
            await FarmScenario.ExpectAsync(await RejectFarmAsync(admin, farmerId, "Wrong UPI"), HttpStatusCode.OK);

            string takenUpi;
            await using (var db = fx.CreateDbContext())
                takenUpi = await db.FarmerProfiles.Where(f => f.UserId == otherFarmerId).Select(f => f.LandUpi).SingleAsync();

            var request = CorrectedFarm(NewSuffix());
            request.LandUpi = takenUpi;
            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync("/api/verification/farm/resubmit", request), HttpStatusCode.Conflict);
        }

        [SkippableFact]
        public async Task ARejectedBusiness_CanBeResubmitted_BackToPending()
        {
            fx.SkipIfNoDocker();
            var admin = await fx.SignIn.ClientForAsync(FarmScenario.Admin);
            var businessId = await AdminScenario.CreatePendingBusinessAsync(fx);
            int buyerId;
            await using (var db = fx.CreateDbContext())
                buyerId = await db.Users.Where(u => u.BuyerBusinessId == businessId).Select(u => u.Id).SingleAsync();
            var buyer = await ClientForUserAsync(buyerId);

            await FarmScenario.ExpectAsync(
                await admin.PostAsJsonAsync($"/api/admin/verification/businesses/{businessId}/reject",
                    new RejectVerificationRequest { Reason = "RDB code does not match the certificate" }),
                HttpStatusCode.OK);

            var newRdb = Random.Shared.Next(100_000_000, 999_999_999).ToString();
            var resubmit = await buyer.PostAsJsonAsync("/api/verification/business/resubmit", new ResubmitBusinessRequest
            {
                BusinessName = "Corrected Hotel Ltd",
                BusinessType = "Hotel",
                RdbCompanyCode = newRdb,
                Address = "KG 7 Ave, Kigali",
                City = "Kigali"
            });
            await FarmScenario.ExpectAsync(resubmit, HttpStatusCode.OK);

            await using var check = fx.CreateDbContext();
            var business = await check.BuyerBusinesses.AsNoTracking().SingleAsync(b => b.Id == businessId);
            Assert.Equal("Pending", business.VerificationStatus);
            Assert.Equal(newRdb, business.RdbCompanyCode);
            Assert.Null(business.RejectionReason);
            Assert.Equal(1, business.RejectionCount);
        }
    }
}
