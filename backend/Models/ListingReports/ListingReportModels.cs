using System.ComponentModel.DataAnnotations;
using backend.Models.Orders;

namespace backend.Models.ListingReports;

public class ReportListingRequest
{
    public int ListingId { get; set; }

    [Required, MaxLength(500)]
    public string Reason { get; set; } = string.Empty;
}

public record ReportListingResponse(
    int ReportId,
    int ListingId,
    string ListingCode,
    string Reason,
    string Status,
    DateTime CreatedAt);

public record ReportListingResult(ServiceOutcome Outcome, string Message, ReportListingResponse? Data = null);