using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace backend.Data.Entities
{
    [Table("dispute")]
    public class Dispute
    {
        [Key]
        public int Id { get; set; }

        public int OrderItemId { get; set; }
        public int RaisedByUserId { get; set; }

        [MaxLength(1000)]
        public string? BuyerStatement { get; set; }

        [MaxLength(1000)]
        public string? FarmerStatement { get; set; }

        [Required, MaxLength(10)]
        public string Status { get; set; } = "Open";        // Open, Resolved

        [MaxLength(12)]
        public string? Outcome { get; set; }                // BuyerCheck, FarmSide, Split

        [Column(TypeName = "decimal(12,2)")]
        public decimal? BilledQty { get; set; }

        [MaxLength(1000)]
        public string? ResolutionNote { get; set; }

        public int? ResolvedByUserId { get; set; }
        public DateTime? ResolvedAt { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        [ForeignKey(nameof(OrderItemId))]
        public OrderItem OrderItem { get; set; } = null!;
    }
}
