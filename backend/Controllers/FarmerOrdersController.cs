using backend.Data;
using backend.Data.Entities;
using backend.Models.Farmer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;

namespace backend.Controllers;

[ApiController]
[Authorize(Roles = "Farmer,Agent")]
[Route("api/farmer/orders")]
public class FarmerOrdersController(AppDbContext db) : ControllerBase
{
    private static readonly string[] OrderStatuses = ["Reserved", "Placed", "Confirmed", "Dispatched", "Delivered", "Cancelled"];

    [HttpGet]
    public async Task<IActionResult> GetOrders([FromQuery] string? status, [FromQuery] int? farmerId, CancellationToken ct)
    {
        var target = await ResolveFarmerId(farmerId, ct);
        if (target is null) return Unauthorized();
        if (target.Value == 0) return Forbid();

        if (!string.IsNullOrWhiteSpace(status) && !string.Equals(status, "ToConfirm", StringComparison.OrdinalIgnoreCase) &&
            !OrderStatuses.Contains(status, StringComparer.OrdinalIgnoreCase))
            return BadRequest(new { message = "status must be ToConfirm, Reserved, Placed, Confirmed, Dispatched, Delivered, or Cancelled." });

        var query = from item in db.OrderItems.AsNoTracking()
                    join listing in db.Listings.AsNoTracking() on item.ListingId equals listing.Id
                    join order in db.Orders.AsNoTracking() on item.OrderId equals order.Id
                    join business in db.BuyerBusinesses.AsNoTracking() on order.BuyerBusinessId equals business.Id
                    join crop in db.Crops.AsNoTracking() on listing.CropId equals crop.Id
                    where listing.FarmerId == target.Value
                    select new { item, listing, order, business, crop };

        if (string.Equals(status, "ToConfirm", StringComparison.OrdinalIgnoreCase))
            query = query.Where(x => x.item.Status == "Placed" || x.item.Status == "Reserved");
        else if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(x => x.item.Status == status);

        var rows = await query.OrderByDescending(x => x.order.CreatedAt).Select(x => new
        {
            itemId = x.item.Id,
            orderNumber = x.order.OrderNumber,
            buyer = new { business = x.business.Name, city = x.business.City },
            item = new { listingId = x.listing.Id, listingCode = x.listing.ListingCode, cropId = x.listing.CropId, cropName = x.crop.Name, grade = x.listing.Grade, unit = x.listing.Unit },
            requestedQty = x.item.QtyRequested,
            confirmedQty = x.item.QtyConfirmed,
            dispatchedQty = x.item.QtyDispatched,
            valueRwf = (x.item.QtyConfirmed ?? x.item.QtyRequested) * x.item.UnitPrice,
            unitPriceRwf = x.item.UnitPrice,
            deliverBy = x.order.DeliveryDate,
            status = x.item.Status,
            orderStatus = x.order.Status,
            vehicleInfo = x.item.VehicleInfo,
            createdAt = x.order.CreatedAt,
            reservedAt = x.item.ReservedAt
        }).ToListAsync(ct);

        var all = await (from item in db.OrderItems.AsNoTracking()
                         join listing in db.Listings.AsNoTracking() on item.ListingId equals listing.Id
                         join order in db.Orders.AsNoTracking() on item.OrderId equals order.Id
                         where listing.FarmerId == target.Value
                         select new { item, order }).ToListAsync(ct);
        var monthStart = new DateTime(DateTime.UtcNow.Year, DateTime.UtcNow.Month, 1, 0, 0, 0, DateTimeKind.Utc);

        // Paid this month = this farmer's share of orders whose invoice was paid this month
        var orderIds = all.Select(x => x.order.Id).Distinct().ToList();
        var paidOrderIds = await db.Invoices.AsNoTracking()
            .Where(i => orderIds.Contains(i.OrderId) && i.Status == "Paid" && i.PaidAt >= monthStart)
            .Select(i => i.OrderId)
            .Distinct()
            .ToListAsync(ct);
        var paidItems = all.Where(x => paidOrderIds.Contains(x.order.Id) && x.item.Status != "Cancelled").ToList();

        return Ok(new
        {
            orders = rows,
            counts = new
            {
                total = all.Count,
                toConfirm = all.Count(x => x.item.Status == "Placed" || x.item.Status == "Reserved"),
                confirmed = all.Count(x => x.item.Status == "Confirmed"),
                dispatched = all.Count(x => x.item.Status == "Dispatched"),
                delivered = all.Count(x => x.item.Status == "Delivered"),
                cancelled = all.Count(x => x.item.Status == "Cancelled")
            },
            totals = new
            {
                toConfirmValueRwf = all.Where(x => x.item.Status == "Placed" || x.item.Status == "Reserved").Sum(x => x.item.QtyRequested * x.item.UnitPrice),
                paidThisMonthRwf = paidItems.Sum(x => (x.item.QtyAccepted ?? x.item.QtyDispatched ?? x.item.QtyConfirmed ?? x.item.QtyRequested) * x.item.UnitPrice),
                paidInvoicesThisMonth = paidOrderIds.Count
            }
        });
    }

