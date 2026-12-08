using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace backend.Data.Entities
{
    // One sign-in attempt, also for emails with no account. Feeds the admin security alerts.
    [Table("login_attempt")]
    public class LoginAttempt
    {
        [Key]
        public long Id { get; set; }

        public DateTime At { get; set; } = DateTime.UtcNow;

        [Required, MaxLength(256)]
        public string Email { get; set; } = string.Empty;

        public int? UserId { get; set; }

        [MaxLength(45)]
        public string? IpAddress { get; set; }

        // LoginOutcome values
        [Required, MaxLength(20)]
        public string Outcome { get; set; } = string.Empty;
    }

    public static class LoginOutcome
    {
        public const string Success = "Success";
        public const string WrongPassword = "WrongPassword";
        public const string UnknownAccount = "UnknownAccount";
        public const string Locked = "Locked";
        public const string Suspended = "Suspended";
        public const string WrongCode = "WrongCode";

        public static readonly string[] Failures = [WrongPassword, UnknownAccount, Locked, WrongCode];
    }
}
