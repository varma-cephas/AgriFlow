using backend.Data;
using backend.Data.Entities;
using backend.Services.Interfaces;
using Microsoft.Extensions.DependencyInjection;
using System.Net.Http.Headers;

namespace tests.Infrastructure
{
    public static class TestAuthHelper
    {
        /// <summary>
        /// Seeds a user (plus FarmerProfile or BuyerBusiness when applicable) with MFA enabled
        /// and returns an HttpClient pre-authorized with a valid role JWT.
        /// </summary>
        public static async Task<(HttpClient Client, AppUser User)> CreateAuthenticatedClientAsync(
            AgriFlowWebAppFactory factory,
            string role,
            string verificationStatus = "Verified",
            string? email = null)
        {
            email ??= $"{role.ToLowerInvariant()}_{Guid.NewGuid():N}@agriflow.test";

            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var totp = scope.ServiceProvider.GetRequiredService<ITotpMfaService>();
            var tokens = scope.ServiceProvider.GetRequiredService<ITokenService>();

            var (_, encryptedSecret, _) = totp.GenerateSetupPayload(email);
            var (_, recoveryJson) = totp.GenerateRecoveryCodes();

            int? buyerBusinessId = null;
            if (role == "Buyer")
            {
                var business = new BuyerBusiness
                {
                    Name = $"Test Buyer Co {Guid.NewGuid():N}"[..24],
                    BusinessType = "Supermarket",
                    RdbCompanyCode = Random.Shared.Next(100000000, 999999999).ToString(),
                    Address = "Kimironko, Kigali",
                    City = "Kigali",
                    Phone = "0785550142",
                    VerificationStatus = verificationStatus
                };

                db.BuyerBusinesses.Add(business);
                await db.SaveChangesAsync();
                buyerBusinessId = business.Id;
            }

            var user = new AppUser
            {
                FullName = $"Test {role}",
                Email = email,
                Phone = "0785550199",
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("TestPass123!"),
                Role = role,
                IsActive = true,
                IsMfaEnabled = true,
                TotpSecretEncrypted = encryptedSecret,
                MfaRecoveryCodesHash = recoveryJson,
                BuyerBusinessId = buyerBusinessId,
                JobTitle = role switch
                {
                    "Agent" => "Field agent · Nyagatare",
                    "Admin" => "System Administrator",
                    "Buyer" => "Procurement officer",
                    _ => null
                }
            };

            db.Users.Add(user);
            await db.SaveChangesAsync();

            if (role == "Farmer")
            {
                db.FarmerProfiles.Add(new FarmerProfile
                {
                    UserId = user.Id,
                    FarmName = $"Test Farm {user.Id}",
                    NationalIdEncrypted = new byte[] { 1, 2, 3, 4 },
                    NationalIdHash = Guid.NewGuid().ToByteArray().Concat(Guid.NewGuid().ToByteArray()).ToArray(),
                    NationalIdMasked = "1 1995 8 ••••••• 78",
                    LandUpi = $"3/03/10/04/{Random.Shared.Next(1000, 9999)}",
                    Province = "Eastern Province",
                    District = "Nyagatare",
                    Sector = "Rukomo",
                    Cell = "Gahurura",
                    Village = "Ryabega",
                    MainCrops = "Tomato, Beans",
                    FarmSizeHa = 2.0m,
                    VerificationStatus = verificationStatus
                });

                await db.SaveChangesAsync();
            }

            var jwt = tokens.GenerateToken(user, verificationStatus);
            var client = factory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", jwt);

            return (client, user);
        }
    }
}