using System.ComponentModel.DataAnnotations;

namespace backend.Models.Privacy
{
    public enum PrivacyOutcome { Success, BadRequest, NotFound, Conflict, Forbidden }

    public record PrivacyResult<T>(PrivacyOutcome Outcome, string Message, T? Data = default);

    public class RequestErasureRequest
    {
        [Required, MaxLength(100)]
        public string Password { get; set; } = string.Empty;

        [MaxLength(500)]
        public string? Reason { get; set; }
    }

    public class ReviewPrivacyRequest
    {
        [MaxLength(500)]
        public string? Note { get; set; }
    }

    public class PrivacyStatusDto
    {
        public string CurrentVersion { get; set; } = string.Empty;
        public string? AcceptedVersion { get; set; }
        public DateTime? AcceptedAt { get; set; }
        public bool AcceptanceNeeded { get; set; }
        public PrivacyRequestDto? LatestRequest { get; set; }
        /// <summary>Why an erasure request cannot be made now (open orders, staff account), or null.</summary>
        public string? ErasureBlockedReason { get; set; }
    }

    public class PrivacyRequestDto
    {
        public int Id { get; set; }
        public string Type { get; set; } = string.Empty;
        public string Status { get; set; } = string.Empty;
        public string? Reason { get; set; }
        public DateTime RequestedAt { get; set; }
        public DateTime? ReviewedAt { get; set; }
        public string? ReviewNote { get; set; }
    }

    public class AdminPrivacyRequestDto : PrivacyRequestDto
    {
        public int UserId { get; set; }
        public string FullName { get; set; } = string.Empty;
        public string? Email { get; set; }
        public string Role { get; set; } = string.Empty;
        public string? FarmOrBusiness { get; set; }
        public string? ReviewedBy { get; set; }
        /// <summary>Open orders or unpaid invoices that stop the erasure for now, or null.</summary>
        public string? BlockedReason { get; set; }
    }

    public class AdminPrivacyRequestListResponse
    {
        public List<AdminPrivacyRequestDto> Items { get; set; } = [];
        public int PendingCount { get; set; }
    }
}
