using backend.Data;
using backend.Data.Entities;
using backend.Models.Buyer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;

namespace backend.Controllers;

[ApiController]
[Authorize(Roles = "Buyer")]
[Route("api/buyer/orders")]
public class BuyerOrdersController(AppDbContext db) : ControllerBase
{
    [HttpGet("{orderId:int}")]
    public async Task<IActionResult> GetOrderDetails(int orderId, CancellationToken ct)
    {
        var businessId = await GetBuyerBusinessId(ct);
        if (businessId is null) return Unauthorized();

        var order = await db.Orders.AsNoTracking()
            .Where(o => o.Id == orderId && o.BuyerBusinessId == businessId.Value)
            .Select(o => new
            {
                o.Id,
                o.OrderNumber,
                o.Status,
                o.DeliveryDate,
                o.DeliveryAddress,
                o.CreatedAt,
                o.UpdatedAt,
                o.TotalAmount
            })
            .FirstOrDefaultAsync(ct);

        if (order is null) return NotFound();

        var items = await (from item in db.OrderItems.AsNoTracking()
                           join listing in db.Listings.AsNoTracking() on item.ListingId equals listing.Id
                           join farmer in db.FarmerProfiles.AsNoTracking() on listing.FarmerId equals farmer.UserId
                           join crop in db.Crops.AsNoTracking() on listing.CropId equals crop.Id into cropGroup
                           from crop in cropGroup.DefaultIfEmpty()
                           where item.OrderId == orderId
                           select new
                           {
                               item.Id,
                               item.Status,
                               farm = farmer.FarmName,
                               itemName = crop == null ? null : crop.Name,
                               item.UnitPrice,
                               item.QtyRequested,
                               item.QtyConfirmed,
                               item.QtyDispatched,
                               item.QtyAccepted,
                               item.QtyRejected,
                               item.RejectReason,
                               item.VehicleInfo,
                               item.ConfirmedAt,
                               item.DispatchedAt,
                               item.DeliveredAt
                           }).ToListAsync(ct);

        var itemIds = items.Select(i => i.Id).ToArray();
        var auditEvents = await db.AuditLogs.AsNoTracking()
            .Where(a => a.Entity == "OrderItem")
            .OrderBy(a => a.At)
            .ToListAsync(ct);
        var invoice = await db.Invoices.AsNoTracking().FirstOrDefaultAsync(i => i.OrderId == orderId, ct);

        return Ok(new
        {
            orderId = order.Id,
            orderNumber = order.OrderNumber,
            status = order.Status,
            deliveryDate = order.DeliveryDate,
            deliveryAddress = order.DeliveryAddress,
            totalAmountRwf = order.TotalAmount,
            createdAt = order.CreatedAt,
            updatedAt = order.UpdatedAt,
            invoice = invoice is null ? null : new
            {
                invoice.InvoiceNumber,
                invoice.Amount,
                invoice.Status,
                invoice.IssuedAt,
                invoice.DueDate
            },
            items = items.Select(item => new
            {
                itemId = item.Id,
                item.Status,
                farm = item.farm,
                item = item.itemName,
                unitPriceRwf = item.UnitPrice,
                orderedQty = item.QtyRequested,
                confirmedQty = item.QtyConfirmed,
                dispatchedQty = item.QtyDispatched,
                acceptedQty = item.QtyAccepted,
                rejectedQty = item.QtyRejected,
                rejectionReason = item.RejectReason,
                vehicle = item.VehicleInfo,
                activityTimeline = BuildTimeline(item, order.CreatedAt, auditEvents.Where(a => a.EntityId == item.Id.ToString()))
            })
        });
    }

