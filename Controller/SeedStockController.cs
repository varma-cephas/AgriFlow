using System.Globalization;
using AgriFlow_v2.Model.SeedStock;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace AgriFlow_v2.Controller
{
    [ApiController]
    [Route("api/seed-stock")]
    public sealed class SeedStockController : ControllerBase
    {
        private readonly IConfiguration _configuration;

        public SeedStockController(IConfiguration configuration)
        {
            _configuration = configuration;
        }

        [HttpGet]
        public async Task<ActionResult<List<SeedStockResponse>>> GetAll(
            [FromQuery] int? userId,
            [FromQuery] int? farmerId,
            CancellationToken cancellationToken)
        {
            var resolved = await ResolveActorAsync(userId, farmerId, cancellationToken);
            if (resolved.Error is not null)
            {
                return resolved.Error;
            }

            await using var connection = CreateConnection();
            await connection.OpenAsync(cancellationToken);

            const string sql = @"
                SELECT ss.Id, ss.FarmerId, ss.CropId, c.Name AS CropName,
                       ss.Variety, ss.Supplier, ss.Quantity, ss.Unit, ss.UpdatedAt,
                       (SELECT COUNT(*) FROM planting_batch pb WHERE pb.SeedStockId = ss.Id) AS BatchesCount
                FROM seed_stock ss
                INNER JOIN crop c ON c.Id = ss.CropId
                WHERE ss.FarmerId = @FarmerId
                ORDER BY ss.Id DESC;";

            await using var command = new SqlCommand(sql, connection);
            command.Parameters.AddWithValue("@FarmerId", resolved.Actor!.FarmerId);

            var items = new List<SeedStockResponse>();
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                items.Add(ReadResponse(reader));
            }

            return Ok(items);
        }

        [HttpGet("{id:int}")]
        public async Task<ActionResult<SeedStockResponse>> GetById(
            int id,
            [FromQuery] int? userId,
            [FromQuery] int? farmerId,
            CancellationToken cancellationToken)
        {
            if (id <= 0)
            {
                return BadRequest("A valid seed stock id is required.");
            }

            var resolved = await ResolveActorAsync(userId, farmerId, cancellationToken);
            if (resolved.Error is not null)
            {
                return resolved.Error;
            }

            await using var connection = CreateConnection();
            await connection.OpenAsync(cancellationToken);

            var item = await GetSeedStockAsync(connection, null, id, resolved.Actor!.FarmerId, cancellationToken);
            if (item is null)
            {
                return NotFound();
            }

            return Ok(item);
        }

        [HttpPost]
        public async Task<ActionResult<SeedStockResponse>> Create(
            [FromQuery] int? userId,
            [FromQuery] int? farmerId,
            [FromBody] SeedStockRequest request,
            CancellationToken cancellationToken)
        {
            var resolved = await ResolveActorAsync(userId, farmerId, cancellationToken);
            if (resolved.Error is not null)
            {
                return resolved.Error;
            }

            var validation = ValidateRequest(request, requireQuantity: true);
            if (validation.Error is not null)
            {
                return validation.Error;
            }

            await using var connection = CreateConnection();
            await connection.OpenAsync(cancellationToken);

            var crop = await ResolveCropAsync(connection, null, request, cancellationToken);
            if (crop.Error is not null)
            {
                return crop.Error;
            }

            await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(cancellationToken);
            try
            {
                const string duplicateSql = @"
                    SELECT COUNT(1)
                    FROM seed_stock
                    WHERE FarmerId = @FarmerId AND CropId = @CropId AND Variety = @Variety;";

                await using (var duplicateCommand = new SqlCommand(duplicateSql, connection, transaction))
                {
                    duplicateCommand.Parameters.AddWithValue("@FarmerId", resolved.Actor!.FarmerId);
                    duplicateCommand.Parameters.AddWithValue("@CropId", crop.Crop!.Id);
                    duplicateCommand.Parameters.AddWithValue("@Variety", validation.Variety);
                    if ((int)(await duplicateCommand.ExecuteScalarAsync(cancellationToken))! > 0)
                    {
                        return Conflict("A seed stock item already exists for this farmer, crop, and variety.");
                    }
                }

                const string insertSql = @"
                    INSERT INTO seed_stock
                        (FarmerId, CropId, Variety, Supplier, Quantity, Unit, CreatedAt, UpdatedAt)
                    OUTPUT INSERTED.Id
                    VALUES
                        (@FarmerId, @CropId, @Variety, @Supplier, @Quantity, @Unit,
                         SYSUTCDATETIME(), SYSUTCDATETIME());";

                int newId;
                await using (var insertCommand = new SqlCommand(insertSql, connection, transaction))
                {
                    insertCommand.Parameters.AddWithValue("@FarmerId", resolved.Actor!.FarmerId);
                    insertCommand.Parameters.AddWithValue("@CropId", crop.Crop!.Id);
                    insertCommand.Parameters.AddWithValue("@Variety", validation.Variety);
                    insertCommand.Parameters.AddWithValue("@Supplier", (object?)validation.Supplier ?? DBNull.Value);
                    insertCommand.Parameters.AddWithValue("@Quantity", validation.Quantity);
                    insertCommand.Parameters.AddWithValue("@Unit", validation.Unit);
                    newId = (int)(await insertCommand.ExecuteScalarAsync(cancellationToken))!;
                }

                const string auditSql = @"
                    INSERT INTO audit_log
                        (At, ActorUserId, OnBehalfOfFarmerId, Entity, EntityId, Action, Summary, Result)
                    VALUES
                        (SYSUTCDATETIME(), @ActorUserId, @OnBehalfOfFarmerId,
                         'SeedStock', @EntityId, 'Created seed stock', @Summary, 'Success');";

                await using (var auditCommand = new SqlCommand(auditSql, connection, transaction))
                {
                    auditCommand.Parameters.AddWithValue("@ActorUserId", resolved.Actor!.Id);
                    auditCommand.Parameters.AddWithValue("@OnBehalfOfFarmerId",
                        resolved.Actor.Role == "Agent" ? resolved.Actor.FarmerId : (object)DBNull.Value);
                    auditCommand.Parameters.AddWithValue("@EntityId", newId.ToString(CultureInfo.InvariantCulture));
                    auditCommand.Parameters.AddWithValue("@Summary",
                        $"{crop.Crop.Name} Â· {validation.Variety}: {validation.Quantity.ToString("0.00", CultureInfo.InvariantCulture)} {validation.Unit}");
                    await auditCommand.ExecuteNonQueryAsync(cancellationToken);
                }

                await transaction.CommitAsync(cancellationToken);

                var created = await GetSeedStockAsync(connection, null, newId, resolved.Actor!.FarmerId, cancellationToken);
                if (created is null)
                {
                    return StatusCode(StatusCodes.Status500InternalServerError,
                        "The seed stock item was created but could not be loaded.");
                }

                return CreatedAtAction(nameof(GetById), new { id = newId }, created);
            }
            catch (SqlException ex) when (ex.Number is 2601 or 2627)
            {
                await transaction.RollbackAsync(cancellationToken);
                return Conflict("A seed stock item already exists for this farmer, crop, and variety.");
            }
            catch
            {
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }
        }

        [HttpPut("{id:int}")]
        public async Task<ActionResult<SeedStockResponse>> Update(
            int id,
            [FromQuery] int? userId,
            [FromQuery] int? farmerId,
            [FromBody] SeedStockRequest request,
            CancellationToken cancellationToken)
        {
            if (id <= 0)
            {
                return BadRequest("A valid seed stock id is required.");
            }

            var resolved = await ResolveActorAsync(userId, farmerId, cancellationToken);
            if (resolved.Error is not null)
            {
                return resolved.Error;
            }

            var validation = ValidateRequest(request, requireQuantity: true);
            if (validation.Error is not null)
            {
                return validation.Error;
            }

            await using var connection = CreateConnection();
            await connection.OpenAsync(cancellationToken);

            await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(cancellationToken);
            try
            {
                var existing = await GetSeedStockAsync(connection, transaction, id, resolved.Actor!.FarmerId, cancellationToken);
                if (existing is null)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return NotFound();
                }

                var crop = await ResolveCropAsync(connection, transaction, request, cancellationToken);
                if (crop.Error is not null)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return crop.Error;
                }

                const string duplicateSql = @"
                    SELECT COUNT(1)
                    FROM seed_stock
                    WHERE FarmerId = @FarmerId AND CropId = @CropId AND Variety = @Variety
                      AND Id <> @Id;";

                await using (var duplicateCommand = new SqlCommand(duplicateSql, connection, transaction))
                {
                    duplicateCommand.Parameters.AddWithValue("@FarmerId", resolved.Actor!.FarmerId);
                    duplicateCommand.Parameters.AddWithValue("@CropId", crop.Crop!.Id);
                    duplicateCommand.Parameters.AddWithValue("@Variety", validation.Variety);
                    duplicateCommand.Parameters.AddWithValue("@Id", id);
                    if ((int)(await duplicateCommand.ExecuteScalarAsync(cancellationToken))! > 0)
                    {
                        await transaction.RollbackAsync(cancellationToken);
                        return Conflict("A seed stock item already exists for this farmer, crop, and variety.");
                    }
                }

                const string updateSql = @"
                    UPDATE seed_stock
                    SET CropId = @CropId,
                        Variety = @Variety,
                        Supplier = @Supplier,
                        Quantity = @Quantity,
                        Unit = @Unit,
                        UpdatedAt = SYSUTCDATETIME()
                    WHERE Id = @Id AND FarmerId = @FarmerId;";

                await using (var updateCommand = new SqlCommand(updateSql, connection, transaction))
                {
                    updateCommand.Parameters.AddWithValue("@CropId", crop.Crop!.Id);
                    updateCommand.Parameters.AddWithValue("@Variety", validation.Variety);
                    updateCommand.Parameters.AddWithValue("@Supplier", (object?)validation.Supplier ?? DBNull.Value);
                    updateCommand.Parameters.AddWithValue("@Quantity", validation.Quantity);
                    updateCommand.Parameters.AddWithValue("@Unit", validation.Unit);
                    updateCommand.Parameters.AddWithValue("@Id", id);
                    updateCommand.Parameters.AddWithValue("@FarmerId", resolved.Actor!.FarmerId);
                    await updateCommand.ExecuteNonQueryAsync(cancellationToken);
                }

                const string auditSql = @"
                    INSERT INTO audit_log
                        (At, ActorUserId, OnBehalfOfFarmerId, Entity, EntityId, Action, Summary, Result)
                    VALUES
                        (SYSUTCDATETIME(), @ActorUserId, @OnBehalfOfFarmerId,
                         'SeedStock', @EntityId, 'Updated seed stock', @Summary, 'Success');";

                await using (var auditCommand = new SqlCommand(auditSql, connection, transaction))
                {
                    auditCommand.Parameters.AddWithValue("@ActorUserId", resolved.Actor!.Id);
                    auditCommand.Parameters.AddWithValue("@OnBehalfOfFarmerId",
                        resolved.Actor.Role == "Agent" ? resolved.Actor.FarmerId : (object)DBNull.Value);
                    auditCommand.Parameters.AddWithValue("@EntityId", id.ToString(CultureInfo.InvariantCulture));
                    auditCommand.Parameters.AddWithValue("@Summary",
                        $"{existing.CropName} Â· {existing.Variety}: quantity {existing.Quantity.ToString("0.00", CultureInfo.InvariantCulture)} {existing.Unit} -> {validation.Quantity.ToString("0.00", CultureInfo.InvariantCulture)} {validation.Unit}");
                    await auditCommand.ExecuteNonQueryAsync(cancellationToken);
                }

                await transaction.CommitAsync(cancellationToken);

                var updated = await GetSeedStockAsync(connection, null, id, resolved.Actor!.FarmerId, cancellationToken);
                if (updated is null)
                {
                    return StatusCode(StatusCodes.Status500InternalServerError,
                        "The seed stock item was updated but could not be loaded.");
                }

                return Ok(updated);
            }
            catch (SqlException ex) when (ex.Number is 2601 or 2627)
            {
                await transaction.RollbackAsync(cancellationToken);
                return Conflict("A seed stock item already exists for this farmer, crop, and variety.");
            }
            catch
            {
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }
        }

