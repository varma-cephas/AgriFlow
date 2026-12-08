using System.Security.Cryptography;
using backend.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace tests.Infrastructure
{
    /// <summary>
    /// Fresh businesses and farms written straight to the test database, so admin and agent tests can
    /// approve, reject, assign or visit them without changing the seeded users other tests rely on.
    /// None of these users ever signs in (each sign-in costs 3 of the 10 auth requests a minute).
    /// </summary>
    public static class AdminScenario
    {
        private static string Suffix() => Guid.NewGuid().ToString("N")[..8];

        /// <summary>
        /// Records uploaded verification documents (rows only, no files), as if the applicant had uploaded them.
        /// Approval needs them: land title and ID photo for a farm, RDB certificate for a business.
        /// </summary>
        public static async Task AddDocumentsAsync(SqlServerFixture fx, int? farmerUserId = null, int? businessId = null,
            params string[] types)
        {
            await using var db = fx.CreateDbContext();
            var uploader = farmerUserId
                ?? await db.Users.Where(u => u.BuyerBusinessId == businessId).Select(u => u.Id).FirstAsync();
            foreach (var type in types)
            {
                db.VerificationDocuments.Add(new VerificationDocument
                {
                    FarmerUserId = farmerUserId,
                    BuyerBusinessId = farmerUserId is null ? businessId : null,
                    Type = type,
                    StorageKey = $"test/{Guid.NewGuid():N}.pdf",
                    FileName = $"{type}.pdf",
                    ContentType = "application/pdf",
                    SizeBytes = 1024,
                    UploadedByUserId = uploader,
                    UploadedAt = DateTime.UtcNow
                });
            }
            await db.SaveChangesAsync();
        }

        public static Task AddFarmDocumentsAsync(SqlServerFixture fx, int farmerUserId) =>
            AddDocumentsAsync(fx, farmerUserId: farmerUserId, types: ["LandTitle", "NationalId"]);

        public static Task AddBusinessDocumentsAsync(SqlServerFixture fx, int businessId) =>
            AddDocumentsAsync(fx, businessId: businessId, types: ["RdbCertificate"]);

        public static async Task<int> UserIdAsync(SqlServerFixture fx, string email)
        {
            await using var db = fx.CreateDbContext();
            return await db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync();
        }

        /// <summary>A business waiting for verification, with one buyer user. Returns the business id.</summary>
        public static async Task<int> CreatePendingBusinessAsync(SqlServerFixture fx)
        {
            await using var db = fx.CreateDbContext();
            var suffix = Suffix();
            var business = new BuyerBusiness
            {
                Name = $"Pending Business {suffix}",
                BusinessType = "Hotel",
                RdbCompanyCode = Random.Shared.Next(100_000_000, 999_999_999).ToString(),
                Address = "Nyarutarama, Kigali",
                City = "Kigali",
                VerificationStatus = "Pending"
            };
            db.Users.Add(new AppUser
            {
                FullName = $"Pending Buyer {suffix}",
                Email = $"pending-{suffix}@agriflow.test",
                Role = "Buyer",
                BuyerBusiness = business
            });
            await db.SaveChangesAsync();
            return business.Id;
        }

        /// <summary>
        /// A self-registered farm (no agent) in the given verification status. Returns the farmer's user id,
        /// which is the id the admin and agent endpoints use for a farm.
        /// </summary>
        public static async Task<int> CreateFarmAsync(SqlServerFixture fx, string status = "Unverified")
        {
            await using var db = fx.CreateDbContext();
            var suffix = Suffix();
            var user = new AppUser
            {
                FullName = $"Test Farmer {suffix}",
                Email = $"farmer-{suffix}@agriflow.test",
                Role = "Farmer"
            };
            db.Users.Add(user);
            await db.SaveChangesAsync();

            db.FarmerProfiles.Add(new FarmerProfile
            {
                UserId = user.Id,
                FarmName = $"Test Farm {suffix}",
                NationalIdEncrypted = RandomNumberGenerator.GetBytes(64),
                NationalIdHash = RandomNumberGenerator.GetBytes(32),
                NationalIdMasked = "1 1990 8 ••••••• 00",
                LandUpi = $"9/99/99/{suffix}",
                Province = "Eastern",
                District = "Nyagatare",
                Sector = "Rukomo",
                Cell = "Gahurura",
                Village = "Ryabega",
                MainCrops = "Maize",
                FarmSizeHa = 1.5m,
                VerificationStatus = status,
                VerifiedAt = status == "Verified" ? DateTime.UtcNow : null
            });
            await db.SaveChangesAsync();
            return user.Id;
        }
    }
}