    [HttpPost("{orderId:int}/delivery-check")]
    public async Task<IActionResult> DeliveryCheck(int orderId, [FromBody] DeliveryCheckRequest request, CancellationToken ct)
    {
        var businessId = await GetBuyerBusinessId(ct);
        if (businessId is null) return Unauthorized();
        if (!ModelState.IsValid) return ValidationProblem(ModelState);
        if (request.AcceptedQty + request.RejectedQty <= 0)
            return BadRequest(new { message = "Accepted and rejected quantities must total more than zero." });
        if (request.RejectedQty > 0 && string.IsNullOrWhiteSpace(request.RejectionReason))
            return BadRequest(new { message = "A rejection reason is required when rejected quantity is greater than zero." });
        if (request.RejectedQty == 0 && !string.IsNullOrWhiteSpace(request.RejectionReason))
            return BadRequest(new { message = "A rejection reason can only be supplied for rejected goods." });

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var order = await db.Orders
            .FromSqlInterpolated($"SELECT * FROM orders WITH (UPDLOCK, HOLDLOCK) WHERE Id = {orderId}")
            .FirstOrDefaultAsync(ct);
        if (order is null || order.BuyerBusinessId != businessId.Value)
            return NotFound(new { message = "The order was not found." });

        var item = await db.OrderItems.FirstOrDefaultAsync(i => i.OrderId == orderId && i.Id == request.ItemId, ct);

        if (item is null) return NotFound(new { message = "The order item was not found." });
        if (item.Status != "Dispatched")
            return Conflict(new { message = "Delivery checks are only allowed for dispatched items." });
        if (item.QtyDispatched is null || request.AcceptedQty + request.RejectedQty != item.QtyDispatched.Value)
            return BadRequest(new { message = "Accepted quantity plus rejected quantity must equal dispatched quantity." });

        var now = DateTime.UtcNow;
        item.QtyAccepted = request.AcceptedQty;
        item.QtyRejected = request.RejectedQty;
        item.RejectReason = string.IsNullOrWhiteSpace(request.RejectionReason) ? null : request.RejectionReason.Trim();
        item.Status = "Delivered";
        item.DeliveredAt = now;

        var itemAmount = request.AcceptedQty * item.UnitPrice;
        var invoice = await db.Invoices.FirstOrDefaultAsync(i => i.OrderId == orderId, ct);
        if (invoice is null)
        {
            invoice = new Invoice
            {
                InvoiceNumber = await CreateInvoiceNumber(ct),
                OrderId = orderId,
                Amount = itemAmount,
                Status = "Unpaid",
                IssuedAt = now,
                DueDate = now.Date.AddDays(14)
            };
            db.Invoices.Add(invoice);
        }
        else
        {
            invoice.Amount += itemAmount;
        }

        var allItemsDelivered = await db.OrderItems
            .Where(i => i.OrderId == orderId && i.Id != item.Id)
            .AllAsync(i => i.Status == "Delivered" || i.Status == "Cancelled", ct);
        order.Status = allItemsDelivered ? "Invoiced" : "Dispatched";
        order.UpdatedAt = now;

        var summary = $"Accepted {request.AcceptedQty}, rejected {request.RejectedQty}." +
                      (string.IsNullOrWhiteSpace(request.Note) ? string.Empty : $" Note: {request.Note.Trim()}");
        db.AuditLogs.Add(new AuditLog
        {
            ActorUserId = GetUserId()!.Value,
            Entity = "OrderItem",
            EntityId = item.Id.ToString(),
            Action = "BuyerDeliveryChecked",
            Summary = summary.Length <= 500 ? summary : summary[..500],
            Result = "Success",
            At = now
        });

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return Ok(new
        {
            orderId,
            itemId = item.Id,
            status = item.Status,
            acceptedQty = item.QtyAccepted,
            rejectedQty = item.QtyRejected,
            invoiceNumber = invoice.InvoiceNumber,
            amountRwf = invoice.Amount,
            invoiceStatus = invoice.Status,
            dueDate = invoice.DueDate
        });
    }

    private async Task<int?> GetBuyerBusinessId(CancellationToken ct)
    {
        var userId = GetUserId();
        if (userId is null) return null;
        return await db.Users.Where(u => u.Id == userId.Value && u.Role == "Buyer" && u.IsActive)
            .Select(u => u.BuyerBusinessId)
            .FirstOrDefaultAsync(ct);
    }

    private async Task<string> CreateInvoiceNumber(CancellationToken ct)
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var number = $"INV-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 10000)}";
            if (!await db.Invoices.AnyAsync(i => i.InvoiceNumber == number, ct)) return number;
        }

        throw new InvalidOperationException("Unable to generate a unique invoice number.");
    }

    private static object[] BuildTimeline(dynamic item, DateTime placedAt, IEnumerable<AuditLog> auditEvents)
    {
        var timeline = new List<TimelineEntry>
        {
            new("Placed", placedAt),
            new("Confirmed", item.ConfirmedAt),
            new("Dispatched", item.DispatchedAt),
            new("Delivered", item.DeliveredAt)
        };

        var audit = auditEvents.Select(a => new TimelineEntry(a.Action, a.At));
        return timeline.Where(t => t.At.HasValue).Concat(audit)
            .OrderBy(t => t.At)
            .Select(t => (object)new { eventName = t.EventName, at = t.At })
            .ToArray();
    }

    private sealed record TimelineEntry(string EventName, DateTime? At);

    private int? GetUserId() => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
