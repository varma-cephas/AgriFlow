using backend.Data;
using backend.Models.Admin;
using backend.Models.Invoices;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;

namespace backend.Controllers;

/// <summary>
/// CSV downloads. Every file is built with <see cref="CsvWriter"/> (quoting + formula guard)
/// and named like seed-stock_2026-12-05.csv. Exports only read data, so they write no audit rows.
/// </summary>
[ApiController]
[Route("api/export")]
public class ExportController(
    AppDbContext db,
    IFarmerAccessService farmerAccess,
    IInvoicesService invoicesService,
    IAdminOrdersService adminOrdersService,
    IAdminAuditLogService adminAuditLogService) : ControllerBase
{
    private static readonly string[] FarmerOrderStatuses = ["Reserved", "Placed", "Confirmed", "Dispatched", "Delivered", "Cancelled"];

    // GET /api/export/seed-stock?farmerId=  (farmerId required for agents)
    [HttpGet("seed-stock")]
    [Authorize(Roles = "Farmer,Agent")]
    public async Task<IActionResult> SeedStock([FromQuery] int? farmerId, CancellationToken ct)
    {
        var (ownerId, accessError) = await this.ResolveFarmerAsync(farmerAccess, farmerId, ct);
        if (accessError is not null) return accessError;

        var rows = await db.SeedStocks.AsNoTracking()
            .Where(s => s.FarmerId == ownerId)
            .OrderBy(s => s.Crop.Name).ThenBy(s => s.Variety)
            .Select(s => new { Crop = s.Crop.Name, s.Variety, s.Supplier, s.Quantity, s.Unit, s.CreatedAt, s.UpdatedAt })
            .ToListAsync(ct);

        var csv = new CsvWriter("Crop", "Variety", "Supplier", "Quantity", "Unit", "Added (UTC)", "Last updated (UTC)");
        foreach (var r in rows)
            csv.Row(r.Crop, r.Variety, r.Supplier, r.Quantity, r.Unit, r.CreatedAt, r.UpdatedAt);

        return CsvFile(csv, "seed-stock");
    }

    // GET /api/export/plantings?farmerId=
    [HttpGet("plantings")]
    [Authorize(Roles = "Farmer,Agent")]
    public async Task<IActionResult> Plantings([FromQuery] int? farmerId, CancellationToken ct)
    {
        var (ownerId, accessError) = await this.ResolveFarmerAsync(farmerAccess, farmerId, ct);
        if (accessError is not null) return accessError;

        var rows = await db.PlantingBatches.AsNoTracking()
            .Where(b => b.FarmerId == ownerId)
            .OrderByDescending(b => b.PlantingDate).ThenByDescending(b => b.Id)
            .Select(b => new
            {
                b.BatchCode, Crop = b.SeedStock.Crop.Name, b.SeedStock.Variety, b.FieldName, b.AreaHa,
                b.QuantityPlanted, SeedUnit = b.SeedStock.Unit, b.PlantingDate, b.PredictedHarvestDate,
                b.Status, b.ActualYield, b.YieldUnit, b.HarvestDate
            })
            .ToListAsync(ct);

        var csv = new CsvWriter("Batch", "Crop", "Variety", "Field", "Area (ha)", "Seed planted", "Seed unit",
            "Planting date", "Expected harvest", "Status", "Actual yield", "Yield unit", "Harvest date");
        foreach (var r in rows)
            csv.Row(r.BatchCode, r.Crop, r.Variety, r.FieldName, r.AreaHa, r.QuantityPlanted, r.SeedUnit,
                r.PlantingDate, r.PredictedHarvestDate, r.Status, r.ActualYield, r.YieldUnit, r.HarvestDate);

        return CsvFile(csv, "plantings");
    }

    // GET /api/export/farmer-orders?status=ToConfirm|Reserved|...&farmerId=  (same filter as the orders page)
    [HttpGet("farmer-orders")]
    [Authorize(Roles = "Farmer,Agent")]
    public async Task<IActionResult> FarmerOrders([FromQuery] string? status, [FromQuery] int? farmerId, CancellationToken ct)
    {
        var (ownerId, accessError) = await this.ResolveFarmerAsync(farmerAccess, farmerId, ct);
        if (accessError is not null) return accessError;

        var toConfirm = string.Equals(status, "ToConfirm", StringComparison.OrdinalIgnoreCase);
        string? itemStatus = null;
        if (!string.IsNullOrWhiteSpace(status) && !toConfirm && !status.Equals("All", StringComparison.OrdinalIgnoreCase))
        {
            itemStatus = FarmerOrderStatuses.FirstOrDefault(s => s.Equals(status.Trim(), StringComparison.OrdinalIgnoreCase));
            if (itemStatus is null)
                return BadRequest(new { message = "status must be ToConfirm, Reserved, Placed, Confirmed, Dispatched, Delivered, or Cancelled." });
        }
        if (toConfirm) itemStatus = "Placed";

        var query = db.OrderItems.AsNoTracking().Where(i => i.Listing.FarmerId == ownerId);
        if (itemStatus is not null)
            query = query.Where(i => i.Status == itemStatus);

        var rows = await query
            .OrderByDescending(i => i.Order.CreatedAt).ThenByDescending(i => i.Id)
            .Select(i => new
            {
                i.Order.OrderNumber, Buyer = i.Order.BuyerBusiness.Name, i.Order.BuyerBusiness.City,
                i.Listing.ListingCode, Crop = i.Listing.Crop.Name, i.Listing.Grade,
                i.QtyRequested, i.QtyConfirmed, i.QtyDispatched, i.Listing.Unit,
                Value = (i.QtyConfirmed ?? i.QtyRequested) * i.UnitPrice,
                i.Order.DeliveryDate, i.Status, i.Order.CreatedAt
            })
            .ToListAsync(ct);

        var csv = new CsvWriter("Order", "Placed (UTC)", "Buyer", "City", "Listing", "Crop", "Grade", "Requested",
            "Confirmed", "Dispatched", "Unit", "Value (RWF)", "Deliver by", "Status");
        foreach (var r in rows)
            csv.Row(r.OrderNumber, r.CreatedAt, r.Buyer, r.City, r.ListingCode, r.Crop, r.Grade?.Trim(), r.QtyRequested,
                r.QtyConfirmed, r.QtyDispatched, r.Unit, r.Value, r.DeliveryDate, r.Status == "Placed" ? "To confirm" : r.Status);

        return CsvFile(csv, "farmer-orders");
    }

    // GET /api/export/invoices?status=Unpaid|Paid|All  – the buyer's own business only
    [HttpGet("invoices")]
    [Authorize(Roles = "Buyer")]
    public async Task<IActionResult> Invoices([FromQuery] InvoicesQuery query, CancellationToken ct)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            return Unauthorized(new { message = "You must be signed in." });

        var result = await invoicesService.GetBuyerInvoicesAsync(userId, query, ct);
        switch (result.Outcome)
        {
            case InvoicesOutcome.Success:
                break;
            case InvoicesOutcome.Forbidden:
                return this.Forbidden(result.Message);
            default:
                return BadRequest(new { message = result.Message });
        }

        var csv = new CsvWriter("Invoice", "Issued (UTC)", "Order", "Farm", "Crop", "Accepted", "Rejected", "Unit",
            "Amount (RWF)", "Due", "Status", "Paid (UTC)");
        foreach (var i in result.Data!.Invoices)
            csv.Row(i.InvoiceNumber, i.IssuedAt, i.OrderNumber, i.FarmName, i.CropName, i.QtyAccepted, i.QtyRejected, i.Unit,
                i.Amount, i.DueDate, i.Status, i.PaidAt);

        return CsvFile(csv, "invoices");
    }

    // GET /api/export/admin/orders?status=&buyer=&farm=&from=&to=&search=  (same filters as the admin orders page)
    [HttpGet("admin/orders")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> AdminOrders([FromQuery] AdminOrdersQuery query, CancellationToken ct)
    {
        var result = await adminOrdersService.ExportOrdersAsync(query, ct);
        if (result.Outcome != AdminOrdersOutcome.Success)
            return BadRequest(new { message = result.Message });

        var csv = new CsvWriter("Order", "Created (UTC)", "Buyer", "Farm", "Item", "Quantity", "Unit", "Total (RWF)", "Status");
        foreach (var o in result.Data!)
            csv.Row(o.OrderNumber, o.CreatedAt, o.BuyerBusiness, o.FarmName, o.Item, o.Quantity, o.Unit, o.TotalAmount, o.Status);

        return CsvFile(csv, "orders");
    }

    // GET /api/export/admin/audit-log?search=&entity=&role=&result=&severity=&from=&to=  (same filters as the audit log page)
    [HttpGet("admin/audit-log")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> AdminAuditLog([FromQuery] AdminAuditLogQuery query, CancellationToken ct)
    {
        var items = await adminAuditLogService.ExportAuditLogsAsync(query, ct);

        var csv = new CsvWriter("Time (UTC)", "Level", "Done by", "Role", "On behalf of", "Entity", "Record ID", "Action", "Details", "Result", "IP address");
        foreach (var a in items)
            csv.Row(a.At, a.Severity, a.ActorName, a.ActorRole, a.OnBehalfOfFarmName, a.Entity, a.EntityId, a.Action, a.Summary, a.Result, a.IpAddress);

        return CsvFile(csv, "audit-log");
    }

    private FileContentResult CsvFile(CsvWriter csv, string name) =>
        File(csv.ToBytes(), "text/csv", CsvWriter.FileName(name));
}
