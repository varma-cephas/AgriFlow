namespace backend.Models.Admin
{
    // One pattern worth an admin's attention, worked out from login_attempt and audit_log
    public record SecurityAlertDto(
        string Key,                 // stable per pattern, e.g. guessing:someone@example.com
        string Type,                // PasswordGuessing | ManyAccountsOneAddress | AdminPower | AccessViolations | DataAccess
        string Severity,            // Warning | Critical
        string Title,
        string Detail,
        int Count,
        DateTime FirstSeen,
        DateTime LastSeen,
        int? UserId,
        string? Email,
        string? IpAddress
    );

    public record SecurityOverviewDto(
        int Hours,
        DateTime Since,
        int FailedSignIns,
        int LockedAccounts,
        int CriticalEvents,
        int WarningEvents,
        IReadOnlyList<SecurityAlertDto> Alerts
    );

    public class SignInAttemptQuery
    {
        public string? Outcome { get; set; }   // Failed (every failure) or one LoginOutcome value
        public string? Search { get; set; }    // email or IP address
        public int Page { get; set; } = 1;
        public int PageSize { get; set; } = 25;
    }

    public record SignInAttemptItemDto(
        long Id, DateTime At, string Email, int? UserId, string? UserName, string? UserRole, string? IpAddress, string Outcome);

    public record SignInAttemptPagedResponse(
        IReadOnlyList<SignInAttemptItemDto> Items, int TotalCount, int Page, int PageSize);
}
