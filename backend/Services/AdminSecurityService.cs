using backend.Data;
using backend.Data.Entities;
using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    /// <summary>
    /// Turns sign-in attempts and audit entries into alerts: password guessing, one address trying
    /// many accounts, changes to admin power, repeated access violations and unusual data access.
    /// Thresholds are in SecurityRules.
    /// </summary>
    public class AdminSecurityService(AppDbContext db) : IAdminSecurityService
    {
        private const int MaxAdminPowerAlerts = 20;

        public async Task<SecurityOverviewDto> GetOverviewAsync(int hours, CancellationToken ct = default)
        {
            hours = Math.Clamp(hours, 1, SecurityRules.MaxAlertHours);
            var now = DateTime.UtcNow;
            var since = now.AddHours(-hours);

            var failures = db.LoginAttempts.AsNoTracking()
                .Where(a => a.At >= since && LoginOutcome.Failures.Contains(a.Outcome));
            var logs = db.AuditLogs.AsNoTracking().Where(l => l.At >= since);

            var alerts = new List<SecurityAlertDto>();
            alerts.AddRange(await PasswordGuessingAsync(failures, ct));
            alerts.AddRange(await ManyAccountsOneAddressAsync(failures, ct));
            alerts.AddRange(await AdminPowerAsync(logs, ct));
            alerts.AddRange(await AccessViolationsAsync(logs, ct));
            alerts.AddRange(await DataAccessAsync(logs, ct));

            var ordered = alerts
                .OrderBy(a => a.Severity == AuditSeverity.Critical ? 0 : 1)
                .ThenByDescending(a => a.LastSeen)
                .ToList();

            return new SecurityOverviewDto(
                hours,
                since,
                await failures.CountAsync(ct),
                await db.Users.CountAsync(u => u.LockedUntil != null && u.LockedUntil > now, ct),
                await logs.CountAsync(l => l.Severity == AuditSeverity.Critical, ct),
                await logs.CountAsync(l => l.Severity == AuditSeverity.Warning, ct),
                ordered);
        }

        // Many failed sign-ins on one email (wrong passwords or codes, attempts while locked, unknown accounts)
        private static async Task<IEnumerable<SecurityAlertDto>> PasswordGuessingAsync(
            IQueryable<LoginAttempt> failures, CancellationToken ct)
        {
            var rows = await failures
                .GroupBy(a => a.Email)
                .Select(g => new
                {
                    Email = g.Key,
                    Count = g.Count(),
                    First = g.Min(a => a.At),
                    Last = g.Max(a => a.At),
                    UserId = g.Max(a => a.UserId),
                    Addresses = g.Select(a => a.IpAddress).Distinct().Count(),
                    Locks = g.Count(a => a.Outcome == LoginOutcome.Locked)
                })
                .Where(r => r.Count >= SecurityRules.GuessingFailures)
                .ToListAsync(ct);

            return rows.Select(r => new SecurityAlertDto(
                $"guessing:{r.Email}",
                "PasswordGuessing",
                r.Count >= SecurityRules.GuessingCriticalFailures ? AuditSeverity.Critical : AuditSeverity.Warning,
                r.UserId is null ? "Sign-in attempts on an unknown account" : "Repeated failed sign-ins",
                $"{r.Count} failed sign-ins for {r.Email} from {Plural(r.Addresses, "address", "addresses")}"
                    + (r.Locks > 0 ? $", {Plural(r.Locks, "attempt")} while locked" : "")
                    + (r.UserId is null ? ". No account uses this email." : "."),
                r.Count, r.First, r.Last, r.UserId, r.Email, null));
        }

        // One address failing on several different emails: someone trying a list of accounts
        private static async Task<IEnumerable<SecurityAlertDto>> ManyAccountsOneAddressAsync(
            IQueryable<LoginAttempt> failures, CancellationToken ct)
        {
            var rows = await failures
                .Where(a => a.IpAddress != null)
                .GroupBy(a => a.IpAddress!)
                .Select(g => new
                {
                    Ip = g.Key,
                    Accounts = g.Select(a => a.Email).Distinct().Count(),
                    Count = g.Count(),
                    First = g.Min(a => a.At),
                    Last = g.Max(a => a.At)
                })
                .Where(r => r.Accounts >= SecurityRules.SprayAccounts)
                .ToListAsync(ct);

            return rows.Select(r => new SecurityAlertDto(
                $"spray:{r.Ip}",
                "ManyAccountsOneAddress",
                AuditSeverity.Critical,
                "One address trying many accounts",
                $"{r.Ip} failed to sign in to {r.Accounts} different accounts ({Plural(r.Count, "attempt")}).",
                r.Count, r.First, r.Last, null, null, r.Ip));
        }

        // New admins, role changes and admins resetting someone else's sign-in: each one is listed
        private async Task<IEnumerable<SecurityAlertDto>> AdminPowerAsync(IQueryable<AuditLog> logs, CancellationToken ct)
        {
            var rows = await (
                    from l in logs
                    where l.Severity == AuditSeverity.Critical
                    join a in db.Users.AsNoTracking() on l.ActorUserId equals a.Id
                    orderby l.At descending, l.Id descending
                    select new { l.Id, l.At, l.Action, l.Summary, l.EntityId, l.IpAddress, l.ActorUserId, ActorName = a.FullName })
                .Take(MaxAdminPowerAlerts)
                .ToListAsync(ct);

            return rows.Select(r => new SecurityAlertDto(
                $"admin:{r.Id}",
                "AdminPower",
                AuditSeverity.Critical,
                r.Action switch
                {
                    "CreateUser" => "New admin account",
                    "ChangeUserRole" => "Role changed",
                    "AdminResetPassword" => "Password reset by an admin",
                    "AdminResetAuthenticator" => "Authenticator reset by an admin",
                    _ => r.Action
                },
                $"{r.ActorName}: {r.Summary}",
                1, r.At, r.At,
                int.TryParse(r.EntityId, out var target) ? target : null,
                null, r.IpAddress));
        }

        // The same user refused again and again: blocked agent actions, denied pages, wrong current passwords
        private async Task<IEnumerable<SecurityAlertDto>> AccessViolationsAsync(IQueryable<AuditLog> logs, CancellationToken ct)
        {
            var rows = await logs
                .Where(l => l.Result == "Blocked" && l.Action != "AccountLocked")
                .GroupBy(l => l.ActorUserId)
                .Select(g => new
                {
                    UserId = g.Key,
                    Count = g.Count(),
                    Denied = g.Count(l => l.Action == "AccessDenied"),
                    First = g.Min(l => l.At),
                    Last = g.Max(l => l.At),
                    Ip = g.Max(l => l.IpAddress)
                })
                .Where(r => r.Count >= SecurityRules.RepeatedBlocked)
                .ToListAsync(ct);

            if (rows.Count == 0) return [];
            var names = await UserNamesAsync(rows.Select(r => r.UserId), ct);

            return rows.Select(r =>
            {
                var who = names.TryGetValue(r.UserId, out var known) ? known : new UserLabel($"User #{r.UserId}", "user");
                return new SecurityAlertDto(
                    $"blocked:{r.UserId}",
                    "AccessViolations",
                    r.Count >= SecurityRules.RepeatedBlocked * 3 ? AuditSeverity.Critical : AuditSeverity.Warning,
                    "Repeated access violations",
                    $"{who.Name} ({who.Role}) was refused {Plural(r.Count, "time")}"
                        + (r.Denied > 0 ? $", {r.Denied} of them on pages their role can't open" : "") + ".",
                    r.Count, r.First, r.Last, r.UserId, null, r.Ip);
            });
        }

        // Several exports by one person, and sign-ins with a one-time recovery code
        private async Task<IEnumerable<SecurityAlertDto>> DataAccessAsync(IQueryable<AuditLog> logs, CancellationToken ct)
        {
            var rows = await logs
                .Where(l => l.Action == "ExportedUsers" || l.Action == "ExportedOwnData" || l.Action == "UsedMfaRecoveryCode")
                .GroupBy(l => new { l.ActorUserId, l.Action })
                .Select(g => new
                {
                    g.Key.ActorUserId,
                    g.Key.Action,
                    Count = g.Count(),
                    First = g.Min(l => l.At),
                    Last = g.Max(l => l.At),
                    Ip = g.Max(l => l.IpAddress)
                })
                .ToListAsync(ct);

            rows = rows.Where(r => r.Action == "UsedMfaRecoveryCode" || r.Count >= SecurityRules.RepeatedExports).ToList();
            if (rows.Count == 0) return [];
            var names = await UserNamesAsync(rows.Select(r => r.ActorUserId), ct);

            return rows.Select(r =>
            {
                var who = names.TryGetValue(r.ActorUserId, out var known) ? known : new UserLabel($"User #{r.ActorUserId}", "user");
                var (title, detail) = r.Action switch
                {
                    "ExportedUsers" => ("Many user list exports",
                        $"{who.Name} downloaded the user list {Plural(r.Count, "time")}."),
                    "ExportedOwnData" => ("Many personal data downloads",
                        $"{who.Name} ({who.Role}) downloaded their personal data {Plural(r.Count, "time")}."),
                    _ => ("Recovery code used",
                        $"{who.Name} ({who.Role}) used a one-time recovery code {Plural(r.Count, "time")} instead of their authenticator app.")
                };
                return new SecurityAlertDto(
                    $"data:{r.Action}:{r.ActorUserId}", "DataAccess", AuditSeverity.Warning,
                    title, detail, r.Count, r.First, r.Last, r.ActorUserId, null, r.Ip);
            });
        }

        public async Task<SignInAttemptPagedResponse> GetSignInsAsync(SignInAttemptQuery query, CancellationToken ct = default)
        {
            var page = Math.Max(1, query.Page);
            var pageSize = Math.Clamp(query.PageSize, 1, 100);

            var attempts = db.LoginAttempts.AsNoTracking();

            var outcome = query.Outcome?.Trim();
            if (string.Equals(outcome, "Failed", StringComparison.OrdinalIgnoreCase))
                attempts = attempts.Where(a => LoginOutcome.Failures.Contains(a.Outcome));
            else if (!string.IsNullOrEmpty(outcome))
                attempts = attempts.Where(a => a.Outcome == outcome);

            if (!string.IsNullOrWhiteSpace(query.Search))
            {
                var term = query.Search.Trim().ToLower();
                attempts = attempts.Where(a => a.Email.Contains(term) || (a.IpAddress != null && a.IpAddress.Contains(term)));
            }

            var total = await attempts.CountAsync(ct);

            var items = await (
                    from a in attempts
                    join u in db.Users.AsNoTracking() on a.UserId equals u.Id into users
                    from u in users.DefaultIfEmpty()
                    orderby a.At descending, a.Id descending
                    select new SignInAttemptItemDto(a.Id, a.At, a.Email, a.UserId,
                        u != null ? u.FullName : null, u != null ? u.Role : null, a.IpAddress, a.Outcome))
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync(ct);

            return new SignInAttemptPagedResponse(items, total, page, pageSize);
        }

        private async Task<Dictionary<int, UserLabel>> UserNamesAsync(IEnumerable<int> ids, CancellationToken ct)
        {
            var list = ids.Distinct().ToList();
            return await db.Users.AsNoTracking()
                .Where(u => list.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => new UserLabel(u.FullName, u.Role), ct);
        }

        private sealed record UserLabel(string Name, string Role);

        private static string Plural(int n, string one, string? many = null) =>
            $"{n} {(n == 1 ? one : many ?? one + "s")}";
    }
}
