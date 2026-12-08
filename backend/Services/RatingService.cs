using backend.Data;
using backend.Data.Entities;
using backend.Models.Ratings;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    // Buyers rate farms after a delivery; farms see and report; admins keep or hide reported comments
    public class RatingService(AppDbContext db, IAuditLogService audit, INotificationService notifications) : IRatingService
    {
        public async Task<RatingResult<List<RateableFarmDto>>> GetForOrderAsync(int buyerUserId, int businessId, int orderId, CancellationToken ct = default)
        {
            if (!await db.Orders.AnyAsync(o => o.Id == orderId && o.BuyerBusinessId == businessId, ct))
                return new(RatingOutcome.NotFound, "Order not found.");

            return new(RatingOutcome.Success, "OK", await RateableFarmsAsync(orderId, null, ct));
        }

        public async Task<RatingResult<RateableFarmDto>> RateAsync(int buyerUserId, int businessId, int orderId, int farmerId, RateFarmRequest req, CancellationToken ct = default)
        {
            var order = await db.Orders.FirstOrDefaultAsync(o => o.Id == orderId && o.BuyerBusinessId == businessId, ct);
            if (order is null) return new(RatingOutcome.NotFound, "Order not found.");

            if (req.Stars is < 1 or > 5) return new(RatingOutcome.BadRequest, "Choose 1 to 5 stars.");
            var comment = string.IsNullOrWhiteSpace(req.Comment) ? null : req.Comment.Trim();
            if (comment?.Length > RatingRules.MaxComment)
                return new(RatingOutcome.BadRequest, $"Keep the comment to {RatingRules.MaxComment} characters.");

            var farm = (await RateableFarmsAsync(orderId, farmerId, ct)).FirstOrDefault();
            if (farm is null) return new(RatingOutcome.NotFound, "This farm is not part of the order.");
            if (!farm.CanRate) return new(RatingOutcome.Conflict, farm.NotPossibleReason ?? "This farm cannot be rated now.");

            var now = DateTime.UtcNow;
            var rating = await db.FarmRatings.FirstOrDefaultAsync(r => r.OrderId == orderId && r.FarmerId == farmerId, ct);
            var isNew = rating is null;
            if (rating is null)
            {
                rating = new FarmRating { OrderId = orderId, FarmerId = farmerId, BuyerBusinessId = businessId, CreatedAt = now };
                db.FarmRatings.Add(rating);
            }
            else if (rating.Comment != comment)
            {
                // A new comment replaces the reviewed one, so any earlier decision no longer applies
                rating.CommentHidden = false;
                rating.ReportStatus = null;
                rating.ReportReason = null;
                rating.ReportedAt = null;
                rating.ReviewedByUserId = null;
                rating.ReviewedAt = null;
                rating.ReviewNote = null;
            }

            rating.RatedByUserId = buyerUserId;
            rating.Stars = (byte)req.Stars;
            rating.Comment = comment;
            rating.UpdatedAt = now;

            audit.Add(buyerUserId, "FarmRating", null, isNew ? "RatedFarm" : "ChangedFarmRating",
                $"{req.Stars}★ for {farm.FarmName} on order {order.OrderNumber}.");
            if (isNew)
                notifications.Notify(farmerId, "FarmRated", $"New rating: {req.Stars} of 5 stars",
                    $"Order {order.OrderNumber}{(comment is null ? "" : ": “" + Shorten(comment) + "”")}", "/farmer/dashboard");
            await db.SaveChangesAsync(ct);

            return new(RatingOutcome.Success, "OK", (await RateableFarmsAsync(orderId, farmerId, ct)).Single());
        }

        public async Task<RatingResult<FarmRatingsDto>> GetForFarmAsync(int farmerId, CancellationToken ct = default)
        {
            var items = await db.FarmRatings.AsNoTracking().Where(r => r.FarmerId == farmerId)
                .OrderByDescending(r => r.CreatedAt).Take(100)
                .Select(r => new FarmRatingItemDto
                {
                    Id = r.Id, Stars = r.Stars, Comment = r.Comment, CommentHidden = r.CommentHidden,
                    CreatedAt = r.CreatedAt, UpdatedAt = r.UpdatedAt,
                    OrderNumber = r.Order.OrderNumber, Buyer = r.BuyerBusiness.Name,
                    ReportStatus = r.ReportStatus, ReviewNote = r.ReviewNote
                })
                .ToListAsync(ct);

            var (average, count) = await SummaryAsync(farmerId, ct);
            return new(RatingOutcome.Success, "OK", new FarmRatingsDto
            {
                Average = average,
                Count = count,
                ShownToBuyers = count >= RatingRules.MinRatingsToShow,
                MinRatingsToShow = RatingRules.MinRatingsToShow,
                Items = items
            });
        }

        public async Task<RatingResult<FarmRatingItemDto>> ReportAsync(int actorUserId, int farmerId, int ratingId, string reason, CancellationToken ct = default)
        {
            var rating = await db.FarmRatings.Include(r => r.Order).FirstOrDefaultAsync(r => r.Id == ratingId && r.FarmerId == farmerId, ct);
            if (rating is null) return new(RatingOutcome.NotFound, "Rating not found.");
            if (rating.Comment is null) return new(RatingOutcome.BadRequest, "Only comments can be reported. Stars always count.");
            if (rating.ReportStatus is not null)
                return new(RatingOutcome.Conflict, rating.ReportStatus == "Open" ? "This comment is already waiting for an admin." : "An admin already reviewed this comment.");

            var clean = reason.Trim();
            if (clean.Length < 5) return new(RatingOutcome.BadRequest, "Explain why the comment is unfair.");

            rating.ReportStatus = "Open";
            rating.ReportReason = clean;
            rating.ReportedAt = DateTime.UtcNow;
            audit.Add(actorUserId, "FarmRating", rating.Id.ToString(), "ReportedRatingComment",
                $"Reported the comment on order {rating.Order.OrderNumber}: {clean}", onBehalfOfFarmerId: actorUserId == farmerId ? null : farmerId);
            await notifications.NotifyAdminsAsync("RatingReported", "A farm reported a rating comment",
                $"Order {rating.Order.OrderNumber}: {Shorten(clean)}", "/admin/moderation", ct);
            await db.SaveChangesAsync(ct);

            var all = await GetForFarmAsync(farmerId, ct);
            return new(RatingOutcome.Success, "OK", all.Data!.Items.First(i => i.Id == ratingId));
        }

        public async Task<RatingResult<AdminRatingReportListResponse>> GetReportsAsync(string? status, CancellationToken ct = default)
        {
            var query = db.FarmRatings.AsNoTracking().Where(r => r.ReportStatus != null);
            if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All", StringComparison.OrdinalIgnoreCase))
                query = query.Where(r => r.ReportStatus == status);

            var items = await query.OrderBy(r => r.ReportStatus == "Open" ? 0 : 1).ThenByDescending(r => r.ReportedAt)
                .Take(200).Select(AdminProjection(db)).ToListAsync(ct);

            return new(RatingOutcome.Success, "OK", new AdminRatingReportListResponse
            {
                Items = items,
                OpenCount = await db.FarmRatings.CountAsync(r => r.ReportStatus == "Open", ct)
            });
        }

        public async Task<RatingResult<AdminRatingReportDto>> ReviewReportAsync(int adminId, int ratingId, bool hide, string? note, CancellationToken ct = default)
        {
            var rating = await db.FarmRatings.Include(r => r.Order).FirstOrDefaultAsync(r => r.Id == ratingId, ct);
            if (rating is null) return new(RatingOutcome.NotFound, "Rating not found.");
            if (rating.ReportStatus != "Open") return new(RatingOutcome.Conflict, "This report was already handled.");

            var cleanNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
            if (!hide && cleanNote is null) return new(RatingOutcome.BadRequest, "Tell the farm why the comment stays.");

            rating.ReportStatus = hide ? "Hidden" : "Kept";
            rating.CommentHidden = hide;
            rating.ReviewedByUserId = adminId;
            rating.ReviewedAt = DateTime.UtcNow;
            rating.ReviewNote = cleanNote;

            audit.Add(adminId, "FarmRating", rating.Id.ToString(), hide ? "HidRatingComment" : "KeptRatingComment",
                $"{(hide ? "Hid" : "Kept")} the rating comment on order {rating.Order.OrderNumber}{(cleanNote is null ? "." : ": " + cleanNote)}");
            notifications.Notify(rating.FarmerId, "RatingReportReviewed",
                hide ? "The comment you reported is now hidden" : "The comment you reported stays",
                cleanNote ?? "The stars still count towards your rating.", "/farmer/dashboard");
            await db.SaveChangesAsync(ct);

            var dto = await db.FarmRatings.AsNoTracking().Where(r => r.Id == ratingId).Select(AdminProjection(db)).SingleAsync(ct);
            return new(RatingOutcome.Success, "OK", dto);
        }

        /// <summary>Average (one decimal) and count of a farm's ratings.</summary>
        private async Task<(decimal? Average, int Count)> SummaryAsync(int farmerId, CancellationToken ct)
        {
            var stats = await db.FarmRatings.Where(r => r.FarmerId == farmerId)
                .GroupBy(r => r.FarmerId)
                .Select(g => new { Count = g.Count(), Average = g.Average(r => (double)r.Stars) })
                .FirstOrDefaultAsync(ct);
            return stats is null ? (null, 0) : (Math.Round((decimal)stats.Average, 1), stats.Count);
        }

        // The farms in an order, and whether each can be rated now
        private async Task<List<RateableFarmDto>> RateableFarmsAsync(int orderId, int? onlyFarmerId, CancellationToken ct)
        {
            var lines = await db.OrderItems.AsNoTracking()
                .Where(i => i.OrderId == orderId && (onlyFarmerId == null || i.Listing.FarmerId == onlyFarmerId))
                .Select(i => new { i.Listing.FarmerId, i.Listing.Farmer.FarmName, i.Status, i.QtyAccepted, i.DeliveredAt })
                .ToListAsync(ct);

            var farmerIds = lines.Select(l => l.FarmerId).Distinct().ToList();
            var ratings = await db.FarmRatings.AsNoTracking()
                .Where(r => r.OrderId == orderId && farmerIds.Contains(r.FarmerId))
                .ToListAsync(ct);

            var now = DateTime.UtcNow;
            return lines.GroupBy(l => new { l.FarmerId, l.FarmName }).Select(g =>
            {
                var checkedLines = g.Where(l => RatingRules.DeliveredStatuses.Contains(l.Status) && l.QtyAccepted != null).ToList();
                var rating = ratings.FirstOrDefault(r => r.FarmerId == g.Key.FarmerId);
                var deliveredAt = checkedLines.Max(l => l.DeliveredAt);
                DateTime? rateBy = checkedLines.Count == 0 ? null : (deliveredAt ?? now).AddDays(RatingRules.RateWindowDays);

                string? reason = null;
                if (checkedLines.Count == 0)
                    reason = "You can rate the farm once you have checked the delivery.";
                else if (rating is not null && now > rating.CreatedAt.AddDays(RatingRules.EditWindowDays))
                    reason = $"Ratings can be changed for {RatingRules.EditWindowDays} days.";
                else if (rating is null && now > rateBy)
                    reason = $"Farms can be rated for {RatingRules.RateWindowDays} days after delivery.";

                return new RateableFarmDto
                {
                    FarmerId = g.Key.FarmerId,
                    FarmName = g.Key.FarmName,
                    CanRate = reason is null,
                    NotPossibleReason = reason,
                    RateBy = rating is null ? rateBy : rating.CreatedAt.AddDays(RatingRules.EditWindowDays),
                    Rating = rating is null ? null : new RatingDto
                    {
                        Id = rating.Id, Stars = rating.Stars, Comment = rating.Comment, CommentHidden = rating.CommentHidden,
                        CreatedAt = rating.CreatedAt, UpdatedAt = rating.UpdatedAt
                    }
                };
            }).OrderBy(f => f.FarmName).ToList();
        }

        private static System.Linq.Expressions.Expression<Func<FarmRating, AdminRatingReportDto>> AdminProjection(AppDbContext db) =>
            r => new AdminRatingReportDto
            {
                Id = r.Id, Stars = r.Stars, Comment = r.Comment, CommentHidden = r.CommentHidden,
                CreatedAt = r.CreatedAt, UpdatedAt = r.UpdatedAt,
                OrderNumber = r.Order.OrderNumber, Buyer = r.BuyerBusiness.Name, FarmName = r.Farmer.FarmName,
                ReportStatus = r.ReportStatus, ReportReason = r.ReportReason, ReportedAt = r.ReportedAt,
                ReviewNote = r.ReviewNote, ReviewedAt = r.ReviewedAt,
                ReviewedBy = db.Users.Where(u => u.Id == r.ReviewedByUserId).Select(u => u.FullName).FirstOrDefault()
            };

        private static string Shorten(string text) => text.Length <= 80 ? text : text[..77] + "…";
    }
}
