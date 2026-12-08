using backend.Data;
using backend.Data.Entities;
using backend.Services.Interfaces;

namespace backend.Services
{
    /// <summary>
    /// Records sign-in attempts and locks an account after SecurityRules.MaxFailedLogins wrong
    /// passwords or authenticator codes in a row. Like IAuditLogService it only adds rows and
    /// changes the tracked user; the caller's SaveChanges saves them.
    /// </summary>
    public class LoginGuard(
        AppDbContext db,
        IAuditLogService audit,
        INotificationService notifications,
        IHttpContextAccessor http) : ILoginGuard
    {
        public void Record(string email, int? userId, string outcome)
        {
            var clean = email.Trim().ToLowerInvariant();
            db.LoginAttempts.Add(new LoginAttempt
            {
                Email = clean.Length <= 256 ? clean : clean[..256],
                UserId = userId,
                IpAddress = SecurityRules.ClientIp(http.HttpContext),
                Outcome = outcome
            });
        }

        public bool Fail(AppUser user, string outcome)
        {
            Record(user.Email ?? string.Empty, user.Id, outcome);

            user.FailedLoginCount++;
            if (user.FailedLoginCount < SecurityRules.MaxFailedLogins)
                return false;

            user.FailedLoginCount = 0;
            user.LockedUntil = DateTime.UtcNow.AddMinutes(SecurityRules.LockoutMinutes);

            var what = outcome == LoginOutcome.WrongCode ? "authenticator codes" : "passwords";
            audit.Add(user.Id, "AppUser", user.Id.ToString(), "AccountLocked",
                $"Sign-in locked for {SecurityRules.LockoutMinutes} minutes after {SecurityRules.MaxFailedLogins} wrong {what} in a row ({user.Email})",
                result: "Blocked");

            notifications.Notify(user.Id, "AccountLocked", "Sign-in was locked",
                $"Someone entered {SecurityRules.MaxFailedLogins} wrong {what} for your account, so sign-in is locked for " +
                $"{SecurityRules.LockoutMinutes} minutes. If this wasn't you, change your password.",
                $"/{user.Role.ToLowerInvariant()}/account");
            return true;
        }

        public void Succeed(AppUser user)
        {
            Record(user.Email ?? string.Empty, user.Id, LoginOutcome.Success);
            user.FailedLoginCount = 0;
            user.LockedUntil = null;
        }
    }
}
