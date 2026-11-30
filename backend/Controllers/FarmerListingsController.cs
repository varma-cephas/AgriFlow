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
public class FarmerListingsController(AppDbContext db) : ControllerBase
{
    [HttpGet("api/farmer/listings")]
    public async Task<IActionResult> List([FromQuery] string status = "All", [FromQuery] int? farmerId = null, CancellationToken ct = default)
    {
        var ownerId = await ResolveFarmerId(farmerId, ct);
        if (ownerId is null) return Unauthorized();
        if (!await CanManageFarmer(ownerId.Value, ct)) return Forbid();

        var validStatuses = new[] { "Upcoming", "Available", "SoldOut", "Hidden", "All" };
        if (!validStatuses.Contains(status, StringComparer.OrdinalIgnoreCase))
            return BadRequest(new { message = "status must be Upcoming, Available, SoldOut, Hidden, or All." });
        status = validStatuses.First(value => value.Equals(status, StringComparison.OrdinalIgnoreCase));

        var query = db.Listings.AsNoTracking()
            .Where(l => l.FarmerId == ownerId.Value)
            .Join(db.PlantingBatches.AsNoTracking(), l => l.BatchId, b => b.Id, (l, b) => new { l, b })
            .Join(db.Crops.AsNoTracking(), x => x.l.CropId, c => c.Id, (x, c) => new { x.l, x.b, c });

        if (!status.Equals("All", StringComparison.OrdinalIgnoreCase))
            query = query.Where(x => x.l.Status == status);

        var listings = await query.OrderByDescending(x => x.l.UpdatedAt).ToListAsync(ct);
        var listingIds = listings.Select(x => x.l.Id).ToList();
        var orderTotals = await db.OrderItems.AsNoTracking()
            .Where(i => listingIds.Contains(i.ListingId) && i.Status != "Cancelled")
            .GroupBy(i => new { i.ListingId, i.Status })
            .Select(g => new { g.Key.ListingId, g.Key.Status, Quantity = g.Sum(i => i.QtyRequested) })
            .ToListAsync(ct);

        var result = listings.Select(x =>
        {
            var totals = orderTotals.Where(t => t.ListingId == x.l.Id);
            return new
            {
                id = x.l.Id,
                listingCode = x.l.ListingCode,
                batch = new { id = x.b.Id, code = x.b.BatchCode, predictedHarvestDate = x.b.PredictedHarvestDate },
                crop = new { id = x.c.Id, name = x.c.Name },
                grade = x.l.Grade,
                status = x.l.Status,
                hiddenBy = x.l.HiddenBy,
                pricePerUnit = x.l.PricePerUnit,
                minimumOrder = x.l.MinOrderQty,
                unit = x.l.Unit,
                unitSizeKg = x.l.UnitSizeKg,
                estimatedQuantity = x.l.EstimatedQty,
                availableQuantity = x.l.AvailableQty,
                reservedQuantity = x.l.ReservedQty,
                orderedQuantity = totals.Where(t => t.Status != "Reserved").Sum(t => t.Quantity),
                rowVersion = x.l.RowVer is null ? null : Convert.ToBase64String(x.l.RowVer)
            };
        }).ToList();

        var allForCounts = await db.Listings.AsNoTracking()
            .Where(l => l.FarmerId == ownerId.Value)
            .GroupBy(l => l.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(ct);

        return Ok(new
        {
            listings = result,
            counts = new
            {
                upcoming = allForCounts.FirstOrDefault(x => x.Status == "Upcoming")?.Count ?? 0,
                available = allForCounts.FirstOrDefault(x => x.Status == "Available")?.Count ?? 0,
                soldOut = allForCounts.FirstOrDefault(x => x.Status == "SoldOut")?.Count ?? 0,
                hidden = allForCounts.FirstOrDefault(x => x.Status == "Hidden")?.Count ?? 0,
                all = allForCounts.Sum(x => x.Count)
            }
        });
    }

    [HttpPut("api/listings/{id:int}/terms")]
    public async Task<IActionResult> UpdateTerms(int id, [FromBody] UpdateListingTermsRequest request, [FromQuery] int? farmerId = null, CancellationToken ct = default)
    {
        var ownerId = await ResolveFarmerId(farmerId, ct);
        if (ownerId is null) return Unauthorized();
        if (!await CanManageFarmer(ownerId.Value, ct)) return Forbid();
        if (!ModelState.IsValid) return ValidationProblem(ModelState);

        var listing = await db.Listings.FirstOrDefaultAsync(l => l.Id == id && l.FarmerId == ownerId.Value, ct);
        if (listing is null) return NotFound();

        var oldPrice = listing.PricePerUnit;
        var oldMinimum = listing.MinOrderQty;
        var oldUnit = listing.Unit;
        var oldGrade = listing.Grade;
        listing.PricePerUnit = request.Price;
        listing.MinOrderQty = request.MinimumOrder;
        listing.Unit = request.Unit.Trim();
        listing.Grade = request.Grade.Trim().ToUpperInvariant();
        listing.UpdatedAt = DateTime.UtcNow;

        db.AuditLogs.Add(new AuditLog
        {
            ActorUserId = CurrentUserId()!.Value,
            OnBehalfOfFarmerId = ownerId.Value,
            Entity = "Listing",
            EntityId = id.ToString(),
            Action = "Updated listing terms",
            Summary = $"Price {oldPrice} -> {listing.PricePerUnit}; minimum {oldMinimum} -> {listing.MinOrderQty}; unit {oldUnit} -> {listing.Unit}; grade {oldGrade} -> {listing.Grade}.",
            Result = "Success"
        });

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(new { message = "The listing was changed by another request. Reload it and try again." });
        }

        return Ok(new { id = listing.Id, price = listing.PricePerUnit, minimumOrder = listing.MinOrderQty, unit = listing.Unit, grade = listing.Grade });
    }

