using System.Globalization;
using backend.Data;
using backend.Data.Entities;
using backend.Models.Harvest;
using backend.Services.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Services;

public sealed class HarvestService(AppDbContext db, ILogger<HarvestService> logger) : IHarvestService
{
    // Rwanda is UTC+2 all year (no daylight saving).
    private static DateOnly KigaliToday() => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(2));

    public async Task<(bool Success, string Message, int? FarmerId, AppActorContext? Actor)> ResolveActorAsync(
        int? userId, int? farmerId, CancellationToken ct)
    {
        if (userId is null or <= 0)
            return (false, "A valid userId is required.", null, null);

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId.Value, ct);
        if (user is null || !user.IsActive)
            return (false, "User not found or inactive.", null, null);

        if (user.Role == "Farmer")
        {
            var profile = await db.FarmerProfiles.AsNoTracking().AnyAsync(f => f.UserId == user.Id, ct);
            if (!profile)
                return (false, "Farmer profile not found.", null, null);

            return (true, "", user.Id, new AppActorContext(user.Id, user.FullName, user.Role, user.Id));
        }

        if (user.Role == "Agent")
        {
            if (farmerId is null or <= 0)
                return (false, "A valid farmerId is required for agent access.", null, null);

            var profile = await db.FarmerProfiles.AsNoTracking().AnyAsync(f => f.UserId == farmerId.Value, ct);
            if (!profile)
                return (false, "Farmer not found.", null, null);

            var assigned = await db.AgentFarmerAssignments.AsNoTracking()
                .AnyAsync(a => a.AgentId == user.Id && a.FarmerId == farmerId.Value, ct);
            if (!assigned)
                return (false, "Not authorized to access this farmer.", null, null);

            return (true, "", farmerId.Value, new AppActorContext(user.Id, user.FullName, user.Role, farmerId.Value));
        }

        return (false, "Not authorized: user role not supported.", null, null);
    }

    public async Task<(bool Success, string Message, HarvestPreviewResponse? Preview)> GetPreviewAsync(
        int batchId, decimal actualYield, string? yieldUnit, int farmerId, int? actorUserId, CancellationToken ct)
    {
        if (batchId <= 0)
            return (false, "A valid batch id is required.", null);
        if (actualYield < 0)
            return (false, "Actual yield must be greater than or equal to zero.", null);

        var batch = await db.PlantingBatches.AsNoTracking()
            .FirstOrDefaultAsync(b => b.Id == batchId && b.FarmerId == farmerId, ct);
        if (batch is null)
            return (false, "Planting batch not found.", null);
        if (batch.Status != "Active")
            return (false, "Planting batch is not active.", null);

        var listing = await db.Listings.AsNoTracking()
            .Include(l => l.Crop)
            .FirstOrDefaultAsync(l => l.BatchId == batchId, ct);
        if (listing is null)
            return (false, "Listing not found for planting batch.", null);

        var seed = await db.SeedStocks.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == batch.SeedStockId, ct);

        var reservedItems = await db.OrderItems.AsNoTracking()
            .Where(i => i.ListingId == listing.Id && i.Status == "Reserved")
            .Include(i => i.Order)
            .OrderBy(i => i.ReservedAt)
            .ThenBy(i => i.Id)
            .ToListAsync(ct);

        var businessIds = reservedItems.Select(i => i.Order.BuyerBusinessId).Distinct().ToList();
        var businesses = await db.BuyerBusinesses.AsNoTracking()
            .Where(b => businessIds.Contains(b.Id))
            .ToDictionaryAsync(b => b.Id, b => b, ct);

        var remaining = actualYield;
        var reservations = new List<HarvestReservationPreview>();
        foreach (var item in reservedItems)
        {
            string outcome;
            decimal allocated;
            decimal shortfall;
            string? cancelType = null;

            if (remaining >= item.QtyRequested)
            {
                outcome = "Filled";
                allocated = item.QtyRequested;
                shortfall = 0;
                remaining -= allocated;
            }
            else if (remaining > 0)
            {
                outcome = "Partly";
                allocated = remaining;
                shortfall = item.QtyRequested - remaining;
                remaining = 0;
            }
            else
            {
                outcome = "Cancelled";
                allocated = 0;
                shortfall = item.QtyRequested;
                cancelType = "Shortfall";
            }

            businesses.TryGetValue(item.Order.BuyerBusinessId, out var business);
            reservations.Add(new HarvestReservationPreview
            {
                OrderItemId = item.Id,
                OrderId = item.OrderId,
                OrderNumber = item.Order.OrderNumber,
                BuyerName = business?.Name ?? "Buyer",
                City = business?.City ?? "",
                ReservedAt = item.ReservedAt,
                ReservedQty = item.QtyRequested,
                Outcome = outcome,
                Allocated = allocated,
                Shortfall = shortfall,
                CancelType = cancelType
            });
        }

        var totalReserved = reservedItems.Sum(i => i.QtyRequested);
        var totalAllocated = reservations.Sum(r => r.Allocated);
        var totalShortfall = reservations.Sum(r => r.Shortfall);
        var leftToSell = Math.Max(0, actualYield - totalReserved);
        var isVerified = await IsFarmerVerifiedAsync(farmerId, ct);
        var listingStatus = ResolveListingStatus(listing.Status, isVerified, leftToSell);
        var partly = reservations.FirstOrDefault(r => r.Outcome == "Partly");

        string warning;
        if (totalShortfall > 0)
        {
            warning = partly is null
                ? $"{Format(actualYield)} harvested against {Format(totalReserved)} reserved. Reservations are filled oldest first."
                : $"{Format(actualYield)} harvested against {Format(totalReserved)} reserved. Reservations are filled oldest first. {partly.BuyerName} receives {Format(partly.Allocated)} and is told about the {Format(partly.Shortfall)} shortfall. " +
                  (leftToSell > 0 ? $"{Format(leftToSell)} remains to sell on the marketplace." : "Nothing is left to sell on the marketplace.");
        }
        else if (leftToSell > 0)
        {
            warning = $"All reservations are filled. {Format(leftToSell)} remains available to sell on the marketplace.";
        }
        else
        {
            warning = "All reservations are filled and all harvested supply is reserved. The listing will be SoldOut.";
        }

        if (listingStatus == "Hidden")
        {
            warning = listing.Status == "Hidden"
                ? warning.Replace(" The listing will be SoldOut.", "") + " The listing stays hidden from buyers."
                : warning.Replace(" The listing will be SoldOut.", "") + " The listing stays hidden from buyers until the farm is verified.";
        }

        return (true, "", new HarvestPreviewResponse
        {
            BatchId = batch.Id,
            BatchCode = batch.BatchCode,
            CropName = listing.Crop.Name,
            Variety = seed?.Variety ?? "",
            FieldName = batch.FieldName,
            PlantingDate = batch.PlantingDate,
            ListingCode = listing.ListingCode,
            ListingUnit = listing.Unit,
            ActualYield = actualYield,
            TotalReserved = totalReserved,
            TotalAllocated = totalAllocated,
            TotalShortfall = totalShortfall,
            LeftToSell = leftToSell,
            ListingStatus = listingStatus,
            WarningMessage = warning,
            Reservations = reservations
        });
    }

    public async Task<(bool Success, string Message, HarvestResponse? Response)> RecordHarvestAsync(
        int batchId, int farmerId, int actorUserId, string actorRole, RecordHarvestRequest request,
        CancellationToken ct)
    {
        if (batchId <= 0)
            return (false, "A valid batch id is required.", null);
        if (request.ActualYield <= 0)
            return (false, "Actual yield must be greater than 0.", null);

        string? grade = null;
        if (!string.IsNullOrWhiteSpace(request.Grade))
        {
            grade = NormalizeGrade(request.Grade);
            if (grade is not ("A" or "B" or "C"))
                return (false, "Grade must be Grade A, Grade B, or Grade C.", null);
        }

        var today = KigaliToday();
        var harvestDate = request.HarvestDate ?? today;
        if (harvestDate > today)
            return (false, "Harvest date can't be in the future.", null);

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($@"
                SELECT Id FROM planting_batch WITH (UPDLOCK, ROWLOCK)
                WHERE Id = {batchId} AND FarmerId = {farmerId};", ct);

            var batch = await db.PlantingBatches
                .FirstOrDefaultAsync(b => b.Id == batchId && b.FarmerId == farmerId, ct);
            if (batch is null)
                return (false, "Planting batch not found.", null);
            if (batch.Status != "Active")
                return (false, "Planting batch has already been harvested.", null);
            if (harvestDate < batch.PlantingDate)
                return (false, "Harvest date can't be before the planting date.", null);

            var listing = await db.Listings
                .Include(l => l.Crop)
                .FirstOrDefaultAsync(l => l.BatchId == batchId && l.FarmerId == farmerId, ct);
            if (listing is null)
                return (false, "Listing not found for planting batch.", null);

            // Yield is always recorded in the listing's selling unit, because reservations,
            // available quantity and price all use that unit. request.YieldUnit is ignored.
            var unit = listing.Unit;

            await db.Database.ExecuteSqlInterpolatedAsync($@"
                SELECT Id FROM listing WITH (UPDLOCK, ROWLOCK)
                WHERE Id = {listing.Id};", ct);

            var reservedItems = await db.OrderItems
                .Include(i => i.Order)
                .Where(i => i.ListingId == listing.Id && i.Status == "Reserved")
                .OrderBy(i => i.ReservedAt)
                .ThenBy(i => i.Id)
                .ToListAsync(ct);

            var remaining = request.ActualYield;
            var filledCount = 0;
            var partlyCount = 0;
            var cancelledCount = 0;

            foreach (var item in reservedItems)
            {
                if (remaining >= item.QtyRequested)
                {
                    item.Status = "Placed";
                    item.QtyConfirmed = item.QtyRequested;
                    item.ConfirmedAt = DateTime.UtcNow;
                    item.CancelType = null;
                    filledCount++;
                    remaining -= item.QtyRequested;
                    item.Order.Status = "Placed";
                    item.Order.UpdatedAt = DateTime.UtcNow;
                    item.Order.DeliveryDate = harvestDate;
                }
                else if (remaining > 0)
                {
                    var allocated = remaining;
                    item.Status = "Placed";
                    item.QtyConfirmed = allocated;
                    item.ConfirmedAt = DateTime.UtcNow;
                    item.CancelType = null;
                    partlyCount++;
                    remaining = 0;
                    item.Order.Status = "Placed";
                    item.Order.UpdatedAt = DateTime.UtcNow;
                    item.Order.DeliveryDate = harvestDate;
                }
                else
                {
                    item.Status = "Cancelled";
                    item.CancelType = "Shortfall";
                    item.QtyConfirmed = null;
                    cancelledCount++;
                }
            }

            foreach (var order in reservedItems.Select(i => i.Order).DistinctBy(o => o.Id))
            {
                var orderItems = await db.OrderItems.Where(i => i.OrderId == order.Id).ToListAsync(ct);
                if (orderItems.Count > 0 && orderItems.All(i => i.Status == "Cancelled"))
                {
                    order.Status = "Cancelled";
                    order.CancelledByUserId = actorUserId;
                    order.CancelReason = "Cancelled due to harvest shortfall.";
                    order.UpdatedAt = DateTime.UtcNow;
                }
                else if (orderItems.Any(i => i.Status == "Placed" || i.Status == "Confirmed"))
                {
                    order.Status = "Placed";
                    order.UpdatedAt = DateTime.UtcNow;
                }
            }

            var leftToSell = remaining;
            var isVerified = await IsFarmerVerifiedAsync(farmerId, ct);
            var listingStatus = ResolveListingStatus(listing.Status, isVerified, leftToSell);

            batch.Status = "Harvested";
            batch.ActualYield = request.ActualYield;
            batch.YieldUnit = unit;
            batch.HarvestDate = harvestDate;

            if (grade is not null)
                listing.Grade = grade;
            listing.EstimatedQty = request.ActualYield;
            listing.ReservedQty = 0;
            listing.AvailableQty = leftToSell;
            listing.Status = listingStatus;
            listing.OpenForReservation = false;
            listing.UpdatedAt = DateTime.UtcNow;

            await db.SaveChangesAsync(ct);

            var seed = await db.SeedStocks.AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == batch.SeedStockId, ct);
            var cropName = await db.Crops.AsNoTracking()
                .Where(c => c.Id == seed!.CropId)
                .Select(c => c.Name)
                .FirstOrDefaultAsync(ct) ?? listing.Crop.Name;
            var summary = $"Harvested batch {batch.BatchCode} ({cropName} · {seed?.Variety ?? ""}): " +
                          $"yield {Format(request.ActualYield)} {unit}; filled {filledCount}, partly {partlyCount}, " +
                          $"cancelled {cancelledCount}; listing {listingStatus}";

            db.AuditLogs.Add(new AuditLog
            {
                At = DateTime.UtcNow,
                ActorUserId = actorUserId,
                OnBehalfOfFarmerId = actorRole == "Agent" ? farmerId : null,
                Entity = "PlantingBatch",
                EntityId = batchId.ToString(CultureInfo.InvariantCulture),
                Action = "Recorded harvest",
                Summary = summary,
                Result = "Success"
            });
            await db.SaveChangesAsync(ct);

            await transaction.CommitAsync(ct);

            return (true, "Harvest recorded successfully.", new HarvestResponse
            {
                BatchId = batchId,
                BatchCode = batch.BatchCode,
                ListingCode = listing.ListingCode,
                ActualYield = request.ActualYield,
                YieldUnit = unit,
                LeftToSell = leftToSell,
                ListingStatus = listingStatus,
                FilledCount = filledCount,
                PartlyCount = partlyCount,
                CancelledCount = cancelledCount,
                Message = "Harvest recorded successfully."
            });
        }
        catch (DbUpdateConcurrencyException)
        {
            await transaction.RollbackAsync(ct);
            return (false, "This harvest was changed concurrently. Please refresh and try again.", null);
        }
        catch (SqlException ex) when (ex.Number == 1205)
        {
            await transaction.RollbackAsync(ct);
            return (false, "The harvest could not be recorded because the record changed concurrently. Please try again.", null);
        }
        catch (DbUpdateException ex)
        {
            await transaction.RollbackAsync(ct);
            logger.LogError(ex, "Failed to save harvest for batch {BatchId}", batchId);
            return (false, "The harvest could not be recorded.", null);
        }
        catch (Exception ex)
        {
            await transaction.RollbackAsync(ct);
            logger.LogError(ex, "Unexpected error recording harvest for batch {BatchId}", batchId);
            return (false, "The harvest could not be recorded. Please try again.", null);
        }
    }

    // Hidden stays Hidden (hidden by an admin or the farmer); unverified farms stay Hidden;
    // otherwise the listing is Available while there is something left to sell.
    private static string ResolveListingStatus(string currentStatus, bool isVerified, decimal leftToSell)
    {
        if (currentStatus == "Hidden" || !isVerified)
            return "Hidden";
        return leftToSell > 0 ? "Available" : "SoldOut";
    }

    private Task<bool> IsFarmerVerifiedAsync(int farmerId, CancellationToken ct) =>
        db.FarmerProfiles.AsNoTracking()
            .AnyAsync(f => f.UserId == farmerId && f.VerificationStatus == "Verified", ct);

    private static string NormalizeGrade(string grade)
    {
        var value = grade.Trim();
        if (value.StartsWith("Grade", StringComparison.OrdinalIgnoreCase))
            value = value.Length > 5 ? value[5..].Trim() : "";
        return value.ToUpperInvariant();
    }

    private static string Format(decimal value) => value.ToString("0.##", CultureInfo.InvariantCulture);
}