    [HttpPost("{itemId:int}/confirm")]
    public async Task<IActionResult> Confirm(int itemId, [FromQuery] int? farmerId, [FromBody] ConfirmFarmerOrderRequest request, CancellationToken ct)
    {
        var actor = await ResolveFarmerId(farmerId, ct);
        if (actor is null) return Unauthorized();
        if (actor.Value == 0) return Forbid();
        if (!ModelState.IsValid || request.DeliveryDate is null || request.DeliveryDate.Value.Date < DateTime.UtcNow.Date)
            return BadRequest(new { message = "A valid quantity and today-or-later delivery date are required." });

        var item = await db.OrderItems.FirstOrDefaultAsync(i => i.Id == itemId, ct);
        if (item is null) return NotFound();
        var listing = await db.Listings.FirstOrDefaultAsync(l => l.Id == item.ListingId && l.FarmerId == actor.Value, ct);
        if (listing is null) return Forbid();
        var order = await db.Orders.FirstAsync(o => o.Id == item.OrderId, ct);
        if (item.Status != "Placed" && item.Status != "Reserved") return Conflict(new { message = "Only placed or reserved orders can be confirmed." });
        if (request.QuantityToSupply > item.QtyRequested) return BadRequest(new { message = "Quantity to supply cannot exceed requested quantity." });

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var returned = item.QtyRequested - request.QuantityToSupply;
        listing.AvailableQty += returned;
        if (item.Status == "Reserved") listing.ReservedQty = Math.Max(0, listing.ReservedQty - returned);
        item.QtyConfirmed = request.QuantityToSupply;
        item.Status = "Confirmed";
        item.ConfirmedAt = DateTime.UtcNow;
        order.DeliveryDate = DateOnly.FromDateTime(request.DeliveryDate.Value);
        order.TotalAmount = await RecalculateOrderTotal(order.Id, ct);
        order.Status = "Confirmed";
        AddAudit(GetUserId()!.Value, actor.Value, itemId, "FarmerOrderConfirmed", $"Confirmed {request.QuantityToSupply} of {item.QtyRequested}; returned {returned} to listing.");
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { itemId, status = item.Status, qtyConfirmed = item.QtyConfirmed, deliveryDate = order.DeliveryDate, orderTotalRwf = order.TotalAmount });
    }

    [HttpPost("{itemId:int}/dispatch")]
    public async Task<IActionResult> Dispatch(int itemId, [FromQuery] int? farmerId, [FromBody] DispatchFarmerOrderRequest? request, CancellationToken ct)
    {
        var actor = await ResolveFarmerId(farmerId, ct);
        if (actor is null) return Unauthorized();
        if (actor.Value == 0) return Forbid();
        var item = await db.OrderItems.FirstOrDefaultAsync(i => i.Id == itemId, ct);
        if (item is null) return NotFound();
        var listing = await db.Listings.AsNoTracking().FirstOrDefaultAsync(l => l.Id == item.ListingId, ct);
        if (listing is null) return NotFound();
        if (listing.FarmerId != actor.Value) return Forbid();
        if (item.Status != "Confirmed") return Conflict(new { message = "Only confirmed orders can be dispatched." });

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var order = await db.Orders.FirstAsync(o => o.Id == item.OrderId, ct);
        item.Status = "Dispatched";
        item.QtyDispatched = item.QtyConfirmed;
        item.VehicleInfo = request?.VehicleInfo?.Trim();
        item.DispatchedAt = DateTime.UtcNow;
        order.Status = "Dispatched";
        order.UpdatedAt = DateTime.UtcNow;
        AddAudit(GetUserId()!.Value, actor.Value, itemId, "FarmerOrderDispatched", "Order item dispatched.");
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { itemId, status = item.Status, qtyDispatched = item.QtyDispatched, dispatchedAt = item.DispatchedAt, vehicleInfo = item.VehicleInfo });
    }

    [HttpPost("{itemId:int}/cancel")]
    public async Task<IActionResult> Cancel(int itemId, [FromQuery] int? farmerId, [FromBody] CancelFarmerOrderRequest request, CancellationToken ct)
    {
        var actor = await ResolveFarmerId(farmerId, ct);
        if (actor is null) return Unauthorized();
        if (actor.Value == 0) return Forbid();
        if (!ModelState.IsValid || string.IsNullOrWhiteSpace(request.Reason)) return BadRequest(new { message = "A cancellation reason is required." });
        var item = await db.OrderItems.FirstOrDefaultAsync(i => i.Id == itemId, ct);
        if (item is null) return NotFound();
        var listing = await db.Listings.FirstOrDefaultAsync(l => l.Id == item.ListingId && l.FarmerId == actor.Value, ct);
        if (listing is null) return Forbid();
        if (item.Status == "Dispatched" || item.Status == "Delivered" || item.Status == "Cancelled") return Conflict(new { message = "This order cannot be cancelled after dispatch." });

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var order = await db.Orders.FirstAsync(o => o.Id == item.OrderId, ct);
        var quantityToReturn = item.QtyConfirmed ?? item.QtyRequested;
        listing.AvailableQty += quantityToReturn;
        if (item.Status == "Reserved") listing.ReservedQty = Math.Max(0, listing.ReservedQty - quantityToReturn);
        item.Status = "Cancelled";
        item.CancelType = "Farmer";
        item.RejectReason = request.Reason.Trim();
        order.Status = "Cancelled";
        order.CancelReason = request.Reason.Trim();
        order.CancelledByUserId = GetUserId();
        order.TotalAmount = await RecalculateOrderTotal(order.Id, ct);
        AddAudit(GetUserId()!.Value, actor.Value, itemId, "FarmerOrderCancelled", request.Reason.Trim());
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { itemId, status = item.Status, returnedQty = quantityToReturn });
    }

    private async Task<int?> ResolveFarmerId(int? requestedFarmerId, CancellationToken ct)
    {
        var userId = GetUserId();
        if (userId is null) return null;
        if (User.IsInRole("Farmer")) return requestedFarmerId is null || requestedFarmerId == userId ? userId : 0;
        if (!User.IsInRole("Agent") || requestedFarmerId is null) return 0;
        return await db.AgentFarmerAssignments.AnyAsync(a => a.AgentId == userId && a.FarmerId == requestedFarmerId, ct) ? requestedFarmerId : 0;
    }

    private async Task<decimal> RecalculateOrderTotal(int orderId, CancellationToken ct) =>
        await db.OrderItems.Where(i => i.OrderId == orderId && i.Status != "Cancelled")
            .SumAsync(i => (i.QtyConfirmed ?? i.QtyRequested) * i.UnitPrice, ct);

    private void AddAudit(int actorUserId, int farmerId, int itemId, string action, string summary) => db.AuditLogs.Add(new AuditLog
    {
        ActorUserId = actorUserId, OnBehalfOfFarmerId = farmerId, Entity = "OrderItem", EntityId = itemId.ToString(), Action = action, Summary = summary, Result = "Success"
    });

    private int? GetUserId() => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
