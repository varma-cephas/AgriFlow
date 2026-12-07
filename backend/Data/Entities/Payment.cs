using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace backend.Data.Entities
{
    [Table("payment")]
    public class Payment
    {
        [Key]
        public int Id { get; set; }

        public int InvoiceId { get; set; }

        [Column(TypeName = "decimal(14,2)")]
        public decimal Amount { get; set; }

        [Required, MaxLength(20)]
        public string Method { get; set; } = string.Empty;     // MobileMoney, BankTransfer, Cash

        [Required, MaxLength(60)]
        public string Reference { get; set; } = string.Empty;

        public DateOnly PaidOn { get; set; }

        [Required, MaxLength(10)]
        public string Status { get; set; } = "Pending";        // Pending, Confirmed, Rejected

        public int SubmittedByUserId { get; set; }
        public DateTime SubmittedAt { get; set; }

        public int? ReviewedByUserId { get; set; }
        public DateTime? ReviewedAt { get; set; }

        [MaxLength(300)]
        public string? RejectReason { get; set; }

        [MaxLength(20)]
        public string? ReceiptNumber { get; set; }             // RCT-00042, set when confirmed

        [ForeignKey(nameof(InvoiceId))]
        public Invoice Invoice { get; set; } = null!;
    }
}
