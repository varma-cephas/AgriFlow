using System.ComponentModel.DataAnnotations;

namespace backend.Models.Auth
{
    // ---------- Requests ----------

    public class UpdateMyProfileRequest
    {
        [Required, MaxLength(100)]
        public string FullName { get; set; } = string.Empty;

        [MaxLength(20)]
        public string? Phone { get; set; }

        /// <summary>Farmers only: Kinyarwanda | English | French</summary>
        public string? PreferredLanguage { get; set; }
    }

    public class SetLanguageRequest
    {
        /// <summary>Kinyarwanda | English | French</summary>
        [Required]
        public string Language { get; set; } = string.Empty;
    }

    public class ChangePasswordRequest
    {
        [Required]
        public string CurrentPassword { get; set; } = string.Empty;

        [Required, MinLength(8), MaxLength(100)]
        public string NewPassword { get; set; } = string.Empty;
    }

    public class CloseAccountRequest
    {
        [Required]
        public string Password { get; set; } = string.Empty;

        [MaxLength(300)]
        public string? Reason { get; set; }
    }

    // ---------- Responses ----------

    public record AccountDto(
        int Id,
        string FullName,
        string? Email,
        string? Phone,
        string Role,
        string? PreferredLanguage,      // farmers only
        DateTime CreatedAt,
        DateTime? LastLoginAt,
        bool CanClose,                  // false for staff, or while orders/invoices are open
        string? CloseBlockedReason);

    // A new sign-in token for this device after the old ones were signed out
    public record SessionRenewedResponse(string Message, AuthResponse Auth);

    public enum AccountOutcome { Success, BadRequest, Forbidden, NotFound, Conflict }

    public record AccountResult<T>(AccountOutcome Outcome, string Message, T? Data = default);
}
