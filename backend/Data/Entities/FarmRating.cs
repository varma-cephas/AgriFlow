using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace backend.Data.Entities
{
    // A buyer's rating of a farm for one delivered order (one per order and farm)
    [Table("farm_rating")]
    public class FarmRating
    {
        [Key]
        public int Id { get; set; }

        public int OrderId { get; set; }

        // FarmerProfile.UserId
        public int FarmerId { get; set; }

        public int BuyerBusinessId { get; set; }

        public int RatedByUserId { get; set; }

        public byte Stars { get; set; }          // 1–5

        [MaxLength(300)]
        public string? Comment { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

        // The farm can report an unfair comment; an admin keeps or hides it. Stars always count.
        public bool CommentHidden { get; set; }

        [MaxLength(10)]
        public string? ReportStatus { get; set; }        // null, Open, Kept, Hidden

        [MaxLength(300)]
        public string? ReportReason { get; set; }

        public DateTime? ReportedAt { get; set; }

        public int? ReviewedByUserId { get; set; }

        public DateTime? ReviewedAt { get; set; }

        [MaxLength(500)]
        public string? ReviewNote { get; set; }

        public Order Order { get; set; } = null!;

        public FarmerProfile Farmer { get; set; } = null!;

        public BuyerBusiness BuyerBusiness { get; set; } = null!;
    }
}
