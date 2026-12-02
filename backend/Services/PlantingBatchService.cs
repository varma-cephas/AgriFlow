using backend.Data;
using backend.Data.Entities;
using backend.Models.PlantingBatch;
using backend.Services.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    public class PlantingBatchService(AppDbContext db, IConfiguration config) : IPlantingBatchService
    {
        private const decimal LowStockThreshold = 10m;
        private const int BatchCodeLength = 20;
        private const int ListingCodeLength = 20;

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
            {
                var response = new InsufficientSeedResponse
                {
                    Message = $"Not enough {seedStock.Crop.Name} · {seedStock.Variety} seed",
                    AvailableQuantity = seedStock.Quantity,
                    RequestedQuantity = quantityPlanted,
                    Shortfall = quantityPlanted - seedStock.Quantity
                };
                return (false, response);
            }

            return (true, null);
        }

        public async Task<(bool success, RecordPlantingResponse? result, string? errorMessage)>
            RecordPlantingAsync(
                int farmerId,
                AppActorContext actor,
                RecordPlantingRequest request,
                CancellationToken ct)
        {
            if (request.QuantityPlanted <= 0)
                return (false, null, "Quantity planted must be greater than 0.");

            if (request.PlantingDate == default)
                return (false, null, "Planting date is required.");

            if (string.IsNullOrWhiteSpace(request.Unit))
                return (false, null, "Unit is required.");

            if (string.IsNullOrWhiteSpace(request.Grade) || !IsValidGrade(request.Grade))
                return (false, null, "Grade must be A, B, or C.");

            if (request.PricePerUnit <= 0)
                return (false, null, "Price per unit must be greater than 0.");

            if (request.MinOrderQty <= 0)
                return (false, null, "Minimum order quantity must be greater than 0.");

            var connectionString = config.GetConnectionString("DefaultConnection");
            if (string.IsNullOrWhiteSpace(connectionString))
                return (false, null, "Database connection not configured.");

            using var connection = new SqlConnection(connectionString);
            await connection.OpenAsync(ct);

            using var transaction = connection.BeginTransaction();
            try
            {
                var seedStockCropQuery = @"
                    SELECT s.Id, s.Quantity, s.Variety, s.FarmerId, s.CropId, c.Name, c.MaturityDays
                    FROM seed_stock s
                    INNER JOIN crop c ON s.CropId = c.Id
                    WHERE s.Id = @seedStockId AND s.FarmerId = @farmerId
                    FOR UPDATE";

                using var cmd = new SqlCommand(seedStockCropQuery, connection, transaction);
                cmd.Parameters.AddWithValue("@seedStockId", request.SeedStockId);
                cmd.Parameters.AddWithValue("@farmerId", farmerId);

                using var reader = await cmd.ExecuteReaderAsync(ct);
                if (!await reader.ReadAsync(ct))
                    return (false, null, "Seed stock not found or does not belong to this farmer.");

                var seedStockId = reader.GetInt32(0);
                var currentQuantity = reader.GetDecimal(1);
                var variety = reader.GetString(2);
                var cropId = reader.GetInt32(4);
                var cropName = reader.GetString(5);
                var maturityDays = reader.GetInt32(6);

                reader.Close();

                if (request.QuantityPlanted > currentQuantity)
                {
                    transaction.Rollback();
                    return (false, null, $"Not enough {cropName} · {variety} seed");
                }

                var newQuantity = currentQuantity - request.QuantityPlanted;
                var plantingDate = request.PlantingDate.ToDateTime(TimeOnly.MinValue);
                var predictedHarvestDate = request.PlantingDate.AddDays(maturityDays);

                var batchCode = await GenerateUniqueBatchCodeAsync(connection, transaction, ct);
                var listingCode = await GenerateUniqueListingCodeAsync(connection, transaction, ct);

                var farmerProfile = await db.FarmerProfiles
                    .AsNoTracking()
                    .FirstOrDefaultAsync(f => f.UserId == farmerId, ct);

                var isVerified = farmerProfile?.VerificationStatus == "Verified";
                var listingStatus = isVerified ? "Upcoming" : "Hidden";

                using (var updateCmd = new SqlCommand(
                    @"UPDATE seed_stock 
                      SET Quantity = @newQuantity, UpdatedAt = SYSUTCDATETIME() 
                      WHERE Id = @seedStockId",
                    connection, transaction))
                {
                    updateCmd.Parameters.AddWithValue("@newQuantity", newQuantity);
                    updateCmd.Parameters.AddWithValue("@seedStockId", seedStockId);
                    await updateCmd.ExecuteNonQueryAsync(ct);
                }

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

                decimal? estimatedQty = request.QuantityPlanted;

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
                    insertListingCmd.Parameters.AddWithValue("@estimatedQty", (object?)estimatedQty ?? DBNull.Value);
                    insertListingCmd.Parameters.AddWithValue("@status", listingStatus);
                    insertListingCmd.Parameters.AddWithValue("@openForReservation", request.OpenForReservation);

                    listingId = (int?)await insertListingCmd.ExecuteScalarAsync(ct) ?? 0;
                }

                if (listingId == 0)
                    throw new InvalidOperationException("Failed to create listing.");

                var summary = $"Planted {request.QuantityPlanted} {request.Unit} of {cropName} · {variety}. " +
                             $"Seed stock deducted. Batch {batchCode} created with listing {listingCode}.";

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

                return (true, result, null);
            }
            catch (SqlException ex) when (ex.Number == 547)
            {
                transaction.Rollback();
                return (false, null, "Foreign key constraint error. Ensure all referenced records exist.");
            }
            catch (Exception ex)
            {
                transaction.Rollback();
                return (false, null, $"An error occurred while recording planting: {ex.Message}");
            }
            finally
            {
                connection.Close();
            }
        }

        private bool IsValidGrade(string grade)
        {
            return grade == "A" || grade == "B" || grade == "C";
        }

        private async Task<string> GenerateUniqueBatchCodeAsync(SqlConnection connection, SqlTransaction transaction, CancellationToken ct)
        {
            string batchCode;
            int attempts = 0;
            const int maxAttempts = 100;

            do
            {
                var randomSuffix = new Random().Next(1, 10000).ToString("D4");
                batchCode = $"B-{randomSuffix}";

                using var checkCmd = new SqlCommand(
                    "SELECT COUNT(*) FROM planting_batch WHERE BatchCode = @batchCode",
                    connection, transaction);
                checkCmd.Parameters.AddWithValue("@batchCode", batchCode);

                var count = (int)await checkCmd.ExecuteScalarAsync(ct);
                if (count == 0)
                    break;

                attempts++;
            } while (attempts < maxAttempts);

            if (attempts >= maxAttempts)
                throw new InvalidOperationException("Failed to generate unique batch code.");

            return batchCode;
        }

        private async Task<string> GenerateUniqueListingCodeAsync(SqlConnection connection, SqlTransaction transaction, CancellationToken ct)
        {
            string listingCode;
            int attempts = 0;
            const int maxAttempts = 100;

            do
            {
                var randomSuffix = new Random().Next(1, 10000).ToString("D4");
                listingCode = $"L-{randomSuffix}";

                using var checkCmd = new SqlCommand(
                    "SELECT COUNT(*) FROM listing WHERE ListingCode = @listingCode",
                    connection, transaction);
                checkCmd.Parameters.AddWithValue("@listingCode", listingCode);

                var count = (int)await checkCmd.ExecuteScalarAsync(ct);
                if (count == 0)
                    break;

                attempts++;
            } while (attempts < maxAttempts);

            if (attempts >= maxAttempts)
                throw new InvalidOperationException("Failed to generate unique listing code.");

            return listingCode;
        }
    }
}