<<<<<<< HEAD
=======
        [HttpDelete("{id:int}")]
        public async Task<ActionResult<SeedStockDeleteResponse>> Delete(
            int id,
            [FromQuery] int? userId,
            [FromQuery] int? farmerId,
            CancellationToken cancellationToken)
        {
            if (id <= 0)
            {
                return BadRequest("A valid seed stock id is required.");
            }

            var resolved = await ResolveActorAsync(userId, farmerId, cancellationToken);
            if (resolved.Error is not null)
            {
                return resolved.Error;
            }

            await using var connection = CreateConnection();
            await connection.OpenAsync(cancellationToken);

            await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(cancellationToken);
            try
            {
                var existing = await GetSeedStockAsync(connection, transaction, id, resolved.Actor!.FarmerId, cancellationToken);
                if (existing is null)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return NotFound();
                }

                const string countSql = "SELECT COUNT(1) FROM planting_batch WHERE SeedStockId = @Id;";
                int batchesCount;
                await using (var countCommand = new SqlCommand(countSql, connection, transaction))
                {
                    countCommand.Parameters.AddWithValue("@Id", id);
                    batchesCount = (int)(await countCommand.ExecuteScalarAsync(cancellationToken))!;
                }

                if (batchesCount > 0)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return Conflict(new SeedStockDeleteConflict
                    {
                        Message = $"This seed stock is used by {batchesCount} planting batch(es) and can't be deleted.",
                        BatchesCount = batchesCount
                    });
                }

                const string deleteSql = "DELETE FROM seed_stock WHERE Id = @Id AND FarmerId = @FarmerId;";
                await using (var deleteCommand = new SqlCommand(deleteSql, connection, transaction))
                {
                    deleteCommand.Parameters.AddWithValue("@Id", id);
                    deleteCommand.Parameters.AddWithValue("@FarmerId", resolved.Actor!.FarmerId);
                    var affectedRows = await deleteCommand.ExecuteNonQueryAsync(cancellationToken);
                    if (affectedRows != 1)
                    {
                        await transaction.RollbackAsync(cancellationToken);
                        return NotFound();
                    }
                }

                const string auditSql = @"
                    INSERT INTO audit_log
                        (At, ActorUserId, OnBehalfOfFarmerId, Entity, EntityId, Action, Summary, Result)
                    VALUES
                        (SYSUTCDATETIME(), @ActorUserId, @OnBehalfOfFarmerId,
                         'SeedStock', @EntityId, 'Deleted seed stock', @Summary, 'Success');";

                await using (var auditCommand = new SqlCommand(auditSql, connection, transaction))
                {
                    auditCommand.Parameters.AddWithValue("@ActorUserId", resolved.Actor!.Id);
                    auditCommand.Parameters.AddWithValue("@OnBehalfOfFarmerId",
                        resolved.Actor.Role == "Agent" ? resolved.Actor.FarmerId : (object)DBNull.Value);
                    auditCommand.Parameters.AddWithValue("@EntityId", id.ToString(CultureInfo.InvariantCulture));
                    auditCommand.Parameters.AddWithValue("@Summary",
                        $"{existing.CropName} · {existing.Variety}: {existing.Quantity.ToString("0.00", CultureInfo.InvariantCulture)} {existing.Unit}");
                    await auditCommand.ExecuteNonQueryAsync(cancellationToken);
                }

                await transaction.CommitAsync(cancellationToken);

                return Ok(new SeedStockDeleteResponse
                {
                    Id = id,
                    Message = "Seed stock deleted successfully."
                });
            }
            catch (SqlException ex) when (ex.Number == 547)
            {
                await transaction.RollbackAsync(cancellationToken);

                var actualCount = await CountPlantingBatchesAsync(connection, id, cancellationToken);

                return Conflict(new SeedStockDeleteConflict
                {
                    Message = actualCount > 0
                        ? $"This seed stock is used by {actualCount} planting batch(es) and can't be deleted."
                        : "This seed stock can't be deleted.",
                    BatchesCount = actualCount
                });
            }
            catch
            {
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }
        }

        private async Task<int> CountPlantingBatchesAsync(
            SqlConnection connection,
            int seedStockId,
            CancellationToken cancellationToken)
        {
            const string sql = "SELECT COUNT(1) FROM planting_batch WHERE SeedStockId = @Id;";
            await using var command = new SqlCommand(sql, connection);
            command.Parameters.AddWithValue("@Id", seedStockId);
            return (int)(await command.ExecuteScalarAsync(cancellationToken))!;
        }

