using backend.Data;
using backend.Data.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;

namespace backend.Controllers;

[ApiController]
[Authorize(Roles = "Farmer,Agent")]
[Route("api/farmer")]
public class FarmerDashboardController(AppDbContext db) : ControllerBase
{
    [HttpGet("dashboard")]
    public async Task<IActionResult> Dashboard([FromQuery] int? farmerId, CancellationToken ct)
    {
        var ownerId = await ResolveFarmerId(farmerId, ct);
        if (ownerId is null) return Unauthorized();
        if (ownerId == 0) return Forbid();

        var profile = await db.FarmerProfiles.AsNoTracking()
            .Include(f => f.User)
            .FirstOrDefaultAsync(f => f.UserId == ownerId.Value, ct);
        if (profile is null) return NotFound(new { message = "Farmer profile was not found." });

        var today = DateTime.UtcNow.Date;
        var dueBy = today.AddDays(14);
        var monthStart = new DateTime(today.Year, today.Month, 1);
        var nextMonthStart = monthStart.AddMonths(1);
        var pipelineEnd = today.AddDays(56);

        var batches = await db.PlantingBatches.AsNoTracking()
            .Where(b => b.FarmerId == ownerId.Value)
            .ToListAsync(ct);
        var listings = await db.Listings.AsNoTracking()
            .Where(l => l.FarmerId == ownerId.Value)
            .ToListAsync(ct);
        var seedStocks = await db.SeedStocks.AsNoTracking()
            .Where(s => s.FarmerId == ownerId.Value)
            .ToListAsync(ct);
        var seedById = seedStocks.ToDictionary(s => s.Id);
        var orderRows = await (from item in db.OrderItems.AsNoTracking()
                               join order in db.Orders.AsNoTracking() on item.OrderId equals order.Id
                               join listing in db.Listings.AsNoTracking() on item.ListingId equals listing.Id
                               where listing.FarmerId == ownerId.Value
                               select new { item, order, listing })
            .ToListAsync(ct);
        var crops = await db.Crops.AsNoTracking().ToDictionaryAsync(c => c.Id, ct);

        var activeBatches = batches.Where(b => b.Status == "Active").ToList();
        var readyBatches = activeBatches
            .Where(b => b.PredictedHarvestDate.ToDateTime(TimeOnly.MinValue) >= today && b.PredictedHarvestDate.ToDateTime(TimeOnly.MinValue) <= dueBy)
            .ToList();
        var lowSeedStocks = seedStocks.Where(s => s.Quantity <= 10).ToList();
        var confirmRows = orderRows
            .Where(x => x.item.Status == "Reserved" || x.item.Status == "Placed")
            .ToList();
        var awaitingBuyerCheck = orderRows.Count(x => x.item.Status == "Dispatched");
        var salesThisMonth = orderRows
            .Where(x => x.item.Status == "Delivered" &&
                        x.item.DeliveredAt >= monthStart && x.item.DeliveredAt < nextMonthStart)
            .Sum(x => (x.item.QtyAccepted ?? 0) * x.item.UnitPrice);

        return Ok(new
        {
            farmer = new
            {
                id = profile.UserId,
                name = profile.User.FullName,
                farm = profile.FarmName,
                district = profile.District,
                verificationStatus = profile.VerificationStatus
            },
            kpis = new
            {
                activeBatches = activeBatches.Count,
                batchesReadyWithin14Days = readyBatches.Count,
                quantityReservedByBuyers = listings.Sum(l => l.ReservedQty),
                salesThisMonthRwf = salesThisMonth,
                lowSeedCount = lowSeedStocks.Count
            },
            supplyPipeline = BuildSupplyPipeline(activeBatches, listings, today, pipelineEnd),
            needsAttention = new
            {
                ordersToConfirm = new
                {
                    count = confirmRows.Count,
                    totalValueRwf = confirmRows.Sum(x => x.item.QtyRequested * x.item.UnitPrice)
                },
                batchesReadyToHarvest = readyBatches.Count,
                lowSeedStocks = lowSeedStocks.Count,
                deliveriesAwaitingBuyerCheck = awaitingBuyerCheck
            },
            upcomingHarvests = activeBatches
                .Where(b => b.PredictedHarvestDate.ToDateTime(TimeOnly.MinValue) >= today)
                .OrderBy(b => b.PredictedHarvestDate)
                .Take(3)
                .Select(b => new
                {
                    batchId = b.Id,
                    batchCode = b.BatchCode,
                    crop = seedById.TryGetValue(b.SeedStockId, out var seed) && crops.TryGetValue(seed.CropId, out var crop) ? crop.Name : null,
                    expectedHarvestDate = b.PredictedHarvestDate,
                    quantityPlanted = b.QuantityPlanted,
                    status = b.Status
                }),
            ordersToConfirm = confirmRows
                .OrderBy(x => x.order.DeliveryDate ?? DateOnly.MaxValue)
                .ThenBy(x => x.order.CreatedAt)
                .Take(3)
                .Select(x => new
                {
                    orderId = x.order.Id,
                    orderNumber = x.order.OrderNumber,
                    listingId = x.listing.Id,
                    listingCode = x.listing.ListingCode,
                    quantity = x.item.QtyRequested,
                    valueRwf = x.item.QtyRequested * x.item.UnitPrice,
                    deliveryDate = x.order.DeliveryDate,
                    createdAt = x.order.CreatedAt,
                    status = x.item.Status
                })
        });
    }

    private async Task<int?> ResolveFarmerId(int? requestedFarmerId, CancellationToken ct)
    {
        var currentId = GetUserId();
        if (currentId is null) return null;
        if (User.IsInRole("Farmer"))
            return requestedFarmerId is null || requestedFarmerId == currentId.Value ? currentId.Value : 0;
        if (!User.IsInRole("Agent") || requestedFarmerId is null) return 0;
        return await db.AgentFarmerAssignments.AnyAsync(
            a => a.AgentId == currentId.Value && a.FarmerId == requestedFarmerId.Value, ct)
            ? requestedFarmerId.Value
            : 0;
    }

    private static object[] BuildSupplyPipeline(
        IReadOnlyCollection<PlantingBatch> batches,
        IReadOnlyCollection<Listing> listings,
        DateTime start,
        DateTime end)
    {
        var result = new List<object>();
        // A batch can have more than one listing, so sum reserved quantity per batch
        var reservedByBatch = listings.GroupBy(l => l.BatchId).ToDictionary(g => g.Key, g => g.Sum(l => l.ReservedQty));

        for (var weekStart = start; weekStart < end; weekStart = weekStart.AddDays(7))
        {
            var weekEnd = weekStart.AddDays(7);
            var weekBatches = batches.Where(b =>
                b.PredictedHarvestDate.ToDateTime(TimeOnly.MinValue) >= weekStart && b.PredictedHarvestDate.ToDateTime(TimeOnly.MinValue) < weekEnd).ToList();

            result.Add(new
            {
                weekStart,
                weekEnd = weekEnd.AddDays(-1),
                expectedHarvest = weekBatches.Count,
                expectedHarvestQuantity = weekBatches.Sum(b => b.ActualYield ?? b.QuantityPlanted),
                quantityReserved = weekBatches.Sum(b => reservedByBatch.TryGetValue(b.Id, out var reserved) ? reserved : 0)
            });
        }

        return result.ToArray();
    }

    private int? GetUserId() => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
