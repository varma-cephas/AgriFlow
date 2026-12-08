using backend.Data;
using backend.Data.Entities;
using backend.Models.Farmer;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;

namespace backend.Controllers;

[ApiController]
[Authorize(Roles = "Farmer,Agent")]
[Route("api/farmer/orders")]
public class FarmerOrdersController(AppDbContext db, IFarmerAccessService farmerAccess, IAuditLogService audit, INotificationService notifications) : ControllerBase
{
    private static readonly string[] OrderStatuses = ["Reserved", "Placed", "Confirmed", "Dispatched", "Delivered", "Cancelled"];

    [HttpGet]
    public async Task<IActionResult> GetOrders([FromQuery] string? status, [FromQuery] int? farmerId, CancellationToken ct)
    {
        var (target, accessError) = await this.ResolveFarmerAsync(farmerAccess, farmerId, ct);
        if (accessError is not null) return accessError;

        if (!string.IsNullOrWhiteSpace(status) && !string.Equals(status, "ToConfirm", StringComparison.OrdinalIgnoreCase) &&
            !OrderStatuses.Contains(status, StringComparer.OrdinalIgnoreCase))
            return BadRequest(new { message = "status must be ToConfirm, Reserved, Placed, Confirmed, Dispatched, Delivered, or Cancelled." });

        var query = from item in db.OrderItems.AsNoTracking()
                    join listing in db.Listings.AsNoTracking() on item.ListingId equals listing.Id
                    join order in db.Orders.AsNoTracking() on item.OrderId equals order.Id
                    join business in db.BuyerBusinesses.AsNoTracking() on order.BuyerBusinessId equals business.Id
                    join crop in db.Crops.AsNoTracking() on listing.CropId equals crop.Id
                    where listing.FarmerId == target
                    select new { item, listing, order, business, crop };

        // "To confirm" = placed orders only; reservations are settled automatically at harvest (status=Reserved lists them)
        if (string.Equals(status, "ToConfirm", StringComparison.OrdinalIgnoreCase))
            query = query.Where(x => x.item.Status == "Placed");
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
                         where listing.FarmerId == target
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
                toConfirm = all.Count(x => x.item.Status == "Placed"),
                reserved = all.Count(x => x.item.Status == "Reserved"),
                confirmed = all.Count(x => x.item.Status == "Confirmed"),
                dispatched = all.Count(x => x.item.Status == "Dispatched"),
                delivered = all.Count(x => x.item.Status == "Delivered"),
                cancelled = all.Count(x => x.item.Status == "Cancelled")
            },
            totals = new
            {
                toConfirmValueRwf = all.Where(x => x.item.Status == "Placed").Sum(x => x.item.QtyRequested * x.item.UnitPrice),
                paidThisMonthRwf = paidItems.Sum(x => (x.item.QtyAccepted ?? x.item.QtyDispatched ?? x.item.QtyConfirmed ?? x.item.QtyRequested) * x.item.UnitPrice),
                paidInvoicesThisMonth = paidOrderIds.Count
            }
        });
    }

    [HttpPost("{itemId:int}/confirm")]
    public async Task<IActionResult> Confirm(int itemId, [FromQuery] int? farmerId, [FromBody] ConfirmFarmerOrderRequest request, CancellationToken ct)
    {
        var (actor, accessError) = await this.ResolveFarmerAsync(farmerAccess, farmerId, ct);
        if (accessError is not null) return accessError;
        if (!ModelState.IsValid || request.DeliveryDate is null || request.DeliveryDate.Value.Date < DateTime.UtcNow.Date)
            return BadRequest(new { message = "A valid quantity and today-or-later delivery date are required." });

        var item = await db.OrderItems.FirstOrDefaultAsync(i => i.Id == itemId, ct);
        if (item is null) return NotFound(new { message = OrderItemNotFound });
        var listing = await db.Listings.Include(l => l.Crop).FirstOrDefaultAsync(l => l.Id == item.ListingId && l.FarmerId == actor, ct);
        if (listing is null) return this.Forbidden(NotThisFarmsOrder);
        var order = await db.Orders.FirstAsync(o => o.Id == item.OrderId, ct);
        if (item.Status == "Reserved") return Conflict(new { message = "Reservations are confirmed automatically at harvest." });
        if (item.Status != "Placed") return Conflict(new { message = "Only placed orders can be confirmed." });
        if (request.QuantityToSupply > item.QtyRequested) return BadRequest(new { message = "Quantity to supply cannot exceed requested quantity." });

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var returned = item.QtyRequested - request.QuantityToSupply;
        listing.AvailableQty += returned;
        item.QtyConfirmed = request.QuantityToSupply;
        item.Status = "Confirmed";
        item.ConfirmedAt = DateTime.UtcNow;
        order.DeliveryDate = DateOnly.FromDateTime(request.DeliveryDate.Value);
        order.TotalAmount = await RecalculateOrderTotal(order.Id, ct);
        order.Status = "Confirmed";
        audit.Add(GetUserId()!.Value, "OrderItem", itemId.ToString(), "FarmerOrderConfirmed", $"Confirmed {request.QuantityToSupply} of {item.QtyRequested}; returned {returned} to listing.", onBehalfOfFarmerId: actor);
        await notifications.NotifyBusinessAsync(order.BuyerBusinessId, "OrderConfirmed", $"Order {order.OrderNumber} confirmed",
            $"{listing.Crop.Name}: {request.QuantityToSupply:0.##} {listing.Unit} of {item.QtyRequested:0.##} confirmed, delivery {order.DeliveryDate:dd MMM}.",
            $"/buyer/orders/{order.Id}", ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { itemId, status = item.Status, qtyConfirmed = item.QtyConfirmed, deliveryDate = order.DeliveryDate, orderTotalRwf = order.TotalAmount });
    }

    [HttpPost("{itemId:int}/dispatch")]
    public async Task<IActionResult> Dispatch(int itemId, [FromQuery] int? farmerId, [FromBody] DispatchFarmerOrderRequest? request, CancellationToken ct)
    {
        var (actor, accessError) = await this.ResolveFarmerAsync(farmerAccess, farmerId, ct);
        if (accessError is not null) return accessError;
        var item = await db.OrderItems.FirstOrDefaultAsync(i => i.Id == itemId, ct);
        if (item is null) return NotFound(new { message = OrderItemNotFound });
        var listing = await db.Listings.AsNoTracking().Include(l => l.Crop).FirstOrDefaultAsync(l => l.Id == item.ListingId, ct);
        if (listing is null) return NotFound(new { message = "Listing not found." });
        if (listing.FarmerId != actor) return this.Forbidden(NotThisFarmsOrder);
        if (item.Status != "Confirmed") return Conflict(new { message = "Only confirmed orders can be dispatched." });

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var order = await db.Orders.FirstAsync(o => o.Id == item.OrderId, ct);
        item.Status = "Dispatched";
        item.QtyDispatched = item.QtyConfirmed;
        item.VehicleInfo = request?.VehicleInfo?.Trim();
        item.DispatchedAt = DateTime.UtcNow;
        order.Status = "Dispatched";
        order.UpdatedAt = DateTime.UtcNow;
        audit.Add(GetUserId()!.Value, "OrderItem", itemId.ToString(), "FarmerOrderDispatched", "Order item dispatched.", onBehalfOfFarmerId: actor);
        await notifications.NotifyBusinessAsync(order.BuyerBusinessId, "OrderDispatched", $"Order {order.OrderNumber} is on its way",
            $"{listing.Crop.Name}: {item.QtyDispatched:0.##} {listing.Unit} dispatched{(string.IsNullOrEmpty(item.VehicleInfo) ? "" : $" ({item.VehicleInfo})")}. Check the delivery when it arrives.",
            $"/buyer/orders/{order.Id}", ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { itemId, status = item.Status, qtyDispatched = item.QtyDispatched, dispatchedAt = item.DispatchedAt, vehicleInfo = item.VehicleInfo });
    }

    [HttpPost("{itemId:int}/cancel")]
    public async Task<IActionResult> Cancel(int itemId, [FromQuery] int? farmerId, [FromBody] CancelFarmerOrderRequest request, CancellationToken ct)
    {
        var (actor, accessError) = await this.ResolveFarmerAsync(farmerAccess, farmerId, ct);
        if (accessError is not null) return accessError;
        if (!ModelState.IsValid || string.IsNullOrWhiteSpace(request.Reason)) return BadRequest(new { message = "A cancellation reason is required." });
        var item = await db.OrderItems.FirstOrDefaultAsync(i => i.Id == itemId, ct);
        if (item is null) return NotFound(new { message = OrderItemNotFound });
        var listing = await db.Listings.Include(l => l.Crop).FirstOrDefaultAsync(l => l.Id == item.ListingId && l.FarmerId == actor, ct);
        if (listing is null) return this.Forbidden(NotThisFarmsOrder);
        if (item.Status == "Dispatched" || item.Status == "Delivered" || item.Status == "Cancelled") return Conflict(new { message = "This order cannot be cancelled after dispatch." });

        var reason = request.Reason.Trim();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var order = await db.Orders.FirstAsync(o => o.Id == item.OrderId, ct);
        var wasReserved = item.Status == "Reserved";
        var quantityToReturn = item.QtyConfirmed ?? item.QtyRequested;
        if (wasReserved)
        {
            // A reservation never took stock out of AvailableQty – only release the reserved amount
            listing.ReservedQty = Math.Max(0, listing.ReservedQty - item.QtyRequested);
        }
        else
        {
            // Placed / Confirmed: the quantity goes back on sale
            listing.AvailableQty += quantityToReturn;
            if (listing.Status == "SoldOut" && listing.AvailableQty > 0)
                listing.Status = "Available";
        }
        listing.UpdatedAt = DateTime.UtcNow;

        item.Status = "Cancelled";
        item.CancelType = "Farmer";
        order.CancelReason = reason;
        order.UpdatedAt = DateTime.UtcNow;

        var orderItems = await db.OrderItems.Where(i => i.OrderId == order.Id).ToListAsync(ct);
        if (orderItems.All(i => i.Status == "Cancelled"))
        {
            order.Status = "Cancelled";
            order.CancelledByUserId = GetUserId();
        }
        order.TotalAmount = OrderTotal(orderItems);

        audit.Add(GetUserId()!.Value, "OrderItem", itemId.ToString(), "FarmerOrderCancelled", reason, onBehalfOfFarmerId: actor);
        await notifications.NotifyBusinessAsync(order.BuyerBusinessId, "OrderCancelledByFarmer", $"Order {order.OrderNumber} cancelled by the farm",
            $"{listing.Crop.Name}. Reason: {reason}", $"/buyer/orders/{order.Id}", ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { itemId, status = item.Status, returnedQty = wasReserved ? 0 : quantityToReturn, orderStatus = order.Status });
    }

    private const string OrderItemNotFound = "Order item not found.";
    private const string NotThisFarmsOrder = "This order item doesn't belong to this farm.";

    // Uses the tracked (in-memory) items so changes made in this request are counted
    private async Task<decimal> RecalculateOrderTotal(int orderId, CancellationToken ct) =>
        OrderTotal(await db.OrderItems.Where(i => i.OrderId == orderId).ToListAsync(ct));

    private static decimal OrderTotal(IEnumerable<OrderItem> items) =>
        items.Where(i => i.Status != "Cancelled").Sum(i => (i.QtyConfirmed ?? i.QtyRequested) * i.UnitPrice);

    private int? GetUserId() => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
