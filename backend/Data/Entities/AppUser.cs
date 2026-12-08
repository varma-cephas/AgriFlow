using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace backend.Data.Entities
{
    [Table("app_user")]
    public class AppUser
    {
        [Key]
        public int Id { get; set; }

        [Required, MaxLength(150)]
        public string FullName { get; set; } = string.Empty;

        [MaxLength(256)]
        public string? Email { get; set; }

        [MaxLength(20)]
        public string? Phone { get; set; }

        [MaxLength(500)]
        public string? PasswordHash { get; set; }

        [Required, MaxLength(10)]
        public string Role { get; set; } = "Farmer";

        public bool IsActive { get; set; } = true;

        [MaxLength(300)]
        public string? SuspendedReason { get; set; }

        public int? BuyerBusinessId { get; set; }

        [MaxLength(100)]
        public string? JobTitle { get; set; }
        public bool IsMfaEnabled { get; set; }
        public string? TotpSecretEncrypted { get; set; }
        public string? MfaRecoveryCodesHash { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public DateTime? LastLoginAt { get; set; }

        // Goes up on password change / "sign out other devices"; tokens carrying an older value are refused
        public int SessionVersion { get; set; }

        // Which privacy notice the user accepted, and when (null: not yet; asked after sign-in)
        [MaxLength(20)]
        public string? PrivacyPolicyVersion { get; set; }

        public DateTime? PrivacyAcceptedAt { get; set; }

        // Next sign-in must replace the password (new staff, admin password reset)
        public bool MustChangePassword { get; set; }

        // Wrong passwords / codes in a row; reaching SecurityRules.MaxFailedLogins locks sign-in until LockedUntil
        public int FailedLoginCount { get; set; }

        public DateTime? LockedUntil { get; set; }

        // Navigation properties
        [ForeignKey(nameof(BuyerBusinessId))]
        public BuyerBusiness? BuyerBusiness { get; set; }

        public FarmerProfile? FarmerProfile { get; set; }
    }
}
