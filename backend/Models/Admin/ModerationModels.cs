namespace backend.Models.Admin
{
    public class ModerationQuery
    {
        /// <summary>Reported | Hidden | All (default Reported).</summary>
        public string? Tab { get; set; }

        public int Page { get; set; } = 1;
    }

    public record OpenReportDto(
        int Id,
        string Reason,
        string ReporterBusiness,
        DateTime ReportedAt);

    public record ModerationListingDto(
        int Id,
        string ListingCode,
        string Crop,
        string Status,
        decimal PricePerUnit,   // RWF
        string Unit,
        string FarmName,
        string? HiddenBy,
        string? HiddenReason,
        List<OpenReportDto> OpenReports);

    public record ModerationKpis(
        int LiveListings,        // Upcoming + Available
        int OpenReports,
        int HiddenThisMonth,
        int ResolvedThisMonth);  // reports reviewed (Kept or Hidden) this month

    public record ModerationTabCounts(int Reported, int Hidden, int All);

    public record ModerationResponse(
        ModerationKpis Kpis,
        ModerationTabCounts Counts,
        string Tab,
        int Page,
        int PageSize,
        int TotalCount,
        int TotalPages,
        List<ModerationListingDto> Listings);

    public class HideListingRequest
    {
        public string? Reason { get; set; }
    }

    public class KeepReportRequest
    {
        public string? Note { get; set; }
    }

    public record HideListingResponse(
        int ListingId,
        string ListingCode,
        string Status,
        string HiddenBy,
        string HiddenReason,
        int ReportsClosed,
        string Message);

    public record KeepReportResponse(
        int ReportId,
        int ListingId,
        string Status,
        int ReviewedByUserId,
        DateTime ReviewedAt,
        string? ReviewNote,
        string Message);

    public enum ModerationOutcome { Success, BadRequest, NotFound, Conflict }

    public record ModerationResult<T>(ModerationOutcome Outcome, string Message, T? Data = default);
}
