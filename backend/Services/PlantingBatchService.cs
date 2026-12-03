using backend.Data;
using backend.Data.Entities;
using backend.Models.PlantingBatch;
using backend.Services.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    public class PlantingBatchService(AppDbContext db, IConfiguration config, ILogger<PlantingBatchService> logger) : IPlantingBatchService
    {
        private const decimal LowStockThreshold = 10m;
        private const int MaxCodeAttempts = 100;
        private static readonly string[] ValidListStatuses = ["Active", "ReadyToHarvest", "Harvested", "All"];

        // Rwanda is UTC+2 all year (no daylight saving).
        private static DateOnly KigaliToday() => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(2));

        public async Task<(bool success, string message, int? resolvedFarmerId, AppActorContext? context)>
            ResolveActorAsync(int? userId, int? farmerId, CancellationToken ct)
        {
            if (userId is null)
                return (false, "User ID is required.", null, null);

            var user = await db.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.Id == userId, ct);

            if (user is null)
                return (false, "User not found.", null, null);

            if (!user.IsActive)
                return (false, "User is not active.", null, null);

            if (user.Role == "Farmer")
            {
                var targetFarmerId = user.Id;
                var context = new AppActorContext(user.Id, user.FullName, user.Role, targetFarmerId);
                return (true, string.Empty, targetFarmerId, context);
            }

            if (user.Role == "Agent")
            {
                if (farmerId is null)
                    return (false, "Farmer ID is required for agent access.", null, null);

                var farmerProfile = await db.FarmerProfiles
                    .AsNoTracking()
                    .FirstOrDefaultAsync(f => f.UserId == farmerId, ct);

                if (farmerProfile is null)
                    return (false, "Farmer not found.", null, null);

                var assignment = await db.AgentFarmerAssignments
                    .AsNoTracking()
                    .FirstOrDefaultAsync(a => a.AgentId == userId && a.FarmerId == farmerId, ct);

                if (assignment is null)
                    return (false, "Not authorized to access this farmer.", null, null);

                var context = new AppActorContext(user.Id, user.FullName, user.Role, farmerId.Value);
                return (true, string.Empty, farmerId, context);
            }

            return (false, "User role not supported.", null, null);
        }

        public async Task<(bool success, InsufficientSeedResponse? insufficientSeed)>
            ValidateSeedAvailabilityAsync(
                int farmerId,
                int seedStockId,
                decimal quantityPlanted,
                CancellationToken ct)
        {
            var seedStock = await db.SeedStocks
                .AsNoTracking()
                .Include(s => s.Crop)
                .FirstOrDefaultAsync(s => s.Id == seedStockId && s.FarmerId == farmerId, ct);

            if (seedStock is null)
                return (false, null);

            if (quantityPlanted > seedStock.Quantity)
                return (false, BuildInsufficientSeed(seedStock.Crop.Name, seedStock.Variety, seedStock.Quantity, quantityPlanted));

            return (true, null);
        }

        public async Task<(bool success, PlantingListResponse? result, string? errorMessage)>
            ListPlantingsAsync(int farmerId, string? status, CancellationToken ct)
        {
            var filter = string.IsNullOrWhiteSpace(status) ? "Active" : status.Trim();
            filter = ValidListStatuses.FirstOrDefault(s => s.Equals(filter, StringComparison.OrdinalIgnoreCase)) ?? string.Empty;
            if (filter.Length == 0)
                return (false, null, "status must be Active, ReadyToHarvest, Harvested, or All.");

            var items = await LoadPlantingItemsAsync(farmerId, null, ct);
            var today = KigaliToday();

            var counts = new PlantingCounts
            {
                Active = items.Count(i => i.Status == "Active"),
                ReadyToHarvest = items.Count(i => IsReadyToHarvest(i, today)),
                Harvested = items.Count(i => i.Status == "Harvested"),
                All = items.Count
            };

            var filtered = filter switch
            {
                "Active" => items.Where(i => i.Status == "Active").OrderBy(i => i.PredictedHarvestDate),
                "ReadyToHarvest" => items.Where(i => IsReadyToHarvest(i, today)).OrderBy(i => i.PredictedHarvestDate),
                "Harvested" => items.Where(i => i.Status == "Harvested").OrderByDescending(i => i.HarvestDate),
                _ => items.OrderByDescending(i => i.PlantingDate).ThenByDescending(i => i.BatchId)
            };

            return (true, new PlantingListResponse { Counts = counts, Items = filtered.ToList() }, null);
        }

        public async Task<PlantingDetailResponse?> GetPlantingDetailAsync(int batchId, int farmerId, CancellationToken ct)
        {
            var items = await LoadPlantingItemsAsync(farmerId, batchId, ct);
            var item = items.FirstOrDefault();
            if (item is null)
                return null;

            var areaHa = await db.PlantingBatches.AsNoTracking()
                .Where(b => b.Id == batchId && b.FarmerId == farmerId)
                .Select(b => b.AreaHa)
                .FirstOrDefaultAsync(ct);

            var listing = await db.Listings.AsNoTracking()
                .Where(l => l.BatchId == batchId && l.FarmerId == farmerId)
                .Select(l => new PlantingListingSummary
                {
                    ListingId = l.Id,
                    ListingCode = l.ListingCode,
                    Status = l.Status,
                    Grade = l.Grade,
                    Unit = l.Unit,
                    PricePerUnit = l.PricePerUnit,
                    MinOrderQty = l.MinOrderQty,
                    EstimatedQty = l.EstimatedQty,
                    ReservedQty = l.ReservedQty,
                    AvailableQty = l.AvailableQty
                })
                .FirstOrDefaultAsync(ct);

            var reservations = new List<PlantingReservationItem>();
            if (listing is not null)
            {
                reservations = await (
                    from i in db.OrderItems.AsNoTracking()
                    join o in db.Orders.AsNoTracking() on i.OrderId equals o.Id
                    join b in db.BuyerBusinesses.AsNoTracking() on o.BuyerBusinessId equals b.Id
                    where i.ListingId == listing.ListingId && i.Status == "Reserved"
                    orderby i.ReservedAt, i.Id
                    select new PlantingReservationItem
                    {
                        OrderItemId = i.Id,
                        OrderNumber = o.OrderNumber,
                        BuyerBusinessName = b.Name,
                        Qty = i.QtyRequested,
                        ReservedAt = i.ReservedAt
                    })
                    .ToListAsync(ct);
            }

            return new PlantingDetailResponse
            {
                Batch = item,
                AreaHa = areaHa,
                Listing = listing,
                Reservations = reservations
            };
        }

        public async Task<(bool success, RecordPlantingResponse? result, InsufficientSeedResponse? insufficientSeed, string? errorMessage)>
            RecordPlantingAsync(
                int farmerId,
                AppActorContext actor,
                RecordPlantingRequest request,
                CancellationToken ct)
        {
            if (request.QuantityPlanted <= 0)
                return (false, null, null, "Quantity planted must be greater than 0.");

            if (request.PlantingDate == default)
                return (false, null, null, "Planting date is required.");

            if (request.PlantingDate > KigaliToday())
                return (false, null, null, "Planting date can't be in the future.");

            if (string.IsNullOrWhiteSpace(request.Unit))
                return (false, null, null, "Unit is required.");

            if (string.IsNullOrWhiteSpace(request.Grade) || !IsValidGrade(request.Grade))
                return (false, null, null, "Grade must be A, B, or C.");

            if (request.PricePerUnit <= 0)
                return (false, null, null, "Price per unit must be greater than 0.");

            if (request.MinOrderQty <= 0)
                return (false, null, null, "Minimum order quantity must be greater than 0.");

            if (request.ExpectedYield <= 0)
                return (false, null, null, "Expected harvest must be greater than 0.");

            var connectionString = config.GetConnectionString("DefaultConnection");
            if (string.IsNullOrWhiteSpace(connectionString))
            {
                logger.LogError("DefaultConnection connection string is not configured.");
                return (false, null, null, "Planting could not be recorded. Please try again.");
            }

            using var connection = new SqlConnection(connectionString);
            await connection.OpenAsync(ct);

            using var transaction = connection.BeginTransaction();
            try
            {
                var seedStockCropQuery = @"
                    SELECT s.Id, s.Quantity, s.Variety, s.FarmerId, s.CropId, c.Name, c.MaturityDays
                    FROM seed_stock s
                    INNER JOIN crop c ON s.CropId = c.Id
                    WHERE s.Id = @seedStockId AND s.FarmerId = @farmerId";

                int seedStockId;
                string variety;
                int cropId;
                string cropName;
                int maturityDays;

                using (var cmd = new SqlCommand(seedStockCropQuery, connection, transaction))
                {
                    cmd.Parameters.AddWithValue("@seedStockId", request.SeedStockId);
                    cmd.Parameters.AddWithValue("@farmerId", farmerId);

                    using var reader = await cmd.ExecuteReaderAsync(ct);
                    if (!await reader.ReadAsync(ct))
                    {
                        reader.Close();
                        transaction.Rollback();
                        return (false, null, null, "Seed stock not found or does not belong to this farmer.");
                    }

                    seedStockId = reader.GetInt32(0);
                    variety = reader.GetString(2);
                    cropId = reader.GetInt32(4);
                    cropName = reader.GetString(5);
                    maturityDays = reader.GetInt32(6);
                }

                // Deduct seed in one statement; it only succeeds when there is enough seed left.
                int deducted;
                using (var updateCmd = new SqlCommand(
                    @"UPDATE seed_stock
                      SET Quantity = Quantity - @q, UpdatedAt = SYSUTCDATETIME()
                      WHERE Id = @id AND FarmerId = @farmerId AND Quantity >= @q",
                    connection, transaction))
                {
                    updateCmd.Parameters.AddWithValue("@q", request.QuantityPlanted);
                    updateCmd.Parameters.AddWithValue("@id", seedStockId);
                    updateCmd.Parameters.AddWithValue("@farmerId", farmerId);
                    deducted = await updateCmd.ExecuteNonQueryAsync(ct);
                }

                var newQuantity = await ReadSeedQuantityAsync(connection, transaction, seedStockId, ct);

                if (deducted == 0)
                {
                    transaction.Rollback();
                    return (false, null, BuildInsufficientSeed(cropName, variety, newQuantity, request.QuantityPlanted), null);
                }

                var plantingDate = request.PlantingDate.ToDateTime(TimeOnly.MinValue);
                var predictedHarvestDate = request.PlantingDate.AddDays(maturityDays);

                var batchCode = await GenerateNextCodeAsync(connection, transaction, "planting_batch", "BatchCode", "B-", ct);
                var listingCode = await GenerateNextCodeAsync(connection, transaction, "listing", "ListingCode", "L-", ct);

                var farmerProfile = await db.FarmerProfiles
                    .AsNoTracking()
                    .FirstOrDefaultAsync(f => f.UserId == farmerId, ct);

                var isVerified = farmerProfile?.VerificationStatus == "Verified";
                var listingStatus = isVerified ? "Upcoming" : "Hidden";

                int batchId;
                using (var insertBatchCmd = new SqlCommand(
                    @"INSERT INTO planting_batch
                      (BatchCode, FarmerId, SeedStockId, QuantityPlanted, PlantingDate,
                       PredictedHarvestDate, FieldName, AreaHa, Status, RecordedByUserId, CreatedAt)
                      VALUES
                      (@batchCode, @farmerId, @seedStockId, @quantityPlanted, @plantingDate,
                       @predictedHarvestDate, @fieldName, @areaHa, 'Active', @recordedByUserId, SYSUTCDATETIME());
                      SELECT CAST(SCOPE_IDENTITY() as int)",
                    connection, transaction))
                {
                    insertBatchCmd.Parameters.AddWithValue("@batchCode", batchCode);
                    insertBatchCmd.Parameters.AddWithValue("@farmerId", farmerId);
                    insertBatchCmd.Parameters.AddWithValue("@seedStockId", seedStockId);
                    insertBatchCmd.Parameters.AddWithValue("@quantityPlanted", request.QuantityPlanted);
                    insertBatchCmd.Parameters.AddWithValue("@plantingDate", plantingDate);
                    insertBatchCmd.Parameters.AddWithValue("@predictedHarvestDate", predictedHarvestDate.ToDateTime(TimeOnly.MinValue));
                    insertBatchCmd.Parameters.AddWithValue("@fieldName", (object?)request.FieldName ?? DBNull.Value);
                    insertBatchCmd.Parameters.AddWithValue("@areaHa", (object?)request.AreaHa ?? DBNull.Value);
                    insertBatchCmd.Parameters.AddWithValue("@recordedByUserId", actor.UserId);

                    batchId = (int?)await insertBatchCmd.ExecuteScalarAsync(ct) ?? 0;
                }

                if (batchId == 0)
                    throw new InvalidOperationException("Failed to create planting batch.");

                int listingId;
                using (var insertListingCmd = new SqlCommand(
                    @"INSERT INTO listing
                      (ListingCode, BatchId, FarmerId, CropId, Grade, Unit, PricePerUnit,
                       MinOrderQty, EstimatedQty, ReservedQty, AvailableQty, Status,
                       OpenForReservation, CreatedAt, UpdatedAt)
                      VALUES
                      (@listingCode, @batchId, @farmerId, @cropId, @grade, @unit, @pricePerUnit,
                       @minOrderQty, @estimatedQty, 0, 0, @status, @openForReservation,
                       SYSUTCDATETIME(), SYSUTCDATETIME());
                      SELECT CAST(SCOPE_IDENTITY() as int)",
                    connection, transaction))
                {
                    insertListingCmd.Parameters.AddWithValue("@listingCode", listingCode);
                    insertListingCmd.Parameters.AddWithValue("@batchId", batchId);
                    insertListingCmd.Parameters.AddWithValue("@farmerId", farmerId);
                    insertListingCmd.Parameters.AddWithValue("@cropId", cropId);
                    insertListingCmd.Parameters.AddWithValue("@grade", request.Grade);
                    insertListingCmd.Parameters.AddWithValue("@unit", request.Unit);
                    insertListingCmd.Parameters.AddWithValue("@pricePerUnit", request.PricePerUnit);
                    insertListingCmd.Parameters.AddWithValue("@minOrderQty", request.MinOrderQty);
                    insertListingCmd.Parameters.AddWithValue("@estimatedQty", request.ExpectedYield);
                    insertListingCmd.Parameters.AddWithValue("@status", listingStatus);
                    insertListingCmd.Parameters.AddWithValue("@openForReservation", request.OpenForReservation);

                    listingId = (int?)await insertListingCmd.ExecuteScalarAsync(ct) ?? 0;
                }

                if (listingId == 0)
                    throw new InvalidOperationException("Failed to create listing.");

                var summary = $"Planted {request.QuantityPlanted} of {cropName} · {variety} seed. " +
                             $"Seed stock deducted. Batch {batchCode} created with listing {listingCode} " +
                             $"(expected harvest {request.ExpectedYield} {request.Unit}).";

                using (var auditCmd = new SqlCommand(
                    @"INSERT INTO audit_log
                      (At, ActorUserId, OnBehalfOfFarmerId, Entity, EntityId, Action, Summary, Result)
                      VALUES
                      (SYSUTCDATETIME(), @actorUserId, @onBehalfOfFarmerId, 'PlantingBatch',
                       @entityId, 'Recorded planting batch', @summary, 'Success')",
                    connection, transaction))
                {
                    auditCmd.Parameters.AddWithValue("@actorUserId", actor.UserId);
                    auditCmd.Parameters.AddWithValue("@onBehalfOfFarmerId", actor.Role == "Agent" ? (object)farmerId : DBNull.Value);
                    auditCmd.Parameters.AddWithValue("@entityId", batchId.ToString());
                    auditCmd.Parameters.AddWithValue("@summary", summary);

                    await auditCmd.ExecuteNonQueryAsync(ct);
                }

                transaction.Commit();

                var result = new RecordPlantingResponse
                {
                    BatchId = batchId,
                    BatchCode = batchCode,
                    CreatedAt = DateTime.UtcNow,
                    ListingId = listingId,
                    ListingCode = listingCode,
                    ListingStatus = listingStatus,
                    IsListingHidden = !isVerified,
                    UnverifiedFarmNote = isVerified ? null : "This listing is hidden from buyers until your farm is verified.",
                    CropId = cropId,
                    CropName = cropName,
                    CropVariety = variety,
                    MaturityDays = maturityDays,
                    PlantingDate = request.PlantingDate,
                    PredictedHarvestDate = predictedHarvestDate,
                    QuantityPlanted = request.QuantityPlanted,
                    RemainingQuantity = newQuantity,
                    LowStock = newQuantity <= LowStockThreshold,
                    AreaHa = request.AreaHa,
                    FieldName = request.FieldName
                };

                return (true, result, null, null);
            }
            catch (SqlException ex) when (ex.Number == 547)
            {
                transaction.Rollback();
                logger.LogError(ex, "Foreign key error while recording planting for farmer {FarmerId}", farmerId);
                return (false, null, null, "Planting could not be recorded because a linked record is missing.");
            }
            catch (Exception ex)
            {
                transaction.Rollback();
                logger.LogError(ex, "Failed to record planting for farmer {FarmerId}", farmerId);
                return (false, null, null, "Planting could not be recorded. Please try again.");
            }
        }

        private async Task<List<PlantingListItem>> LoadPlantingItemsAsync(int farmerId, int? batchId, CancellationToken ct)
        {
            var query = db.PlantingBatches.AsNoTracking().Where(b => b.FarmerId == farmerId);
            if (batchId is not null)
                query = query.Where(b => b.Id == batchId.Value);

            var batches = await query
                .Select(b => new
                {
                    b.Id,
                    b.BatchCode,
                    b.FieldName,
                    CropName = b.SeedStock.Crop.Name,
                    b.SeedStock.Variety,
                    SeedUnit = b.SeedStock.Unit,
                    b.QuantityPlanted,
                    b.PlantingDate,
                    b.PredictedHarvestDate,
                    b.Status,
                    b.ActualYield,
                    b.YieldUnit,
                    b.HarvestDate
                })
                .ToListAsync(ct);

            var batchIds = batches.Select(b => b.Id).ToList();
            var listings = await db.Listings.AsNoTracking()
                .Where(l => batchIds.Contains(l.BatchId))
                .Select(l => new { l.BatchId, l.Grade, l.ListingCode, l.Status, l.Unit, l.EstimatedQty, l.ReservedQty })
                .ToListAsync(ct);
            var listingByBatch = listings
                .GroupBy(l => l.BatchId)
                .ToDictionary(g => g.Key, g => g.First());

            var today = KigaliToday();

            return batches.Select(b =>
            {
                listingByBatch.TryGetValue(b.Id, out var listing);
                return new PlantingListItem
                {
                    BatchId = b.Id,
                    BatchCode = b.BatchCode,
                    FieldName = b.FieldName,
                    CropName = b.CropName,
                    Variety = b.Variety,
                    SeedUnit = b.SeedUnit,
                    QuantityPlanted = b.QuantityPlanted,
                    PlantingDate = b.PlantingDate,
                    PredictedHarvestDate = b.PredictedHarvestDate,
                    DaysRemaining = b.PredictedHarvestDate.DayNumber - today.DayNumber,
                    Status = b.Status,
                    Grade = listing?.Grade,
                    ListingCode = listing?.ListingCode,
                    ActualYield = b.ActualYield,
                    YieldUnit = b.YieldUnit,
                    HarvestDate = b.HarvestDate,
                    ListingStatus = listing?.Status,
                    ListingUnit = listing?.Unit,
                    EstimatedQty = listing?.EstimatedQty,
                    ReservedQty = listing?.ReservedQty ?? 0
                };
            }).ToList();
        }

        private static bool IsReadyToHarvest(PlantingListItem item, DateOnly today) =>
            item.Status == "Active" && item.PredictedHarvestDate <= today;

        private static InsufficientSeedResponse BuildInsufficientSeed(string cropName, string variety, decimal available, decimal requested) =>
            new()
            {
                Message = $"Not enough {cropName} · {variety} seed",
                AvailableQuantity = available,
                RequestedQuantity = requested,
                Shortfall = requested - available
            };

        private static async Task<decimal> ReadSeedQuantityAsync(
            SqlConnection connection, SqlTransaction transaction, int seedStockId, CancellationToken ct)
        {
            using var cmd = new SqlCommand("SELECT Quantity FROM seed_stock WHERE Id = @id", connection, transaction);
            cmd.Parameters.AddWithValue("@id", seedStockId);
            var value = await cmd.ExecuteScalarAsync(ct);
            return value is decimal quantity ? quantity : 0m;
        }

        private bool IsValidGrade(string grade)
        {
            return grade == "A" || grade == "B" || grade == "C";
        }

        // Next code after the current highest one (e.g. B-0024 -> B-0025). UPDLOCK + HOLDLOCK keeps
        // the range locked until the transaction ends, so two plantings can't get the same number.
        // Table and column names are fixed constants from this class, never user input.
        private static async Task<string> GenerateNextCodeAsync(
            SqlConnection connection, SqlTransaction transaction,
            string table, string column, string prefix, CancellationToken ct)
        {
            int next;
            using (var maxCmd = new SqlCommand(
                $@"SELECT ISNULL(MAX(TRY_CAST(SUBSTRING({column}, @start, 20) AS int)), 0)
                   FROM {table} WITH (UPDLOCK, HOLDLOCK)
                   WHERE {column} LIKE @pattern",
                connection, transaction))
            {
                maxCmd.Parameters.AddWithValue("@start", prefix.Length + 1);
                maxCmd.Parameters.AddWithValue("@pattern", prefix + "%");
                next = (int)(await maxCmd.ExecuteScalarAsync(ct) ?? 0) + 1;
            }

            for (var attempt = 0; attempt < MaxCodeAttempts; attempt++, next++)
            {
                var code = $"{prefix}{next:D4}";

                using var checkCmd = new SqlCommand(
                    $"SELECT COUNT(*) FROM {table} WHERE {column} = @code",
                    connection, transaction);
                checkCmd.Parameters.AddWithValue("@code", code);

                var count = (int)(await checkCmd.ExecuteScalarAsync(ct) ?? 0);
                if (count == 0)
                    return code;
            }

            throw new InvalidOperationException($"Failed to generate a unique {column}.");
        }
    }
}
