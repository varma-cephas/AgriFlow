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
    private const decimal LowSeedThreshold = 10;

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

        var now = DateTime.UtcNow;
        var today = DateOnly.FromDateTime(now);
        var dueBy = today.AddDays(14);
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var lastMonthStart = monthStart.AddMonths(-1);

        var batches = await db.PlantingBatches.AsNoTracking()
            .Where(b => b.FarmerId == ownerId.Value)
            .ToListAsync(ct);
        var listings = await db.Listings.AsNoTracking()
            .Where(l => l.FarmerId == ownerId.Value)
            .ToListAsync(ct);
        var seedStocks = await db.SeedStocks.AsNoTracking()
            .Where(s => s.FarmerId == ownerId.Value)
            .ToListAsync(ct);
        var crops = await db.Crops.AsNoTracking().ToDictionaryAsync(c => c.Id, c => c.Name, ct);
        var orderRows = await (from item in db.OrderItems.AsNoTracking()
                               join order in db.Orders.AsNoTracking() on item.OrderId equals order.Id
                               join listing in db.Listings.AsNoTracking() on item.ListingId equals listing.Id
                               join business in db.BuyerBusinesses.AsNoTracking() on order.BuyerBusinessId equals business.Id
                               where listing.FarmerId == ownerId.Value
                               select new { item, order, listing, buyer = business.Name })
            .ToListAsync(ct);

        var seedById = seedStocks.ToDictionary(s => s.Id);
        var listingsByBatch = listings.ToLookup(l => l.BatchId);
        string? CropOfBatch(PlantingBatch b) =>
            seedById.TryGetValue(b.SeedStockId, out var seed) && crops.TryGetValue(seed.CropId, out var name) ? name : null;
        string CropName(int cropId) => crops.TryGetValue(cropId, out var name) ? name : "Unknown crop";

        // ---- Batches ----
        var activeBatches = batches.Where(b => b.Status == "Active").OrderBy(b => b.PredictedHarvestDate).ToList();
        var readyBatches = activeBatches.Where(b => b.PredictedHarvestDate <= dueBy).ToList();
        var newBatchesThisMonth = activeBatches.Count(b => b.CreatedAt >= monthStart);
        var fieldCount = batches.Where(b => !string.IsNullOrWhiteSpace(b.FieldName))
            .Select(b => b.FieldName!.Trim().ToLower()).Distinct().Count();

        // ---- Reservations (converted to tonnes where the unit allows it) ----
        var reservedListings = listings.Where(l => l.ReservedQty > 0).ToList();
        var reservedTonnes = reservedListings.Sum(l => ToTonnes(l.ReservedQty, l) ?? 0);

        // ---- Sales (delivered items) ----
        decimal DeliveredValue(DateTime from, DateTime to) => orderRows
            .Where(x => x.item.Status == "Delivered" && x.item.DeliveredAt >= from && x.item.DeliveredAt < to)
            .Sum(x => (x.item.QtyAccepted ?? x.item.QtyDispatched ?? x.item.QtyConfirmed ?? x.item.QtyRequested) * x.item.UnitPrice);
        var salesThisMonth = DeliveredValue(monthStart, monthStart.AddMonths(1));
        var salesLastMonth = DeliveredValue(lastMonthStart, monthStart);
        int? salesChangePercent = salesLastMonth > 0
            ? (int)Math.Round((salesThisMonth - salesLastMonth) / salesLastMonth * 100)
            : null;
        var deliveredOrdersThisMonth = orderRows
            .Where(x => x.item.Status == "Delivered" && x.item.DeliveredAt >= monthStart)
            .Select(x => x.order.Id).Distinct().Count();

        // ---- Needs attention ----
        var lowSeedStocks = seedStocks.Where(s => s.Quantity <= LowSeedThreshold).OrderBy(s => s.Quantity).ToList();
        var toConfirm = orderRows.Where(x => x.item.Status == "Placed" || x.item.Status == "Reserved").ToList();
        var awaitingCheck = orderRows.Where(x => x.item.Status == "Dispatched")
            .OrderBy(x => x.item.DispatchedAt).ToList();
        var firstAwaiting = awaitingCheck.FirstOrDefault();

        return Ok(new
        {
            farmer = new
            {
                id = profile.UserId,
                name = profile.User.FullName,
                farm = profile.FarmName,
                district = profile.District,
                province = profile.Province,
                fieldCount,
                verificationStatus = profile.VerificationStatus
            },
            kpis = new
            {
                activeBatches = activeBatches.Count,
                batchesReadyWithin14Days = readyBatches.Count,
                newBatchesThisMonth,
                reservedTonnes = Math.Round(reservedTonnes, 1),
                reservedListings = reservedListings.Count,
                salesThisMonthRwf = salesThisMonth,
                salesChangePercent,
                deliveredOrdersThisMonth,
                lowSeedCount = lowSeedStocks.Count,
                lowSeedCrops = lowSeedStocks.Select(s => CropName(s.CropId)).Distinct().Take(3)
            },
            supplyPipeline = BuildSupplyPipeline(activeBatches, listingsByBatch, today),
            needsAttention = new
            {
                ordersToConfirm = new
                {
                    count = toConfirm.Count,
                    totalValueRwf = toConfirm.Sum(x => x.item.QtyRequested * x.item.UnitPrice),
                    buyers = toConfirm.Select(x => x.buyer).Distinct().Take(3)
                },
                batchesReadyToHarvest = new
                {
                    count = readyBatches.Count,
                    crops = readyBatches.Select(CropOfBatch).OfType<string>().Distinct().Take(3)
                },
                lowSeedStocks = new
                {
                    count = lowSeedStocks.Count,
                    items = lowSeedStocks.Take(3).Select(s => $"{CropName(s.CropId)} {s.Quantity:0.##} {s.Unit}")
                },
                deliveriesAwaitingBuyerCheck = new
                {
                    count = awaitingCheck.Count,
                    first = firstAwaiting is null ? null : new
                    {
                        orderNumber = firstAwaiting.order.OrderNumber,
                        crop = CropName(firstAwaiting.listing.CropId),
                        quantity = firstAwaiting.item.QtyDispatched ?? firstAwaiting.item.QtyConfirmed ?? firstAwaiting.item.QtyRequested,
                        unit = firstAwaiting.listing.Unit
                    }
                }
            },
            upcomingHarvests = activeBatches.Take(5).Select(b =>
            {
                var batchListings = listingsByBatch[b.Id].ToList();
                var first = batchListings.FirstOrDefault();
                var estimated = batchListings.Sum(l => l.EstimatedQty ?? 0);
                return new
                {
                    batchId = b.Id,
                    batchCode = b.BatchCode,
                    crop = CropOfBatch(b),
                    variety = seedById.TryGetValue(b.SeedStockId, out var seed) ? seed.Variety : null,
                    listingCode = first?.ListingCode,
                    plantingDate = b.PlantingDate,
                    grade = first?.Grade?.Trim(),
                    fieldName = b.FieldName,
                    expectedHarvestDate = b.PredictedHarvestDate,
                    estimatedQty = first is null ? (decimal?)null : estimated,
                    estimatedTonnes = first is null ? null : SumTonnes(batchListings, l => l.EstimatedQty ?? 0),
                    reservedQty = batchListings.Sum(l => l.ReservedQty),
                    reservedTonnes = first is null ? null : SumTonnes(batchListings, l => l.ReservedQty),
                    unit = first?.Unit,
                    unitSizeKg = first?.UnitSizeKg,
                    status = b.PredictedHarvestDate <= dueBy ? "Ready" : "Growing"
                };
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

    // 8 weeks starting today: expected harvest and reserved quantity, in tonnes
    private static object[] BuildSupplyPipeline(
        IReadOnlyCollection<PlantingBatch> batches,
        ILookup<int, Listing> listingsByBatch,
        DateOnly start)
    {
        var result = new List<object>();
        for (var week = 0; week < 8; week++)
        {
            var weekStart = start.AddDays(week * 7);
            var weekEnd = weekStart.AddDays(7);
            var weekListings = batches
                .Where(b => b.PredictedHarvestDate >= weekStart && b.PredictedHarvestDate < weekEnd)
                .SelectMany(b => listingsByBatch[b.Id])
                .ToList();

            result.Add(new
            {
                weekStart,
                weekEnd = weekEnd.AddDays(-1),
                expectedTonnes = SumTonnes(weekListings, l => l.EstimatedQty ?? 0) ?? 0,
                reservedTonnes = SumTonnes(weekListings, l => l.ReservedQty) ?? 0
            });
        }
        return result.ToArray();
    }

    private static decimal? SumTonnes(IEnumerable<Listing> listings, Func<Listing, decimal> quantity)
    {
        decimal? total = null;
        foreach (var listing in listings)
        {
            var tonnes = ToTonnes(quantity(listing), listing);
            if (tonnes is not null) total = (total ?? 0) + tonnes;
        }
        return total is null ? null : Math.Round(total.Value, 1);
    }

    // kg / tonne units convert directly; crates, bags etc. use the listing's UnitSizeKg
    private static decimal? ToTonnes(decimal quantity, Listing listing)
    {
        var unit = listing.Unit.Trim().ToLowerInvariant();
        if (unit is "kg" or "kgs" or "kilogram" or "kilograms") return quantity / 1000;
        if (unit is "t" or "tonne" or "tonnes" or "ton" or "tons") return quantity;
        return listing.UnitSizeKg is > 0 ? quantity * listing.UnitSizeKg.Value / 1000 : null;
    }

    private int? GetUserId() => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
