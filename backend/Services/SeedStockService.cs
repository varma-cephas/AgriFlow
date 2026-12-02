using backend.Data;
using backend.Data.Entities;
using backend.Models.SeedStock;
using backend.Services.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    public class SeedStockService(AppDbContext db, IConfiguration config, ILogger<SeedStockService> logger) : ISeedStockService
    {
        private const decimal LowStockThreshold = 10m;
        private const int VarietyMaxLength = 80;
        private const int UnitMaxLength = 10;

        public async Task<(bool success, string message, int? resolvedFarmerId, AppActorContext? context)> 
            ResolveActorAsync(int? userId, int? farmerId, CancellationToken ct)
        {
            if (userId is null or <= 0)
                return (false, "A valid user ID is required.", null, null);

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
                if (farmerId is null or <= 0)
                    return (false, "A valid farmer ID is required for agent access.", null, null);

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

            return (false, "Not authorized: user role not supported.", null, null);
        }

        public async Task<(bool success, List<SeedStockItemDto> items)> 
            GetSeedStockAsync(int farmerId, CancellationToken ct)
        {
            var items = await db.SeedStocks
                .AsNoTracking()
                .Where(s => s.FarmerId == farmerId)
                .Include(s => s.Crop)
                .Select(s => new
                {
                    s.Id,
                    s.FarmerId,
                    s.CropId,
                    s.Crop.Name,
                    s.Crop.MaturityDays,
                    s.Variety,
                    s.Supplier,
                    s.Quantity,
                    s.Unit,
                    s.UpdatedAt
                })
                .ToListAsync(ct);

            var seedStockIds = items.Select(s => s.Id).ToList();
            var batchCounts = await db.PlantingBatches
                .AsNoTracking()
                .Where(b => seedStockIds.Contains(b.SeedStockId))
                .GroupBy(b => b.SeedStockId)
                .Select(g => new { SeedStockId = g.Key, Count = g.Count() })
                .ToListAsync(ct);

            var dtos = items.Select(s =>
            {
                var batchCount = batchCounts.FirstOrDefault(b => b.SeedStockId == s.Id)?.Count ?? 0;
                return new SeedStockItemDto(
                    Id: s.Id,
                    FarmerId: s.FarmerId,
                    CropId: s.CropId,
                    CropName: s.Name,
                    Variety: s.Variety,
                    Supplier: s.Supplier,
                    Quantity: s.Quantity,
                    Unit: s.Unit,
                    LastUpdated: s.UpdatedAt.ToString("yyyy-MM-dd HH:mm:ss"),
                    BatchesCount: batchCount,
                    LowStock: s.Quantity <= LowStockThreshold,
                    MaturityDays: s.MaturityDays
                );
            }).ToList();

            return (true, dtos);
        }

        public async Task<(bool success, SeedStockItemDto? item)> 
            GetSeedStockByIdAsync(int id, int farmerId, CancellationToken ct)
        {
            var item = await db.SeedStocks
                .AsNoTracking()
                .Where(s => s.Id == id && s.FarmerId == farmerId)
                .Include(s => s.Crop)
                .FirstOrDefaultAsync(ct);

            if (item is null)
                return (false, null);

            var batchCount = await db.PlantingBatches
                .AsNoTracking()
                .CountAsync(b => b.SeedStockId == id, ct);

            var dto = new SeedStockItemDto(
                Id: item.Id,
                FarmerId: item.FarmerId,
                CropId: item.CropId,
                CropName: item.Crop.Name,
                Variety: item.Variety,
                Supplier: item.Supplier,
                Quantity: item.Quantity,
                Unit: item.Unit,
                LastUpdated: item.UpdatedAt.ToString("yyyy-MM-dd HH:mm:ss"),
                BatchesCount: batchCount,
                    LowStock: item.Quantity <= LowStockThreshold,
                    MaturityDays: item.Crop.MaturityDays
            );

            return (true, dto);
        }

        public async Task<(bool success, string message, SeedStockItemDto? item)> 
            CreateSeedStockAsync(int farmerId, int userId, string userRole, CreateSeedStockRequest req, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(req.Variety))
                return (false, "Variety is required.", null);

            if (req.Quantity < 0)
                return (false, "Quantity must be greater than or equal to 0.", null);

            var lengthError = ValidateLengths(req.Variety, req.Unit);
            if (lengthError is not null)
                return (false, lengthError, null);

            int cropId;
            if (req.CropId.HasValue)
            {
                cropId = req.CropId.Value;
                var cropExists = await db.Crops
                    .AsNoTracking()
                    .AnyAsync(c => c.Id == cropId, ct);

                if (!cropExists)
                    return (false, "Crop not found.", null);
            }
            else if (!string.IsNullOrWhiteSpace(req.CropName))
            {
                var crop = await db.Crops
                    .AsNoTracking()
                    .FirstOrDefaultAsync(c => c.Name == req.CropName, ct);

                if (crop is null)
                    return (false, "Crop not found.", null);

                cropId = crop.Id;
            }
            else
            {
                return (false, "Either CropId or CropName must be provided.", null);
            }

            var variety = req.Variety.Trim();
            var unit = req.Unit?.Trim() ?? "kg";
            var supplier = req.Supplier?.Trim();

            var existingDuplicate = await db.SeedStocks
                .AsNoTracking()
                .AnyAsync(s => s.FarmerId == farmerId && s.CropId == cropId && s.Variety == variety, ct);

            if (existingDuplicate)
                return (false, "A seed stock with this farmer, crop, and variety combination already exists.", null);

            var connString = config.GetConnectionString("DefaultConnection");
            using var connection = new SqlConnection(connString);
            await connection.OpenAsync(ct);

            using var transaction = connection.BeginTransaction();
            try
            {
                var now = DateTime.UtcNow;

                var insertSeedStockCmd = connection.CreateCommand();
                insertSeedStockCmd.Transaction = transaction;
                insertSeedStockCmd.CommandText = @"
                    INSERT INTO seed_stock (FarmerId, CropId, Variety, Supplier, Quantity, Unit, CreatedAt, UpdatedAt)
                    VALUES (@FarmerId, @CropId, @Variety, @Supplier, @Quantity, @Unit, @CreatedAt, @UpdatedAt);
                    SELECT CAST(SCOPE_IDENTITY() as int);";

                insertSeedStockCmd.Parameters.AddWithValue("@FarmerId", farmerId);
                insertSeedStockCmd.Parameters.AddWithValue("@CropId", cropId);
                insertSeedStockCmd.Parameters.AddWithValue("@Variety", variety);
                insertSeedStockCmd.Parameters.AddWithValue("@Supplier", (object?)supplier ?? DBNull.Value);
                insertSeedStockCmd.Parameters.AddWithValue("@Quantity", req.Quantity);
                insertSeedStockCmd.Parameters.AddWithValue("@Unit", unit);
                insertSeedStockCmd.Parameters.AddWithValue("@CreatedAt", now);
                insertSeedStockCmd.Parameters.AddWithValue("@UpdatedAt", now);

                var newId = (int)await insertSeedStockCmd.ExecuteScalarAsync(ct)!;

                var summary = $"Created seed stock: Crop={cropId}, Variety={variety}, Quantity={req.Quantity} {unit}";
                var onBehalfOfFarmerId = userRole == "Agent" ? (int?)farmerId : null;

                var insertAuditCmd = connection.CreateCommand();
                insertAuditCmd.Transaction = transaction;
                insertAuditCmd.CommandText = @"
                    INSERT INTO audit_log (At, ActorUserId, OnBehalfOfFarmerId, Entity, EntityId, Action, Summary, Result)
                    VALUES (@At, @ActorUserId, @OnBehalfOfFarmerId, @Entity, @EntityId, @Action, @Summary, @Result);";

                insertAuditCmd.Parameters.AddWithValue("@At", now);
                insertAuditCmd.Parameters.AddWithValue("@ActorUserId", userId);
                insertAuditCmd.Parameters.AddWithValue("@OnBehalfOfFarmerId", (object?)onBehalfOfFarmerId ?? DBNull.Value);
                insertAuditCmd.Parameters.AddWithValue("@Entity", "SeedStock");
                insertAuditCmd.Parameters.AddWithValue("@EntityId", newId.ToString());
                insertAuditCmd.Parameters.AddWithValue("@Action", "Created seed stock");
                insertAuditCmd.Parameters.AddWithValue("@Summary", summary);
                insertAuditCmd.Parameters.AddWithValue("@Result", "Success");

                await insertAuditCmd.ExecuteNonQueryAsync(ct);

                transaction.Commit();

                var crop = await db.Crops
                    .AsNoTracking()
                    .Where(c => c.Id == cropId)
                    .Select(c => new { c.Name, c.MaturityDays })
                    .FirstOrDefaultAsync(ct);

                var dto = new SeedStockItemDto(
                    Id: newId,
                    FarmerId: farmerId,
                    CropId: cropId,
                    CropName: crop?.Name ?? string.Empty,
                    Variety: variety,
                    Supplier: supplier,
                    Quantity: req.Quantity,
                    Unit: unit,
                    LastUpdated: now.ToString("yyyy-MM-dd HH:mm:ss"),
                    BatchesCount: 0,
                    LowStock: req.Quantity <= LowStockThreshold,
                    MaturityDays: crop?.MaturityDays ?? 0
                );

                return (true, string.Empty, dto);
            }
            catch (Exception ex)
            {
                transaction.Rollback();
                logger.LogError(ex, "Failed to create seed stock for farmer {FarmerId}", farmerId);
                return (false, "Seed stock could not be saved. Please try again.", null);
            }
            finally
            {
                connection.Close();
            }
        }

        public async Task<(bool success, string message, SeedStockItemDto? item)> 
            UpdateSeedStockAsync(int id, int farmerId, int userId, string userRole, UpdateSeedStockRequest req, CancellationToken ct)
        {
            var existingItem = await db.SeedStocks
                .AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == id && s.FarmerId == farmerId, ct);

            if (existingItem is null)
                return (false, "Seed stock not found.", null);

            if (string.IsNullOrWhiteSpace(req.Variety))
                return (false, "Variety is required.", null);

            if (req.Quantity < 0)
                return (false, "Quantity must be greater than or equal to 0.", null);

            var lengthError = ValidateLengths(req.Variety, req.Unit);
            if (lengthError is not null)
                return (false, lengthError, null);

            int cropId;
            if (req.CropId.HasValue)
            {
                cropId = req.CropId.Value;
                var cropExists = await db.Crops
                    .AsNoTracking()
                    .AnyAsync(c => c.Id == cropId, ct);

                if (!cropExists)
                    return (false, "Crop not found.", null);
            }
            else if (!string.IsNullOrWhiteSpace(req.CropName))
            {
                var crop = await db.Crops
                    .AsNoTracking()
                    .FirstOrDefaultAsync(c => c.Name == req.CropName, ct);

                if (crop is null)
                    return (false, "Crop not found.", null);

                cropId = crop.Id;
            }
            else
            {
                cropId = existingItem.CropId;
            }

            var variety = req.Variety.Trim();
            var unit = req.Unit?.Trim() ?? "kg";
            var supplier = req.Supplier?.Trim();

            if (cropId != existingItem.CropId || variety != existingItem.Variety)
            {
                var duplicateExists = await db.SeedStocks
                    .AsNoTracking()
                    .AnyAsync(s => s.Id != id && s.FarmerId == farmerId && s.CropId == cropId && s.Variety == variety, ct);

                if (duplicateExists)
                    return (false, "A seed stock with this farmer, crop, and variety combination already exists.", null);
            }

            var connString = config.GetConnectionString("DefaultConnection");
            using var connection = new SqlConnection(connString);
            await connection.OpenAsync(ct);

            using var transaction = connection.BeginTransaction();
            try
            {
                var now = DateTime.UtcNow;

                var updateCmd = connection.CreateCommand();
                updateCmd.Transaction = transaction;
                updateCmd.CommandText = @"
                    UPDATE seed_stock 
                    SET CropId = @CropId, Variety = @Variety, Supplier = @Supplier, Quantity = @Quantity, Unit = @Unit, UpdatedAt = @UpdatedAt
                    WHERE Id = @Id;";

                updateCmd.Parameters.AddWithValue("@Id", id);
                updateCmd.Parameters.AddWithValue("@CropId", cropId);
                updateCmd.Parameters.AddWithValue("@Variety", variety);
                updateCmd.Parameters.AddWithValue("@Supplier", (object?)supplier ?? DBNull.Value);
                updateCmd.Parameters.AddWithValue("@Quantity", req.Quantity);
                updateCmd.Parameters.AddWithValue("@Unit", unit);
                updateCmd.Parameters.AddWithValue("@UpdatedAt", now);

                await updateCmd.ExecuteNonQueryAsync(ct);

                var summary = $"Updated seed stock from Quantity={existingItem.Quantity} to {req.Quantity}";
                var onBehalfOfFarmerId = userRole == "Agent" ? (int?)farmerId : null;

                var insertAuditCmd = connection.CreateCommand();
                insertAuditCmd.Transaction = transaction;
                insertAuditCmd.CommandText = @"
                    INSERT INTO audit_log (At, ActorUserId, OnBehalfOfFarmerId, Entity, EntityId, Action, Summary, Result)
                    VALUES (@At, @ActorUserId, @OnBehalfOfFarmerId, @Entity, @EntityId, @Action, @Summary, @Result);";

                insertAuditCmd.Parameters.AddWithValue("@At", now);
                insertAuditCmd.Parameters.AddWithValue("@ActorUserId", userId);
                insertAuditCmd.Parameters.AddWithValue("@OnBehalfOfFarmerId", (object?)onBehalfOfFarmerId ?? DBNull.Value);
                insertAuditCmd.Parameters.AddWithValue("@Entity", "SeedStock");
                insertAuditCmd.Parameters.AddWithValue("@EntityId", id.ToString());
                insertAuditCmd.Parameters.AddWithValue("@Action", "Updated seed stock");
                insertAuditCmd.Parameters.AddWithValue("@Summary", summary);
                insertAuditCmd.Parameters.AddWithValue("@Result", "Success");

                await insertAuditCmd.ExecuteNonQueryAsync(ct);

                transaction.Commit();

                var crop = await db.Crops
                    .AsNoTracking()
                    .Where(c => c.Id == cropId)
                    .Select(c => new { c.Name, c.MaturityDays })
                    .FirstOrDefaultAsync(ct);

                var batchCount = await db.PlantingBatches
                    .AsNoTracking()
                    .CountAsync(b => b.SeedStockId == id, ct);

                var dto = new SeedStockItemDto(
                    Id: id,
                    FarmerId: farmerId,
                    CropId: cropId,
                    CropName: crop?.Name ?? string.Empty,
                    Variety: variety,
                    Supplier: supplier,
                    Quantity: req.Quantity,
                    Unit: unit,
                    LastUpdated: now.ToString("yyyy-MM-dd HH:mm:ss"),
                    BatchesCount: batchCount,
                    LowStock: req.Quantity <= LowStockThreshold,
                    MaturityDays: crop?.MaturityDays ?? 0
                );

                return (true, string.Empty, dto);
            }
            catch (Exception ex)
            {
                transaction.Rollback();
                logger.LogError(ex, "Failed to update seed stock {SeedStockId} for farmer {FarmerId}", id, farmerId);
                return (false, "Seed stock could not be saved. Please try again.", null);
            }
            finally
            {
                connection.Close();
            }
        }

        public async Task<(bool success, string message, int? batchesCount)> 
            DeleteSeedStockAsync(int id, int farmerId, int userId, string userRole, CancellationToken ct)
        {
            var existingItem = await db.SeedStocks
                .AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == id && s.FarmerId == farmerId, ct);

            if (existingItem is null)
                return (false, "Seed stock not found.", null);

            var batchCount = await db.PlantingBatches
                .AsNoTracking()
                .CountAsync(b => b.SeedStockId == id, ct);

            if (batchCount > 0)
            {
                return (false, $"This seed stock is used by {batchCount} planting batch(es) and can't be deleted.", batchCount);
            }

            var connString = config.GetConnectionString("DefaultConnection");
            using var connection = new SqlConnection(connString);
            await connection.OpenAsync(ct);

            using var transaction = connection.BeginTransaction();
            try
            {
                var now = DateTime.UtcNow;

                var deleteSeedStockCmd = connection.CreateCommand();
                deleteSeedStockCmd.Transaction = transaction;
                deleteSeedStockCmd.CommandText = "DELETE FROM seed_stock WHERE Id = @Id AND FarmerId = @FarmerId;";
                deleteSeedStockCmd.Parameters.AddWithValue("@Id", id);
                deleteSeedStockCmd.Parameters.AddWithValue("@FarmerId", farmerId);

                var affectedRows = await deleteSeedStockCmd.ExecuteNonQueryAsync(ct);
                if (affectedRows != 1)
                {
                    transaction.Rollback();
                    return (false, "Seed stock not found.", null);
                }

                var cropName = await db.Crops
                    .AsNoTracking()
                    .Where(c => c.Id == existingItem.CropId)
                    .Select(c => c.Name)
                    .FirstOrDefaultAsync(ct) ?? existingItem.CropId.ToString();

                var summary = $"Deleted seed stock: Crop={cropName}, Variety={existingItem.Variety}, Quantity={existingItem.Quantity} {existingItem.Unit}";
                var onBehalfOfFarmerId = userRole == "Agent" ? (int?)farmerId : null;

                var insertAuditCmd = connection.CreateCommand();
                insertAuditCmd.Transaction = transaction;
                insertAuditCmd.CommandText = @"
                    INSERT INTO audit_log (At, ActorUserId, OnBehalfOfFarmerId, Entity, EntityId, Action, Summary, Result)
                    VALUES (@At, @ActorUserId, @OnBehalfOfFarmerId, @Entity, @EntityId, @Action, @Summary, @Result);";

                insertAuditCmd.Parameters.AddWithValue("@At", now);
                insertAuditCmd.Parameters.AddWithValue("@ActorUserId", userId);
                insertAuditCmd.Parameters.AddWithValue("@OnBehalfOfFarmerId", (object?)onBehalfOfFarmerId ?? DBNull.Value);
                insertAuditCmd.Parameters.AddWithValue("@Entity", "SeedStock");
                insertAuditCmd.Parameters.AddWithValue("@EntityId", id.ToString());
                insertAuditCmd.Parameters.AddWithValue("@Action", "Deleted seed stock");
                insertAuditCmd.Parameters.AddWithValue("@Summary", summary);
                insertAuditCmd.Parameters.AddWithValue("@Result", "Success");

                await insertAuditCmd.ExecuteNonQueryAsync(ct);

                transaction.Commit();

                return (true, "Seed stock deleted successfully.", null);
            }
            catch (SqlException sqlEx)
            {
                transaction.Rollback();
                if (sqlEx.Number == 547)
                {
                    var actualBatchCount = await db.PlantingBatches
                        .AsNoTracking()
                        .CountAsync(b => b.SeedStockId == id, ct);

                    if (actualBatchCount > 0)
                    {
                        return (false, $"This seed stock is used by {actualBatchCount} planting batch(es) and can't be deleted.", actualBatchCount);
                    }

                    return (false, "This seed stock can't be deleted.", 0);
                }
                logger.LogError(sqlEx, "Failed to delete seed stock {SeedStockId} for farmer {FarmerId}", id, farmerId);
                return (false, "Error deleting seed stock.", null);
            }
            catch (Exception ex)
            {
                transaction.Rollback();
                logger.LogError(ex, "Failed to delete seed stock {SeedStockId} for farmer {FarmerId}", id, farmerId);
                return (false, "Error deleting seed stock.", null);
            }
            finally
            {
                connection.Close();
            }
        }

        private static string? ValidateLengths(string variety, string? unit)
        {
            if (variety.Trim().Length > VarietyMaxLength)
                return $"Variety must be {VarietyMaxLength} characters or fewer.";

            if (unit is not null && unit.Trim().Length > UnitMaxLength)
                return $"Unit must be {UnitMaxLength} characters or fewer.";

            return null;
        }

        public async Task<LowStockSummaryDto> GetLowStockSummaryAsync(int farmerId, CancellationToken ct)
        {
            var items = await db.SeedStocks
                .AsNoTracking()
                .Where(s => s.FarmerId == farmerId && s.Quantity <= LowStockThreshold)
                .Include(s => s.Crop)
                .Join(
                    db.FarmerProfiles.AsNoTracking(),
                    s => s.FarmerId,
                    f => f.UserId,
                    (s, f) => new { SeedStock = s, Farmer = f }
                )
                .Join(
                    db.Users.AsNoTracking(),
                    sf => sf.Farmer.UserId,
                    u => u.Id,
                    (sf, u) => new { sf.SeedStock, sf.Farmer, User = u }
                )
                .Select(x => new LowStockItemDto(
                    SeedStockId: x.SeedStock.Id,
                    FarmerId: x.SeedStock.FarmerId,
                    FarmerName: x.User.FullName,
                    CropName: x.SeedStock.Crop.Name,
                    Variety: x.SeedStock.Variety,
                    Quantity: x.SeedStock.Quantity,
                    Unit: x.SeedStock.Unit
                ))
                .ToListAsync(ct);

            return new LowStockSummaryDto(
                LowStockCount: items.Count,
                Items: items
            );
        }
    }
}
