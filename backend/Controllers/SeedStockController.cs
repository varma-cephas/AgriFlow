using backend.Models.SeedStock;
using backend.Data;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;

namespace backend.Controllers
{
    [ApiController]
    [Authorize(Roles = "Farmer,Agent")]
    [Route("api/seed-stock")]
    public class SeedStockController(ISeedStockService seedStockService, AppDbContext db) : ControllerBase
    {
        [HttpGet("crops")]
        public async Task<IActionResult> GetCropOptions(
            [FromQuery] int? farmerId,
            CancellationToken ct)
        {
            var userId = CurrentUserId();
            if (userId is null)
                return Unauthorized(new { message = "You must be signed in." });

            var (success, message, _, _) = await seedStockService.ResolveActorAsync(userId, farmerId, ct);
            if (!success)
                return ActorError(message);

            var crops = await db.Crops.AsNoTracking()
                .OrderBy(c => c.Name)
                .Select(c => new { c.Id, c.Name, c.MaturityDays })
                .ToListAsync(ct);
            return Ok(crops);
        }

        [HttpGet]
        public async Task<IActionResult> GetSeedStock(
            [FromQuery] int? farmerId,
            CancellationToken ct)
        {
            var userId = CurrentUserId();
            if (userId is null)
                return Unauthorized(new { message = "You must be signed in." });

            var (success, message, resolvedFarmerId, _) =
                await seedStockService.ResolveActorAsync(userId, farmerId, ct);
            if (!success)
                return ActorError(message);

            var (getSuccess, items) = await seedStockService.GetSeedStockAsync(resolvedFarmerId!.Value, ct);

            if (!getSuccess)
                return BadRequest(new { message = "Failed to retrieve seed stock." });

            return Ok(items);
        }

        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetSeedStockById(
            int id,
            [FromQuery] int? farmerId,
            CancellationToken ct)
        {
            var userId = CurrentUserId();
            if (userId is null)
                return Unauthorized(new { message = "You must be signed in." });

            var (success, message, resolvedFarmerId, _) =
                await seedStockService.ResolveActorAsync(userId, farmerId, ct);
            if (!success)
                return ActorError(message);

            var (getSuccess, item) = await seedStockService.GetSeedStockByIdAsync(id, resolvedFarmerId!.Value, ct);

            if (!getSuccess || item is null)
                return NotFound(new { message = "Seed stock not found." });

            return Ok(item);
        }

        [HttpPost]
        public async Task<IActionResult> CreateSeedStock(
            [FromQuery] int? farmerId,
            [FromBody] CreateSeedStockRequest req,
            CancellationToken ct)
        {
            var userId = CurrentUserId();
            if (userId is null)
                return Unauthorized(new { message = "You must be signed in." });

            var (success, message, resolvedFarmerId, context) =
                await seedStockService.ResolveActorAsync(userId, farmerId, ct);
            if (!success)
                return ActorError(message);

            var (createSuccess, createMessage, createdItem) =
                await seedStockService.CreateSeedStockAsync(
                    resolvedFarmerId!.Value,
                    context!.UserId,
                    context.Role,
                    req,
                    ct);

            if (!createSuccess)
            {
                if (createMessage.Contains("not found"))
                    return NotFound(new { message = createMessage });

                if (createMessage.Contains("already exists"))
                    return StatusCode(StatusCodes.Status409Conflict, new { message = createMessage });

                return BadRequest(new { message = createMessage });
            }

            return CreatedAtAction(nameof(GetSeedStockById),
                new { id = createdItem!.Id, farmerId },
                createdItem);
        }

        [HttpPut("{id:int}")]
        public async Task<IActionResult> UpdateSeedStock(
            int id,
            [FromQuery] int? farmerId,
            [FromBody] UpdateSeedStockRequest req,
            CancellationToken ct)
        {
            var userId = CurrentUserId();
            if (userId is null)
                return Unauthorized(new { message = "You must be signed in." });

            var (success, message, resolvedFarmerId, context) =
                await seedStockService.ResolveActorAsync(userId, farmerId, ct);
            if (!success)
                return ActorError(message);

            var (updateSuccess, updateMessage, updatedItem) =
                await seedStockService.UpdateSeedStockAsync(
                    id,
                    resolvedFarmerId!.Value,
                    context!.UserId,
                    context.Role,
                    req,
                    ct);

            if (!updateSuccess)
            {
                if (updateMessage.Contains("not found"))
                    return NotFound(new { message = updateMessage });

                if (updateMessage.Contains("already exists"))
                    return StatusCode(StatusCodes.Status409Conflict, new { message = updateMessage });

                return BadRequest(new { message = updateMessage });
            }

            return Ok(updatedItem);
        }

        [HttpDelete("{id:int}")]
        public async Task<IActionResult> DeleteSeedStock(
            int id,
            [FromQuery] int? farmerId,
            CancellationToken ct)
        {
            if (id <= 0)
                return BadRequest(new { message = "A valid seed stock ID is required." });

            var userId = CurrentUserId();
            if (userId is null)
                return Unauthorized(new { message = "You must be signed in." });

            var (success, message, resolvedFarmerId, context) =
                await seedStockService.ResolveActorAsync(userId, farmerId, ct);
            if (!success)
                return ActorError(message);

            var (deleteSuccess, deleteMessage, batchesCount) =
                await seedStockService.DeleteSeedStockAsync(
                    id,
                    resolvedFarmerId!.Value,
                    context!.UserId,
                    context.Role,
                    ct);

            if (!deleteSuccess)
            {
                if (deleteMessage.Contains("not found"))
                    return NotFound(new { message = deleteMessage });

                if (deleteMessage.Contains("used by") || deleteMessage.Contains("can't be deleted"))
                    return StatusCode(StatusCodes.Status409Conflict, new { message = deleteMessage, batchesCount });

                return BadRequest(new { message = deleteMessage });
            }

            return NoContent();
        }

        [HttpGet("low-stock-summary")]
        public async Task<IActionResult> GetLowStockSummary(
            [FromQuery] int? farmerId,
            CancellationToken ct)
        {
            var userId = CurrentUserId();
            if (userId is null)
                return Unauthorized(new { message = "You must be signed in." });

            var (success, message, resolvedFarmerId, _) =
                await seedStockService.ResolveActorAsync(userId, farmerId, ct);
            if (!success)
                return ActorError(message);

            var summary = await seedStockService.GetLowStockSummaryAsync(resolvedFarmerId!.Value, ct);
            return Ok(summary);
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
