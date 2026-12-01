using backend.Models.ListingReports;

namespace backend.Services.Interfaces;

public interface IListingReportService
{
    Task<ReportListingResult> ReportAsync(int userId, int businessId, ReportListingRequest request, CancellationToken ct = default);
}