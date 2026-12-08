namespace backend.Services
{
    public static class SecurityRules
    {
        // Wrong passwords or authenticator codes in a row before sign-in is locked
        public const int MaxFailedLogins = 5;
        public const int LockoutMinutes = 15;

        // Security alerts (AdminSecurityService)
        public const int DefaultAlertHours = 24;
        public const int MaxAlertHours = 24 * 7;
        public const int GuessingFailures = 5;          // failed sign-ins on one email
        public const int GuessingCriticalFailures = 15;
        public const int SprayAccounts = 3;             // one IP failing on this many different emails
        public const int RepeatedBlocked = 3;           // blocked / denied actions by one user
        public const int RepeatedExports = 3;           // user list or own-data exports by one user

        // Client address as seen by the API. Behind Caddy, ASPNETCORE_FORWARDEDHEADERS_ENABLED makes this
        // the browser's address (Caddy replaces any X-Forwarded-For the browser sends).
        public static string? ClientIp(HttpContext? context)
        {
            var ip = context?.Connection.RemoteIpAddress;
            if (ip is null) return null;
            if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
            var text = ip.ToString();
            return text.Length <= 45 ? text : text[..45];
        }

        public static bool IsLocked(DateTime? lockedUntil, DateTime now) => lockedUntil is { } until && until > now;

        public static int MinutesLeft(DateTime lockedUntil, DateTime now) =>
            Math.Max(1, (int)Math.Ceiling((lockedUntil - now).TotalMinutes));

        public static string LockedMessage(DateTime lockedUntil, DateTime now)
        {
            var minutes = MinutesLeft(lockedUntil, now);
            return $"Too many failed attempts. Sign-in is locked for {minutes} more minute{(minutes == 1 ? "" : "s")}, or ask an admin to unlock your account.";
        }
    }

    // Level of an audit_log row. Set from the action unless the caller passes one.
    public static class AuditSeverity
    {
        public const string Info = "Info";
        public const string Warning = "Warning";
        public const string Critical = "Critical";

        public static readonly string[] All = [Info, Warning, Critical];

        // Changes to who holds admin power, and admins taking over someone's sign-in
        private static readonly HashSet<string> CriticalActions =
        [
            "ChangeUserRole", "AdminResetPassword", "AdminResetAuthenticator"
        ];

        private static readonly HashSet<string> WarningActions =
        [
            "DeactivateUser", "BanAfterRejections", "UsedMfaRecoveryCode", "CompletedDataErasure",
            "AccountLocked", "ExportedUsers", "AccessDenied"
        ];

        public static string For(string action, string result)
        {
            if (CriticalActions.Contains(action)) return Critical;
            if (WarningActions.Contains(action) || result == "Blocked") return Warning;
            return Info;
        }
    }
}
