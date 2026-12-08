using backend.Data;
using backend.Models.Auth;
using backend.Services.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    /// <summary>
    /// A rejected farmer or buyer corrects their details and sends them back to the admin queue.
    /// Allowed while the account is active, i.e. before the rejection limit bans it.
    /// </summary>
    public class VerificationResubmitService(
        AppDbContext db,
        INationalIdProtector nidProtector,
        IAuditLogService audit,
        INotificationService notifications) : IVerificationResubmitService
    {
        public async Task<(RegistrationOutcome Outcome, string Message, ResubmitVerificationResponse? Data)> ResubmitFarmAsync(
            int farmerUserId, ResubmitFarmRequest req, CancellationToken ct = default)
        {
            var farm = await db.FarmerProfiles
                .Include(f => f.User)
                .FirstOrDefaultAsync(f => f.UserId == farmerUserId, ct);

            if (farm is null || !farm.User.IsActive)
                return (RegistrationOutcome.Invalid, "Farm not found.", null);

            // Rejected: send corrected details back for review. Unverified (still waiting): just correct them.
            var isUpdate = farm.VerificationStatus == "Unverified";
            if (farm.VerificationStatus != "Rejected" && !isUpdate)
                return (RegistrationOutcome.Invalid, $"Farm details can only be changed before verification. Your farm is {farm.VerificationStatus}.", null);

            if (!isUpdate && farm.RejectionCount >= AccountRules.MaxVerificationRejections)
                return (RegistrationOutcome.Invalid, "This farm has reached the rejection limit and can't be resubmitted.", null);

            var cleanUpi = req.LandUpi.Trim();
            if (await db.FarmerProfiles.AnyAsync(f => f.UserId != farmerUserId && f.LandUpi == cleanUpi, ct))
                return (RegistrationOutcome.Conflict, "This Land UPI is already registered.", null);

            if (!string.IsNullOrWhiteSpace(req.NationalId))
            {
                byte[] encrypted, hash;
                string masked;
                try
                {
                    (encrypted, hash, masked) = nidProtector.Protect(req.NationalId);
                }
                catch (ArgumentException ex)
                {
                    return (RegistrationOutcome.Invalid, ex.Message, null);
                }

                if (await db.FarmerProfiles.AnyAsync(f => f.UserId != farmerUserId && f.NationalIdHash == hash, ct))
                    return (RegistrationOutcome.Conflict, "This National ID is already registered to another farmer.", null);

                farm.NationalIdEncrypted = encrypted;
                farm.NationalIdHash = hash;
                farm.NationalIdMasked = masked;
            }

            farm.FarmName = req.FarmName.Trim();
            farm.LandUpi = cleanUpi;
            farm.Province = req.Province.Trim();
            farm.District = req.District.Trim();
            farm.Sector = req.Sector.Trim();
            farm.Cell = req.Cell.Trim();
            farm.Village = req.Village.Trim();
            farm.MainCrops = req.MainCrops.Trim();
            farm.FarmSizeHa = req.FarmSizeHa;

            if (isUpdate)
            {
                audit.Add(farmerUserId, "FarmerProfile", farm.UserId.ToString(), "UpdatedFarmDetails",
                    $"Corrected farm details for \"{farm.FarmName}\" while waiting for verification");
            }
            else
            {
                farm.VerificationStatus = "Unverified";
                farm.RejectionReason = null;
                farm.VerifiedByUserId = null;
                farm.VerifiedAt = null;

                audit.Add(farmerUserId, "FarmerProfile", farm.UserId.ToString(), "ResubmitFarm",
                    $"Resubmitted farm \"{farm.FarmName}\" for verification after rejection {farm.RejectionCount} of {AccountRules.MaxVerificationRejections}");
                await notifications.NotifyAdminsAsync("VerificationResubmitted", $"{farm.FarmName} sent its details again",
                    $"Attempt {farm.RejectionCount + 1} of {AccountRules.MaxVerificationRejections}.", "/admin/verification/farms", ct);
            }

            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex))
            {
                return (RegistrationOutcome.Conflict, "Duplicate National ID or Land UPI detected.", null);
            }

            return (RegistrationOutcome.Success, isUpdate ? "Farm details updated." : "Farm resubmitted.",
                new ResubmitVerificationResponse(farm.VerificationStatus, farm.RejectionCount,
                    AccountRules.MaxVerificationRejections,
                    isUpdate ? "Your farm details were updated." : "Your farm details were sent for review again."));
        }

        public async Task<(RegistrationOutcome Outcome, string Message, ResubmitVerificationResponse? Data)> ResubmitBusinessAsync(
            int buyerUserId, ResubmitBusinessRequest req, CancellationToken ct = default)
        {
            var user = await db.Users
                .Include(u => u.BuyerBusiness)
                .FirstOrDefaultAsync(u => u.Id == buyerUserId && u.IsActive, ct);

            var business = user?.BuyerBusiness;
            if (business is null)
                return (RegistrationOutcome.Invalid, "Business not found.", null);

            // Rejected: send corrected details back for review. Pending (still waiting): just correct them.
            var isUpdate = business.VerificationStatus == "Pending";
            if (business.VerificationStatus != "Rejected" && !isUpdate)
                return (RegistrationOutcome.Invalid, $"Business details can only be changed before verification. Your business is {business.VerificationStatus}.", null);

            if (!isUpdate && business.RejectionCount >= AccountRules.MaxVerificationRejections)
                return (RegistrationOutcome.Invalid, "This business has reached the rejection limit and can't be resubmitted.", null);

            var cleanRdb = req.RdbCompanyCode.Trim().ToUpperInvariant();
            if (await db.BuyerBusinesses.AnyAsync(b => b.Id != business.Id && b.RdbCompanyCode == cleanRdb, ct))
                return (RegistrationOutcome.Conflict, "This RDB Company Code is already registered.", null);

            business.Name = req.BusinessName.Trim();
            business.BusinessType = req.BusinessType;
            business.RdbCompanyCode = cleanRdb;
            business.Address = req.Address.Trim();
            business.City = req.City.Trim();

            if (isUpdate)
            {
                audit.Add(buyerUserId, "BuyerBusiness", business.Id.ToString(), "UpdatedBusinessDetails",
                    $"Corrected business details for \"{business.Name}\" (RDB {business.RdbCompanyCode}) while waiting for verification");
            }
            else
            {
                business.VerificationStatus = "Pending";
                business.RejectionReason = null;
                business.VerifiedByUserId = null;
                business.VerifiedAt = null;

                audit.Add(buyerUserId, "BuyerBusiness", business.Id.ToString(), "ResubmitBusiness",
                    $"Resubmitted business \"{business.Name}\" (RDB {business.RdbCompanyCode}) for verification after rejection {business.RejectionCount} of {AccountRules.MaxVerificationRejections}");
                await notifications.NotifyAdminsAsync("VerificationResubmitted", $"{business.Name} sent its details again",
                    $"Attempt {business.RejectionCount + 1} of {AccountRules.MaxVerificationRejections}.", "/admin/verification/businesses", ct);
            }

            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex))
            {
                return (RegistrationOutcome.Conflict, "This RDB Company Code is already registered.", null);
            }

            return (RegistrationOutcome.Success, isUpdate ? "Business details updated." : "Business resubmitted.",
                new ResubmitVerificationResponse(business.VerificationStatus, business.RejectionCount,
                    AccountRules.MaxVerificationRejections,
                    isUpdate ? "Your business details were updated." : "Your business details were sent for review again."));
        }

        private static bool IsUniqueConstraintViolation(DbUpdateException ex) =>
            ex.InnerException is SqlException { Number: 2601 or 2627 };
    }
}
