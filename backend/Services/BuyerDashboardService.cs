using System.Globalization;
using backend.Data;
using backend.Models.Buyer;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services;

public class BuyerDashboardService(AppDbContext db) : IBuyerDashboardService
{
    private static readonly string[] OpenStatuses = ["Placed", "Confirmed", "Dispatched"];
    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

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

        var reservedLines = await items.Where(i => i.Status == "Reserved")
            .Select(i => new { i.QtyRequested, i.UnitPrice, Kg = i.Listing.UnitSizeKg, i.Listing.FarmerId, i.Listing.CropId })
            .ToListAsync(ct);

        var reservedValue = reservedLines.Sum(r => r.QtyRequested * r.UnitPrice);
        var reservedKgTotal = reservedLines.Sum(r => r.QtyRequested * (r.Kg ?? 1m));
        var reservedFarms = reservedLines.Select(r => r.FarmerId).Distinct().Count();
        var reservedCrops = reservedLines.Select(r => r.CropId).Distinct().Count();

        var spend = await invoices
            .Where(i => i.IssuedAt >= monthStart)
            .SumAsync(i => (decimal?)i.Amount, ct) ?? 0m;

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

        // ---------- Needs attention: counts ----------
        var deliveriesToCheck = await orders.CountAsync(o =>
            o.Items.Any(i => i.Status == "Delivered" && i.QtyAccepted == null), ct);

        var partlyFilled = await items.CountAsync(i =>
            i.ReservedAt != null
            && i.QtyConfirmed != null && i.QtyConfirmed < i.QtyRequested
            && i.Status != "Cancelled" && i.Status != "Delivered", ct);

        var reservable = db.Listings.AsNoTracking().Where(l =>
            l.Status == "Upcoming"
            && l.OpenForReservation
            && l.Farmer.VerificationStatus == "Verified" && l.Farmer.User.IsActive
            && (l.EstimatedQty ?? 0) - l.ReservedQty > 0);

        var upcomingAvailable = await reservable.CountAsync(ct);
        var newUpcoming = await reservable.CountAsync(l => l.CreatedAt >= weekAgo, ct);

        // ---------- Needs attention: the items (up to 2 of each kind) ----------
        var attention = new List<BuyerAttentionItem>();

        var deliveryRows = await items
            .Where(i => i.Status == "Delivered" && i.QtyAccepted == null)
            .OrderByDescending(i => i.DeliveredAt)
            .Select(i => new
            {
                i.OrderId,
                i.Order.OrderNumber,
                Crop = i.Listing.Crop.Name,
                Qty = i.QtyConfirmed ?? i.QtyRequested,
                i.Listing.Unit
            })
            .Take(2).ToListAsync(ct);

        foreach (var d in deliveryRows)
            attention.Add(new BuyerAttentionItem("DeliveryCheck",
                $"{d.OrderNumber} was delivered",
                $"{d.Crop} · {Q(d.Qty)} {Plural(d.Unit, d.Qty)} · record accepted and rejected quantities",
                d.OrderId, null));

        var invoiceRows = await (from i in db.Invoices.AsNoTracking()
                                 join o in db.Orders.AsNoTracking() on i.OrderId equals o.Id
                                 where o.BuyerBusinessId == businessId && i.Status == "Unpaid" && i.DueDate <= weekEnd
                                 orderby i.DueDate
                                 select new
                                 {
                                     i.InvoiceNumber,
                                     i.Amount,
                                     i.DueDate,
                                     OrderId = o.Id,
                                     Farm = o.Items.Select(x => x.Listing.Farmer.FarmName).FirstOrDefault()
                                 })
                                .Take(2).ToListAsync(ct);

        foreach (var inv in invoiceRows)
        {
            var days = inv.DueDate.DayNumber - today.DayNumber;
            var when = days < 0 ? $"overdue by {-days} day{(-days == 1 ? "" : "s")}"
                     : days == 0 ? "due today"
                     : $"due in {days} day{(days == 1 ? "" : "s")}";
            attention.Add(new BuyerAttentionItem("InvoiceDue",
                $"Invoice {inv.InvoiceNumber} {when}",
                $"RWF {inv.Amount.ToString("N0", Inv)} · {inv.Farm ?? "Farm"}",
                inv.OrderId, null));
        }

        var partlyRows = await items
            .Where(i => i.ReservedAt != null
                        && i.QtyConfirmed != null && i.QtyConfirmed < i.QtyRequested
                        && i.Status != "Cancelled" && i.Status != "Delivered")
            .OrderByDescending(i => i.Id)
            .Select(i => new { i.OrderId, Crop = i.Listing.Crop.Name, i.QtyConfirmed, i.QtyRequested, i.Listing.Unit })
            .Take(2).ToListAsync(ct);

        foreach (var p in partlyRows)
            attention.Add(new BuyerAttentionItem("PartlyFilled",
                "Reservation partly filled",
                $"{p.Crop} · you'll receive {Q(p.QtyConfirmed ?? 0m)} of {Q(p.QtyRequested)} {Plural(p.Unit, p.QtyRequested)}",
                p.OrderId, null));

