using backend.Models.PlantingBatch;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    [ApiController]
    [Authorize(Roles = "Farmer,Agent")]
    [Route("api/plantings")]
    public class PlantingBatchController(IPlantingBatchService plantingBatchService) : ControllerBase
    {
        [HttpGet]
        public async Task<IActionResult> ListPlantings(
            [FromQuery] string? status,
            [FromQuery] int? farmerId,
            CancellationToken ct)
        {
            var userId = CurrentUserId();
            if (userId is null)
                return Unauthorized(new { message = "You must be signed in." });

            var (resolveSuccess, message, resolvedFarmerId, _) =
                await plantingBatchService.ResolveActorAsync(userId, farmerId, ct);
            if (!resolveSuccess)
                return ActorError(message);

            var (success, result, errorMessage) =
                await plantingBatchService.ListPlantingsAsync(resolvedFarmerId!.Value, status, ct);
            if (!success)
                return BadRequest(new { message = errorMessage });

            return Ok(result);
        }

        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetPlanting(
            int id,
            [FromQuery] int? farmerId,
            CancellationToken ct)
        {
            var userId = CurrentUserId();
            if (userId is null)
                return Unauthorized(new { message = "You must be signed in." });

            var (resolveSuccess, message, resolvedFarmerId, _) =
                await plantingBatchService.ResolveActorAsync(userId, farmerId, ct);
            if (!resolveSuccess)
                return ActorError(message);

            var detail = await plantingBatchService.GetPlantingDetailAsync(id, resolvedFarmerId!.Value, ct);
            if (detail is null)
                return NotFound(new { message = "Planting batch not found." });

            return Ok(detail);
        }

        [HttpPost]
        public async Task<IActionResult> RecordPlanting(
            [FromQuery] int? farmerId,
            [FromBody] RecordPlantingRequest request,
            CancellationToken ct)
        {
            var userId = CurrentUserId();
            if (userId is null)
                return Unauthorized(new { message = "You must be signed in." });

            var (resolveSuccess, message, resolvedFarmerId, context) =
                await plantingBatchService.ResolveActorAsync(userId, farmerId, ct);
            if (!resolveSuccess)
                return ActorError(message);

            var (validSuccess, insufficientSeed) = await plantingBatchService
                .ValidateSeedAvailabilityAsync(resolvedFarmerId!.Value, request.SeedStockId, request.QuantityPlanted, ct);

            if (!validSuccess && insufficientSeed != null)
                return Conflict(insufficientSeed);

            if (!validSuccess)
                return NotFound(new { message = "Seed stock not found or does not belong to this farmer." });

            var (recordSuccess, result, shortSeed, errorMessage) = await plantingBatchService
                .RecordPlantingAsync(resolvedFarmerId.Value, context!, request, ct);

            if (!recordSuccess)
            {
                if (shortSeed != null)
                    return Conflict(shortSeed);

                if (errorMessage?.Contains("Seed stock not found") == true)
                    return NotFound(new { message = errorMessage });

                return BadRequest(new { message = errorMessage });
            }

            return CreatedAtAction(nameof(GetPlanting), new { id = result!.BatchId, farmerId }, result);
        }

        [HttpPost("validate-seed")]
        public async Task<IActionResult> ValidateSeedAvailability(
            [FromQuery] int? farmerId,
            [FromBody] RecordPlantingRequest request,
            CancellationToken ct)
        {
            var userId = CurrentUserId();
            if (userId is null)
                return Unauthorized(new { message = "You must be signed in." });

            var (resolveSuccess, message, resolvedFarmerId, _) =
                await plantingBatchService.ResolveActorAsync(userId, farmerId, ct);
            if (!resolveSuccess)
                return ActorError(message);

            var (validSuccess, insufficientSeed) = await plantingBatchService
                .ValidateSeedAvailabilityAsync(resolvedFarmerId!.Value, request.SeedStockId, request.QuantityPlanted, ct);

            if (!validSuccess && insufficientSeed != null)
                return Conflict(insufficientSeed);

            if (!validSuccess)
                return NotFound(new { message = "Seed stock not found or does not belong to this farmer." });

            return Ok(new { message = "Seed availability is sufficient." });
        }

        private int? CurrentUserId()
        {
            var value = User.FindFirstValue(ClaimTypes.NameIdentifier);
            return int.TryParse(value, out var id) ? id : null;
        }

        private IActionResult ActorError(string message)
        {
            if (message.Contains("not found") || message.Contains("not active"))
                return NotFound(new { message });

            if (message == FarmerAccessService.NotAssignedMessage || message.Contains("Not authorized"))
                return StatusCode(StatusCodes.Status403Forbidden, new { message });

            return BadRequest(new { message });
        }
    }
}
