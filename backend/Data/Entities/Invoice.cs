using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace backend.Data.Entities
{
    [Table("invoice")]
    public class Invoice
    {
        [Key]
        public int Id { get; set; }

        [Required, MaxLength(20)]
        public string InvoiceNumber { get; set; } = string.Empty;

        public int OrderId { get; set; }

        [Column(TypeName = "decimal(14,2)")]
        public decimal Amount { get; set; }

        [Required, MaxLength(10)]
        public string Status { get; set; } = "Unpaid";

        public DateTime IssuedAt { get; set; } = DateTime.UtcNow;

        public DateOnly DueDate { get; set; }

        public DateTime? PaidAt { get; set; }

        [MaxLength(40)]
        public string? PaymentMethod { get; set; }

        [MaxLength(60)]
        public string? PaymentReference { get; set; }

        [ForeignKey(nameof(OrderId))]
        public Order Order { get; set; } = null!;
    }
}