>>>>>>> 5ce7518 (FT(AGRI-15): add SeedStockController endpoints and DTOs)
        private SqlConnection CreateConnection()
        {
            var connectionString = _configuration.GetConnectionString("DefaultConnection");
            if (string.IsNullOrWhiteSpace(connectionString))
            {
                throw new InvalidOperationException("The DefaultConnection connection string is not configured.");
            }

            return new SqlConnection(connectionString);
        }

        private async Task<(ActionResult? Error, ActorContext? Actor)> ResolveActorAsync(
            int? userId,
            int? farmerId,
            CancellationToken cancellationToken)
        {
            if (userId is null or <= 0)
            {
                return (new BadRequestObjectResult("A valid userId is required."), null);
            }

            await using var connection = CreateConnection();
            await connection.OpenAsync(cancellationToken);

            const string userSql = "SELECT Id, Role, IsActive FROM app_user WHERE Id = @UserId;";
            await using var userCommand = new SqlCommand(userSql, connection);
            userCommand.Parameters.AddWithValue("@UserId", userId.Value);

            await using var reader = await userCommand.ExecuteReaderAsync(cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
            {
                return (new NotFoundObjectResult("The user was not found or is inactive."), null);
            }

            var id = reader.GetInt32(reader.GetOrdinal("Id"));
            var role = reader.GetString(reader.GetOrdinal("Role"));
            var isActive = reader.GetBoolean(reader.GetOrdinal("IsActive"));
            await reader.DisposeAsync();

            if (!isActive)
            {
                return (new NotFoundObjectResult("The user was not found or is inactive."), null);
            }

            if (role == "Farmer")
            {
                return (null, new ActorContext(id, role, id));
            }

            if (role == "Agent")
            {
                if (farmerId is null or <= 0)
                {
                    return (new BadRequestObjectResult("A valid farmerId is required for an agent."), null);
                }

                const string profileSql = "SELECT COUNT(1) FROM farmer_profile WHERE UserId = @FarmerId;";
                await using (var profileCommand = new SqlCommand(profileSql, connection))
                {
                    profileCommand.Parameters.AddWithValue("@FarmerId", farmerId.Value);
                    if ((int)(await profileCommand.ExecuteScalarAsync(cancellationToken))! == 0)
                    {
                        return (new NotFoundObjectResult("The farmer profile was not found."), null);
                    }
                }

                const string assignmentSql = @"
                    SELECT COUNT(1)
                    FROM agent_farmer_assignment
                    WHERE AgentId = @AgentId AND FarmerId = @FarmerId;";
                await using (var assignmentCommand = new SqlCommand(assignmentSql, connection))
                {
                    assignmentCommand.Parameters.AddWithValue("@AgentId", id);
                    assignmentCommand.Parameters.AddWithValue("@FarmerId", farmerId.Value);
                    if ((int)(await assignmentCommand.ExecuteScalarAsync(cancellationToken))! == 0)
                    {
                        return (new ObjectResult("The agent is not assigned to this farmer.")
                        {
                            StatusCode = StatusCodes.Status403Forbidden
                        }, null);
                    }
                }

                return (null, new ActorContext(id, role, farmerId.Value));
            }

            return (new ObjectResult("Only farmers and agents can access seed stock.")
            {
                StatusCode = StatusCodes.Status403Forbidden
            }, null);
        }

        private async Task<(ActionResult? Error, CropContext? Crop)> ResolveCropAsync(
            SqlConnection connection,
            SqlTransaction? transaction,
            SeedStockRequest request,
            CancellationToken cancellationToken)
        {
            if (request.CropId is not null)
            {
                if (request.CropId <= 0)
                {
                    return (new BadRequestObjectResult("A valid cropId is required."), null);
                }

                const string sql = "SELECT Id, Name FROM crop WHERE Id = @CropId;";
                await using var command = new SqlCommand(sql, connection, transaction);
                command.Parameters.AddWithValue("@CropId", request.CropId.Value);
                await using var reader = await command.ExecuteReaderAsync(cancellationToken);
                if (!await reader.ReadAsync(cancellationToken))
                {
                    return (new NotFoundObjectResult("The crop was not found."), null);
                }

                return (null, new CropContext(reader.GetInt32(0), reader.GetString(1)));
            }

            if (string.IsNullOrWhiteSpace(request.Crop))
            {
                return (new BadRequestObjectResult("Either cropId or crop is required."), null);
            }

            const string cropByNameSql = "SELECT Id, Name FROM crop WHERE Name = @Name;";
            await using var nameCommand = new SqlCommand(cropByNameSql, connection, transaction);
            nameCommand.Parameters.AddWithValue("@Name", request.Crop.Trim());
            await using var nameReader = await nameCommand.ExecuteReaderAsync(cancellationToken);
            if (!await nameReader.ReadAsync(cancellationToken))
            {
                return (new NotFoundObjectResult("The crop was not found."), null);
            }

            return (null, new CropContext(nameReader.GetInt32(0), nameReader.GetString(1)));
        }

        private static (ActionResult? Error, decimal Quantity, string Variety, string Unit, string? Supplier) ValidateRequest(
            SeedStockRequest request,
            bool requireQuantity)
        {
            if (request is null)
            {
                return (new BadRequestObjectResult("A request body is required."), 0, string.Empty, "kg", null);
            }

            if (string.IsNullOrWhiteSpace(request.Variety))
            {
                return (new BadRequestObjectResult("Variety is required."), 0, string.Empty, "kg", null);
            }

            if (requireQuantity && request.Quantity is null)
            {
                return (new BadRequestObjectResult("Quantity is required."), 0, string.Empty, "kg", null);
            }

            var quantity = request.Quantity ?? 0;
            if (quantity < 0)
            {
                return (new BadRequestObjectResult("Quantity must be greater than or equal to zero."), 0, string.Empty, "kg", null);
            }

            var unit = string.IsNullOrWhiteSpace(request.Unit) ? "kg" : request.Unit.Trim();
            if (unit.Length > 10)
            {
                return (new BadRequestObjectResult("Unit must be 10 characters or fewer."), 0, string.Empty, "kg", null);
            }

            var variety = request.Variety.Trim();
            if (variety.Length > 80)
            {
                return (new BadRequestObjectResult("Variety must be 80 characters or fewer."), 0, string.Empty, "kg", null);
            }

            string? supplier = string.IsNullOrWhiteSpace(request.Supplier) ? null : request.Supplier.Trim();
            if (supplier?.Length > 120)
            {
                return (new BadRequestObjectResult("Supplier must be 120 characters or fewer."), 0, string.Empty, "kg", null);
            }

            return (null, quantity, variety, unit, supplier);
        }

        private async Task<SeedStockResponse?> GetSeedStockAsync(
            SqlConnection connection,
            SqlTransaction? transaction,
            int id,
            int farmerId,
            CancellationToken cancellationToken)
        {
            const string sql = @"
                SELECT ss.Id, ss.FarmerId, ss.CropId, c.Name AS CropName,
                       ss.Variety, ss.Supplier, ss.Quantity, ss.Unit, ss.UpdatedAt,
                       (SELECT COUNT(*) FROM planting_batch pb WHERE pb.SeedStockId = ss.Id) AS BatchesCount
                FROM seed_stock ss
                INNER JOIN crop c ON c.Id = ss.CropId
                WHERE ss.Id = @Id AND ss.FarmerId = @FarmerId;";

            await using var command = new SqlCommand(sql, connection, transaction);
            command.Parameters.AddWithValue("@Id", id);
            command.Parameters.AddWithValue("@FarmerId", farmerId);
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
            {
                return null;
            }

            return ReadResponse(reader);
        }

        private static SeedStockResponse ReadResponse(SqlDataReader reader)
        {
            var quantity = reader.GetDecimal(reader.GetOrdinal("Quantity"));
            return new SeedStockResponse
            {
                Id = reader.GetInt32(reader.GetOrdinal("Id")),
                FarmerId = reader.GetInt32(reader.GetOrdinal("FarmerId")),
                CropId = reader.GetInt32(reader.GetOrdinal("CropId")),
                CropName = reader.GetString(reader.GetOrdinal("CropName")),
                Variety = reader.GetString(reader.GetOrdinal("Variety")),
                Supplier = reader.IsDBNull(reader.GetOrdinal("Supplier"))
                    ? null
                    : reader.GetString(reader.GetOrdinal("Supplier")),
                Quantity = quantity,
                Unit = reader.GetString(reader.GetOrdinal("Unit")),
                LastUpdated = reader.GetDateTime(reader.GetOrdinal("UpdatedAt")),
                BatchesCount = reader.GetInt32(reader.GetOrdinal("BatchesCount")),
                LowStock = quantity <= 10m
            };
        }

        private sealed record ActorContext(int Id, string Role, int FarmerId);
        private sealed record CropContext(int Id, string Name);
    }
}
