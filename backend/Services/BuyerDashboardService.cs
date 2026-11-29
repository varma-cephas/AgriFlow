using backend.Data;
using backend.Models.Buyer;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services;

public class BuyerDashboardService(AppDbContext db) : IBuyerDashboardService
{
    private static readonly string[] OpenStatuses = ["Placed", "Confirmed", "Dispatched"];

    public async Task<BuyerDashboardResponse?> GetAsync(int businessId, string userName, CancellationToken ct = default)
    {
        var business = await db.BuyerBusinesses.AsNoTracking()
            .Where(b => b.Id == businessId)
            .Select(b => new { b.Name, b.VerificationStatus })
            .FirstOrDefaultAsync(ct);

        if (business is null) return null;

        var now = DateTime.UtcNow;
        var today = DateOnly.FromDateTime(now);
        var weekEnd = today.AddDays(7);
        var horizon = today.AddDays(42);                       // 6 weeks
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var weekAgo = now.AddDays(-7);

        var orders = db.Orders.AsNoTracking().Where(o => o.BuyerBusinessId == businessId);
        var items = db.OrderItems.AsNoTracking().Where(i => i.Order.BuyerBusinessId == businessId);
        var invoices = from i in db.Invoices.AsNoTracking()
                       join o in db.Orders.AsNoTracking() on i.OrderId equals o.Id
                       where o.BuyerBusinessId == businessId
                       select i;

        // The queries run one after the other, because one DbContext cannot run two at once.

        // ---------- KPIs ----------
        var openOrders = await orders.CountAsync(o => OpenStatuses.Contains(o.Status), ct);

        var arriving = await orders.CountAsync(o =>
            OpenStatuses.Contains(o.Status)
            && o.DeliveryDate != null && o.DeliveryDate >= today && o.DeliveryDate <= weekEnd, ct);

        var reserved = await items.Where(i => i.Status == "Reserved")
            .GroupBy(_ => 1)
            .Select(g => new { Count = g.Count(), Value = g.Sum(i => i.QtyRequested * i.UnitPrice) })
            .FirstOrDefaultAsync(ct);

        var spend = await orders
            .Where(o => o.CreatedAt >= monthStart && o.Status != "Cancelled" && o.Status != "Reserved")
            .SumAsync(o => (decimal?)o.TotalAmount, ct) ?? 0m;

        var unpaid = await invoices.Where(i => i.Status == "Unpaid")
            .GroupBy(_ => 1)
            .Select(g => new { Count = g.Count(), Amount = g.Sum(i => i.Amount) })
            .FirstOrDefaultAsync(ct);

        var dueSoon = await invoices.Where(i => i.Status == "Unpaid" && i.DueDate <= weekEnd)
            .GroupBy(_ => 1)
            .Select(g => new { Count = g.Count(), Amount = g.Sum(i => i.Amount) })
            .FirstOrDefaultAsync(ct);

        // ---------- Incoming supply: 6 weeks, confirmed vs reserved (in kg) ----------
        var confirmedRows = await items
            .Where(i => (i.Status == "Confirmed" || i.Status == "Dispatched")
                        && i.Order.DeliveryDate != null
                        && i.Order.DeliveryDate >= today && i.Order.DeliveryDate < horizon)
            .Select(i => new { Date = i.Order.DeliveryDate, Qty = i.QtyConfirmed ?? i.QtyRequested, Kg = i.Listing.UnitSizeKg })
            .ToListAsync(ct);

        var reservedRows = await items
            .Where(i => i.Status == "Reserved"
                        && i.Listing.Batch.PredictedHarvestDate >= today
                        && i.Listing.Batch.PredictedHarvestDate < horizon)
            .Select(i => new { Date = i.Listing.Batch.PredictedHarvestDate, Qty = i.QtyRequested, Kg = i.Listing.UnitSizeKg })
            .ToListAsync(ct);

        var weeks = new List<BuyerIncomingWeek>();
        for (var w = 0; w < 6; w++)
        {
            var from = today.AddDays(w * 7);
            var to = from.AddDays(6);
            var confirmedKg = confirmedRows
                .Where(r => r.Date!.Value >= from && r.Date.Value <= to)
                .Sum(r => r.Qty * (r.Kg ?? 1m));
            var reservedKg = reservedRows
                .Where(r => r.Date >= from && r.Date <= to)
                .Sum(r => r.Qty * (r.Kg ?? 1m));
            weeks.Add(new BuyerIncomingWeek(w + 1, from, to, confirmedKg, reservedKg));
        }

        // ---------- Needs attention ----------
        var deliveriesToCheck = await orders.CountAsync(o =>
            o.Items.Any(i => i.Status == "Delivered" && i.QtyAccepted == null), ct);

        var partlyFilled = await items.CountAsync(i =>
            i.ReservedAt != null
            && i.QtyConfirmed != null && i.QtyConfirmed < i.QtyRequested
            && i.Status != "Cancelled" && i.Status != "Delivered", ct);

        var reservable = db.Listings.AsNoTracking().Where(l =>
            l.Status == "Upcoming"
            && l.OpenForReservation
            && l.Farmer.VerificationStatus == "Verified"
            && (l.EstimatedQty ?? 0) - l.ReservedQty > 0);

        var upcomingAvailable = await reservable.CountAsync(ct);
        var newUpcoming = await reservable.CountAsync(l => l.CreatedAt >= weekAgo, ct);

        // ---------- Recent orders (last 5) ----------
        var recentRows = await orders
            .OrderByDescending(o => o.CreatedAt).ThenByDescending(o => o.Id)
            .Take(5)
            .Select(o => new
            {
                o.Id,
                o.OrderNumber,
                o.Status,
                o.TotalAmount,
                o.DeliveryDate,
                o.CreatedAt,
                Crops = o.Items.Select(i => i.Listing.Crop.Name).ToList()
            })
            .ToListAsync(ct);

        var recent = recentRows
            .Select(o => new BuyerRecentOrder(o.Id, o.OrderNumber, o.Status, o.TotalAmount,
                o.DeliveryDate, o.CreatedAt, o.Crops.Distinct().ToList()))
            .ToList();

        return new BuyerDashboardResponse(
            business.Name,
            business.VerificationStatus,
            userName,
            new BuyerDashboardKpis(
                openOrders,
                arriving,
                reserved?.Count ?? 0,
                reserved?.Value ?? 0m,
                spend,
                unpaid?.Count ?? 0,
                unpaid?.Amount ?? 0m,
                dueSoon?.Amount ?? 0m),
            weeks,
            new BuyerNeedsAttention(deliveriesToCheck, dueSoon?.Count ?? 0, partlyFilled, newUpcoming),
            recent,
            upcomingAvailable);
    }
}