using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace backend.Data.Entities;

[Table("listing_report")]
public class ListingReport
{
    [Key]
    public int Id { get; set; }

    public int ListingId { get; set; }
    public int ReportedByUserId { get; set; }

    [Required, MaxLength(500)]
    public string Reason { get; set; } = string.Empty;

    [Required, MaxLength(10)]
    public string Status { get; set; } = "Open";     // Open, Kept, Hidden

    public int? ReviewedByUserId { get; set; }

    [MaxLength(500)]
    public string? ReviewNote { get; set; }

    public DateTime? ReviewedAt { get; set; }
    public DateTime CreatedAt { get; set; }
}