    [HttpPost("api/listings/{id:int}/hide")]
    public Task<IActionResult> Hide(int id, [FromQuery] int? farmerId = null, CancellationToken ct = default) => ChangeVisibility(id, false, farmerId, ct);

    [HttpPost("api/listings/{id:int}/publish")]
    public Task<IActionResult> Publish(int id, [FromQuery] int? farmerId = null, CancellationToken ct = default) => ChangeVisibility(id, true, farmerId, ct);

    private async Task<IActionResult> ChangeVisibility(int id, bool publish, int? farmerId, CancellationToken ct)
    {
        var ownerId = await ResolveFarmerId(farmerId, ct);
        if (ownerId is null) return Unauthorized();
        if (!await CanManageFarmer(ownerId.Value, ct)) return Forbid();

        var listing = await db.Listings.FirstOrDefaultAsync(l => l.Id == id && l.FarmerId == ownerId.Value, ct);
        if (listing is null) return NotFound();
        if (publish && listing.HiddenBy == "Admin")
            return Conflict(new { message = "This listing was hidden by an administrator and cannot be published by the farmer." });
        if (!publish && listing.HiddenBy == "Admin")
            return Conflict(new { message = "This listing is already hidden by an administrator." });

        var previousStatus = listing.Status;
        listing.Status = publish
            ? (listing.AvailableQty > 0 ? "Available" : "Upcoming")
            : "Hidden";
        listing.OpenForReservation = publish;
        listing.HiddenBy = publish ? null : "Farmer";
        listing.HiddenReason = publish ? null : "Hidden by farmer";
        listing.UpdatedAt = DateTime.UtcNow;

        db.AuditLogs.Add(new AuditLog
        {
            ActorUserId = CurrentUserId()!.Value,
            OnBehalfOfFarmerId = ownerId.Value,
            Entity = "Listing",
            EntityId = id.ToString(),
            Action = publish ? "Published listing" : "Hid listing",
            Summary = $"Status {previousStatus} -> {listing.Status}.",
            Result = "Success"
        });

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(new { message = "The listing was changed by another request. Reload it and try again." });
        }

        return Ok(new { id = listing.Id, status = listing.Status, openForReservation = listing.OpenForReservation });
    }

    private async Task<int?> ResolveFarmerId(int? requestedFarmerId, CancellationToken ct)
    {
        var currentId = CurrentUserId();
        if (currentId is null) return null;
        if (User.IsInRole("Farmer")) return currentId;
        return requestedFarmerId;
    }

    private async Task<bool> CanManageFarmer(int farmerId, CancellationToken ct)
    {
        var currentId = CurrentUserId();
        if (currentId is null) return false;
        if (User.IsInRole("Farmer")) return currentId.Value == farmerId;
        return await db.AgentFarmerAssignments.AnyAsync(a => a.AgentId == currentId.Value && a.FarmerId == farmerId, ct);
    }

    private int? CurrentUserId() => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
