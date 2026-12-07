namespace backend.Services
{
    public static class AccountRules
    {
        // The rejection that reaches this number deactivates the account
        public const int MaxVerificationRejections = 3;

        public const string RejectionBanReason = "Verification was rejected 3 times. Contact support to review your account.";
    }
}
