using backend.Models.PlantingBatch;
using backend.Data;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace backend.Controllers
{
    [ApiController]
    [Route("api/planting-batches")]
    public class PlantingBatchController(IPlantingBatchService plantingBatchService, AppDbContext db) : ControllerBase
    {
        [HttpGet("active")]
        public async Task<IActionResult> GetActiveBatches(
            [FromQuery] int? userId,
            [FromQuery] int? farmerId,
            CancellationToken ct)
        {
            var (resolveSuccess, message, resolvedFarmerId, _) =
                await plantingBatchService.ResolveActorAsync(userId, farmerId, ct);
            if (!resolveSuccess)
            {
                if (message.Contains("not found") || message.Contains("not active"))
                    return NotFound(new { message });
                if (message.Contains("Not authorized"))
                    return StatusCode(StatusCodes.Status403Forbidden, new { message });
                return BadRequest(new { message });
            }

            var batches = await db.PlantingBatches.AsNoTracking()
                .Where(b => b.FarmerId == resolvedFarmerId && b.Status == "Active")
                .OrderBy(b => b.PredictedHarvestDate)
                .Select(b => new
                {
                    batchId = b.Id,
                    batchCode = b.BatchCode,
                    fieldName = b.FieldName,
                    cropName = b.SeedStock.Crop.Name,
                    variety = b.SeedStock.Variety,
                    seedUnit = b.SeedStock.Unit,
                    quantityPlanted = b.QuantityPlanted,
                    plantingDate = b.PlantingDate,
                    predictedHarvestDate = b.PredictedHarvestDate,
                    b.Status
                })
                .ToListAsync(ct);
            var batchIds = batches.Select(b => b.batchId).ToList();
            var listings = await db.Listings.AsNoTracking()
                .Where(l => batchIds.Contains(l.BatchId))
                .Select(l => new { l.BatchId, l.Grade, l.ListingCode })
                .ToListAsync(ct);
            var today = DateOnly.FromDateTime(DateTime.UtcNow);

            return Ok(batches.Select(batch =>
            {
                var listing = listings.FirstOrDefault(item => item.BatchId == batch.batchId);
                return new
                {
                    batch.batchId,
                    batch.batchCode,
                    batch.fieldName,
                    batch.cropName,
                    batch.variety,
                    batch.seedUnit,
                    batch.quantityPlanted,
                    batch.plantingDate,
                    batch.predictedHarvestDate,
                    daysRemaining = batch.predictedHarvestDate.DayNumber - today.DayNumber,
                    status = batch.Status,
                    grade = listing?.Grade,
                    listingCode = listing?.ListingCode
                };
            }));
        }

        [HttpPost]
        public async Task<IActionResult> RecordPlanting(
            [FromQuery] int? userId,
            [FromQuery] int? farmerId,
            [FromBody] RecordPlantingRequest request,
            CancellationToken ct)
        {
            var (resolveSuccess, message, resolvedFarmerId, context) =
                await plantingBatchService.ResolveActorAsync(userId, farmerId, ct);

            if (!resolveSuccess)
            {
                if (message.Contains("not found") || message.Contains("not active"))
                    return NotFound(new { message });

                if (message.Contains("Not authorized"))
                    return StatusCode(StatusCodes.Status403Forbidden, new { message });

                return BadRequest(new { message });
            }

            var (validSuccess, insufficientSeed) = await plantingBatchService
                .ValidateSeedAvailabilityAsync(resolvedFarmerId!.Value, request.SeedStockId, request.QuantityPlanted, ct);

            if (!validSuccess && insufficientSeed != null)
            {
                return Conflict(insufficientSeed);
            }

            if (!validSuccess)
            {
                return NotFound(new { message = "Seed stock not found or does not belong to this farmer." });
            }

            var (recordSuccess, result, errorMessage) = await plantingBatchService
                .RecordPlantingAsync(resolvedFarmerId.Value, context!, request, ct);

            if (!recordSuccess)
            {
                if (errorMessage?.Contains("Seed stock not found") == true)
                    return NotFound(new { message = errorMessage });

                if (errorMessage?.Contains("Not enough") == true)
                    return Conflict(new
                    {
                        code = "INSUFFICIENT_SEED",
                        message = errorMessage
                    });

                return BadRequest(new { message = errorMessage });
            }

            return CreatedAtAction(nameof(RecordPlanting), new { id = result!.BatchId }, result);
        }

        [HttpPost("validate-seed")]
        public async Task<IActionResult> ValidateSeedAvailability(
            [FromQuery] int? userId,
            [FromQuery] int? farmerId,
            [FromBody] RecordPlantingRequest request,
            CancellationToken ct)
        {
            var (resolveSuccess, message, resolvedFarmerId, _) =
                await plantingBatchService.ResolveActorAsync(userId, farmerId, ct);

            if (!resolveSuccess)
            {
                if (message.Contains("not found") || message.Contains("not active"))
                    return NotFound(new { message });

                if (message.Contains("Not authorized"))
                    return StatusCode(StatusCodes.Status403Forbidden, new { message });

                return BadRequest(new { message });
            }

            var (validSuccess, insufficientSeed) = await plantingBatchService
                .ValidateSeedAvailabilityAsync(resolvedFarmerId!.Value, request.SeedStockId, request.QuantityPlanted, ct);

            if (!validSuccess && insufficientSeed != null)
            {
                return Conflict(insufficientSeed);
            }

            if (!validSuccess)
            {
                return NotFound(new { message = "Seed stock not found or does not belong to this farmer." });
            }

            return Ok(new { message = "Seed availability is sufficient." });
        }
    }
}
