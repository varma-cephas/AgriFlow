using System.Data;
using backend.Data;
using backend.Data.Entities;
using backend.Models.ListingReports;
using backend.Models.Orders;
using backend.Services.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Services;

public class ListingReportService(AppDbContext db) : IListingReportService
{
    public async Task<ReportListingResult> ReportAsync(
        int userId, int businessId, ReportListingRequest req, CancellationToken ct = default)
    {
        // ---------- Check the request itself ----------
        var reason = req.Reason?.Trim() ?? "";
        if (reason.Length < 5 || reason.Length > 500)
            return new ReportListingResult(ServiceOutcome.BadRequest,
                "Describe the problem in 5 to 500 characters.");

        // ---------- Only verified buyers ----------
        var businessStatus = await db.BuyerBusinesses.AsNoTracking()
            .Where(b => b.Id == businessId)
            .Select(b => b.VerificationStatus)
            .FirstOrDefaultAsync(ct);

        if (businessStatus != "Verified")
            return new ReportListingResult(ServiceOutcome.Forbidden,
                "Your business must be verified before you can report a listing.");

        // ---------- The listing must exist and be visible to buyers ----------
        var listing = await db.Listings.AsNoTracking()
            .Where(l => l.Id == req.ListingId
                     && l.Farmer.VerificationStatus == "Verified"
                     && l.Status != "Hidden")
            .Select(l => new { l.Id, l.ListingCode })
            .FirstOrDefaultAsync(ct);

        if (listing is null)
            return new ReportListingResult(ServiceOutcome.NotFound, "Listing not found.");

        // ---------- Check for a duplicate and insert, in one serializable transaction ----------
        try
        {
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);

            var alreadyOpen = await db.ListingReports.AnyAsync(r =>
                r.ListingId == listing.Id && r.ReportedByUserId == userId && r.Status == "Open", ct);

            if (alreadyOpen)
            {
                await tx.RollbackAsync(ct);
                return new ReportListingResult(ServiceOutcome.Conflict,
                    "You have already reported this listing. Our team is reviewing it.");
            }

            var report = new ListingReport
            {
                ListingId = listing.Id,
                ReportedByUserId = userId,
                Reason = reason,
                Status = "Open",
                CreatedAt = DateTime.UtcNow
            };
            db.ListingReports.Add(report);
            await db.SaveChangesAsync(ct);

            db.AuditLogs.Add(new AuditLog
            {
                ActorUserId = userId,
                Entity = "ListingReport",
                EntityId = report.Id.ToString(),
                Action = "Reported listing",
                Summary = $"{listing.ListingCode}: {reason}",
                Result = "Success"
            });
            await db.SaveChangesAsync(ct);

            await tx.CommitAsync(ct);

            return new ReportListingResult(ServiceOutcome.Ok, "Reported.", new ReportListingResponse(
                report.Id, listing.Id, listing.ListingCode, report.Reason, report.Status, report.CreatedAt));
        }
        catch (Exception ex) when (IsDeadlock(ex))
        {
            // Two reports from the same buyer at the same moment: treat as already reported.
            return new ReportListingResult(ServiceOutcome.Conflict,
                "You have already reported this listing, or the system was busy. Please try again.");
        }
    }

    private static bool IsDeadlock(Exception ex)
    {
        for (var e = ex; e is not null; e = e.InnerException)
            if (e is SqlException { Number: 1205 }) return true;
        return false;
    }
}