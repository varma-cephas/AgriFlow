using backend.Data;
using backend.Data.Entities;
using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    public class AdminModerationService(AppDbContext db) : IAdminModerationService
    {
        private const int PageSize = 20;
        private const int MaxTextLength = 500;
        private static readonly string[] Tabs = ["Reported", "Hidden", "All"];

        // =================================================================
        // GET /api/admin/moderation
        // =================================================================
        public async Task<ModerationResult<ModerationResponse>> GetModerationAsync(
            ModerationQuery query, CancellationToken ct = default)
        {
            var tab = "Reported";
            if (!string.IsNullOrWhiteSpace(query.Tab))
            {
                var match = Tabs.FirstOrDefault(t => t.Equals(query.Tab.Trim(), StringComparison.OrdinalIgnoreCase));
                if (match is null)
                    return new(ModerationOutcome.BadRequest, $"Tab must be one of: {string.Join(", ", Tabs)}.");
                tab = match;
            }

            var page = query.Page < 1 ? 1 : query.Page;

            var listings = db.Listings.AsNoTracking();
            var openReports = db.ListingReports.AsNoTracking().Where(r => r.Status == "Open");

            var reportedQuery = listings.Where(l => openReports.Any(r => r.ListingId == l.Id));
            var hiddenQuery = listings.Where(l => l.Status == "Hidden");

            // ---- KPIs and tab counts ----
            var now = DateTime.UtcNow;
            var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);

            var kpis = new ModerationKpis(
                LiveListings: await listings.CountAsync(l => l.Status == "Upcoming" || l.Status == "Available", ct),
                OpenReports: await openReports.CountAsync(ct),
                HiddenThisMonth: await hiddenQuery.CountAsync(l => l.UpdatedAt >= monthStart, ct),
                ResolvedThisMonth: await db.ListingReports.AsNoTracking()
                    .CountAsync(r => r.Status != "Open" && r.ReviewedAt != null && r.ReviewedAt >= monthStart, ct));

            var counts = new ModerationTabCounts(
                Reported: await reportedQuery.CountAsync(ct),
                Hidden: await hiddenQuery.CountAsync(ct),
                All: await listings.CountAsync(ct));

            var filtered = tab switch
            {
                "Reported" => reportedQuery,
                "Hidden" => hiddenQuery,
                _ => listings
            };

            var totalCount = tab switch
            {
                "Reported" => counts.Reported,
                "Hidden" => counts.Hidden,
                _ => counts.All
            };

            // ---- page of listings ----
            var rows = await filtered
                .OrderByDescending(l => l.UpdatedAt).ThenByDescending(l => l.Id)
                .Skip((page - 1) * PageSize)
                .Take(PageSize)
                .Select(l => new
                {
                    l.Id,
                    l.ListingCode,
                    Crop = l.Crop.Name,
                    l.Status,
                    l.PricePerUnit,
                    l.Unit,
                    FarmName = l.Farmer.FarmName,
                    l.HiddenBy,
                    l.HiddenReason
                })
                .ToListAsync(ct);

            // ---- open reports for the listings on this page ----
            var ids = rows.Select(r => r.Id).ToList();
            var reports = await (
                    from r in openReports
                    where ids.Contains(r.ListingId)
                    join u in db.Users on r.ReportedByUserId equals u.Id
                    orderby r.CreatedAt descending
                    select new
                    {
                        r.ListingId,
                        Dto = new OpenReportDto(
                            r.Id,
                            r.Reason,
                            u.BuyerBusiness != null ? u.BuyerBusiness.Name : u.FullName,
                            r.CreatedAt)
                    })
                .ToListAsync(ct);

            var reportsByListing = reports
                .GroupBy(r => r.ListingId)
                .ToDictionary(g => g.Key, g => g.Select(x => x.Dto).ToList());

            var items = rows.Select(l => new ModerationListingDto(
                    l.Id, l.ListingCode, l.Crop, l.Status, l.PricePerUnit, l.Unit, l.FarmName,
                    l.HiddenBy, l.HiddenReason,
                    reportsByListing.TryGetValue(l.Id, out var list) ? list : []))
                .ToList();

            var totalPages = totalCount == 0 ? 0 : (int)Math.Ceiling(totalCount / (double)PageSize);

            return new(ModerationOutcome.Success, "OK",
                new ModerationResponse(kpis, counts, tab, page, PageSize, totalCount, totalPages, items));
        }

        // =================================================================
        // POST /api/admin/listings/{id}/hide
        // =================================================================
        public async Task<ModerationResult<HideListingResponse>> HideListingAsync(
            int adminUserId, int listingId, string? reason, CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(reason))
                return new(ModerationOutcome.BadRequest, "A reason is required to hide a listing.");

            reason = reason.Trim();
            if (reason.Length > MaxTextLength)
                return new(ModerationOutcome.BadRequest, $"Reason must be {MaxTextLength} characters or fewer.");

            await using var tx = await db.Database.BeginTransactionAsync(ct);

            var listing = await db.Listings.FirstOrDefaultAsync(l => l.Id == listingId, ct);
            if (listing is null)
                return new(ModerationOutcome.NotFound, "Listing not found.");

            if (listing.Status == "Hidden")
                return new(ModerationOutcome.Conflict, "This listing is already hidden.");

            var now = DateTime.UtcNow;
            var previousStatus = listing.Status;

            listing.Status = "Hidden";
            listing.HiddenBy = "Admin";
            listing.HiddenReason = reason;
            listing.UpdatedAt = now;

            var reports = await db.ListingReports
                .Where(r => r.ListingId == listingId && r.Status == "Open")
                .ToListAsync(ct);

            foreach (var r in reports)
            {
                r.Status = "Hidden";
                r.ReviewedByUserId = adminUserId;
                r.ReviewedAt = now;
            }

            AddAudit(adminUserId, "Listing", listing.Id.ToString(), "Hidden listing",
                $"{listing.ListingCode}: {previousStatus} → Hidden; {reports.Count} open report(s) closed. Reason: {reason}");

            try
            {
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                await tx.RollbackAsync(ct);
                return new(ModerationOutcome.Conflict, "The listing was changed by someone else. Please refresh and try again.");
            }

            return new(ModerationOutcome.Success, "Listing hidden.",
                new HideListingResponse(listing.Id, listing.ListingCode, listing.Status, "Admin", reason,
                    reports.Count, "Listing hidden."));
        }

        // =================================================================
        // POST /api/admin/reports/{id}/keep
        // =================================================================
        public async Task<ModerationResult<KeepReportResponse>> KeepReportAsync(
            int adminUserId, int reportId, string? note, CancellationToken ct = default)
        {
            note = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
            if (note is not null && note.Length > MaxTextLength)
                return new(ModerationOutcome.BadRequest, $"Note must be {MaxTextLength} characters or fewer.");

            var report = await db.ListingReports.FirstOrDefaultAsync(r => r.Id == reportId, ct);
            if (report is null)
                return new(ModerationOutcome.NotFound, "Report not found.");

            if (report.Status != "Open")
                return new(ModerationOutcome.Conflict, $"This report has already been reviewed ({report.Status}).");

            var now = DateTime.UtcNow;
            report.Status = "Kept";
            report.ReviewedByUserId = adminUserId;
            report.ReviewedAt = now;
            report.ReviewNote = note;

            var listingCode = await db.Listings.AsNoTracking()
                .Where(l => l.Id == report.ListingId)
                .Select(l => l.ListingCode)
                .FirstOrDefaultAsync(ct) ?? report.ListingId.ToString();

            AddAudit(adminUserId, "ListingReport", report.Id.ToString(), "Kept listing",
                note is null
                    ? $"Report #{report.Id} on {listingCode} reviewed: listing kept."
                    : $"Report #{report.Id} on {listingCode} reviewed: listing kept. Note: {note}");

            await db.SaveChangesAsync(ct);

            return new(ModerationOutcome.Success, "Report reviewed; listing kept.",
                new KeepReportResponse(report.Id, report.ListingId, report.Status, adminUserId, now, note,
                    "Report reviewed; listing kept."));
        }

        private void AddAudit(int actorUserId, string entity, string entityId, string action, string summary)
        {
            db.AuditLogs.Add(new AuditLog
            {
                ActorUserId = actorUserId,
                Entity = entity,
                EntityId = entityId,
                Action = action,
                Summary = summary.Length > 500 ? summary[..500] : summary,
                Result = "Success"
            });
        }
    }
}
