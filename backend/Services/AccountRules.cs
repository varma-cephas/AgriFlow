using backend.Data.Entities;
using backend.Services.Interfaces;

namespace backend.Services
{
    public static class AccountRules
    {
        // The rejection that reaches this number deactivates the account
        public const int MaxVerificationRejections = 3;

        public const string RejectionBanReason = "Verification was rejected 3 times. Contact support to review your account.";

        // Deactivates a user whose verification hit the limit; used for admin rejections and failed agent visits
        public static void BanAfterRejections(AppUser user, IAuditLogService audit, int actorUserId)
        {
            user.IsActive = false;
            user.SuspendedReason = RejectionBanReason;
            audit.Add(actorUserId, "AppUser", user.Id.ToString(), "BanAfterRejections",
                $"Deactivated {user.FullName} ({user.Email}) after {MaxVerificationRejections} rejected verifications");
        }
    }
}
