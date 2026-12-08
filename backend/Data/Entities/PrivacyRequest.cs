using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace backend.Data.Entities
{
    // A user's request to have their personal data erased; an admin completes or rejects it
    [Table("privacy_request")]
    public class PrivacyRequest
    {
        [Key]
        public int Id { get; set; }

        public int UserId { get; set; }

        [Required, MaxLength(20)]
        public string Type { get; set; } = "Erasure";

        [Required, MaxLength(20)]
        public string Status { get; set; } = "Pending";        // Pending, Completed, Rejected

        [MaxLength(500)]
        public string? Reason { get; set; }

        public DateTime RequestedAt { get; set; } = DateTime.UtcNow;

        public int? ReviewedByUserId { get; set; }

        public DateTime? ReviewedAt { get; set; }

        [MaxLength(500)]
        public string? ReviewNote { get; set; }

        [ForeignKey(nameof(UserId))]
        public AppUser User { get; set; } = null!;
    }
}