        var newRows = await reservable
            .Where(l => l.CreatedAt >= weekAgo)
            .OrderByDescending(l => l.CreatedAt)
            .Select(l => new
            {
                l.Id,
                l.Grade,
                Crop = l.Crop.Name,
                Farm = l.Farmer.FarmName,
                Harvest = l.Batch.PredictedHarvestDate
            })
            .Take(2).ToListAsync(ct);

        foreach (var n in newRows)
            attention.Add(new BuyerAttentionItem("NewSupply",
                $"New Grade {n.Grade} supply nearby",
                $"{n.Crop} · {n.Farm} · from {n.Harvest.ToString("d MMM", Inv)}",
                null, n.Id));

        // ---------- Recent orders (last 5) ----------
        var recentOrders = await orders
            .OrderByDescending(o => o.CreatedAt).ThenByDescending(o => o.Id)
            .Take(5)
            .Select(o => new { o.Id, o.OrderNumber, o.Status, o.TotalAmount, o.DeliveryDate, o.CreatedAt })
            .ToListAsync(ct);

        var ids = recentOrders.Select(o => o.Id).ToList();

        var lineRows = await db.OrderItems.AsNoTracking()
            .Where(i => ids.Contains(i.OrderId))
            .OrderBy(i => i.Id)
            .Select(i => new
            {
                i.OrderId,
                Crop = i.Listing.Crop.Name,
                i.Listing.Grade,
                i.Listing.ListingCode,
                Farm = i.Listing.Farmer.FarmName,
                i.Listing.Unit,
                i.QtyRequested,
                i.QtyConfirmed
            })
            .ToListAsync(ct);

        var dueDates = await db.Invoices.AsNoTracking()
            .Where(i => ids.Contains(i.OrderId))
            .Select(i => new { i.OrderId, i.DueDate })
            .ToListAsync(ct);

        var recent = new List<BuyerRecentOrder>();
        foreach (var o in recentOrders)
        {
            var lines = lineRows.Where(l => l.OrderId == o.Id).ToList();
            var first = lines.FirstOrDefault();
            DateOnly? due = dueDates.Where(d => d.OrderId == o.Id).Select(d => (DateOnly?)d.DueDate).FirstOrDefault();

            string quantityText = "-";
            if (first is not null)
            {
                quantityText = first.QtyConfirmed is not null && first.QtyConfirmed < first.QtyRequested
                    ? $"{Q(first.QtyConfirmed.Value)} of {Q(first.QtyRequested)} {Plural(first.Unit, first.QtyRequested)}"
                    : $"{Q(first.QtyRequested)} {Plural(first.Unit, first.QtyRequested)}";
            }

            var partlyConfirmed = first?.QtyConfirmed is not null && first.QtyConfirmed < first.QtyRequested;

            recent.Add(new BuyerRecentOrder(
                o.Id, o.OrderNumber, o.Status,
                StatusNote(o.Status, o.DeliveryDate, today, partlyConfirmed, due),
                o.TotalAmount, o.DeliveryDate, o.CreatedAt,
                first is null ? "-" : $"{first.Crop} · {first.Grade}",
                first?.ListingCode ?? "-",
                first?.Farm ?? "-",
                quantityText,
                lines.Count));
        }

        return new BuyerDashboardResponse(
            business.Name,
            business.VerificationStatus,
            userName,
            new BuyerDashboardKpis(
                openOrders,
                arriving,
                reservedLines.Count,
                reservedValue,
                reservedKgTotal,
                reservedFarms,
                reservedCrops,
                spend,
                unpaid?.Count ?? 0,
                unpaid?.Amount ?? 0m,
                dueSoon?.Amount ?? 0m),
            weeks,
            new BuyerNeedsAttention(deliveriesToCheck, dueSoon?.Count ?? 0, partlyFilled, newUpcoming, attention),
            recent,
            upcomingAvailable);
    }

    private static string Q(decimal value) => value.ToString("0.##", Inv);

    private static string Plural(string unit, decimal qty) =>
        unit.Equals("kg", StringComparison.OrdinalIgnoreCase) || qty == 1 ? unit : unit + "s";

    private static string StatusNote(string status, DateOnly? delivery, DateOnly today, bool partlyConfirmed, DateOnly? due) =>
        status switch
        {
            "Reserved" => "Waiting for harvest",
            "Placed" => "Waiting for farm",
            "Confirmed" => partlyConfirmed ? "Partly confirmed" : "Confirmed by farm",
            "Dispatched" => delivery == today ? "Arrives today"
                          : delivery is not null ? $"Arrives {delivery.Value.ToString("d MMM", Inv)}"
                          : "On the way",
            "Delivered" => "Check the delivery",
            "Invoiced" => due is not null ? $"Due {due.Value.ToString("d MMM", Inv)}" : "Invoice issued",
            "Paid" => "Paid",
            "Cancelled" => "Cancelled",
            _ => ""
        };
}