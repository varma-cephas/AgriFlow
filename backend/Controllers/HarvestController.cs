using backend.Models.Harvest;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers;

[ApiController]
[Authorize(Roles = "Farmer,Agent")]
[Route("api/plantings")]
public sealed class HarvestController(IHarvestService harvestService) : ControllerBase
{
    [HttpGet("{id:int}/harvest-preview")]
    public async Task<IActionResult> GetHarvestPreview(
        int id,
        [FromQuery] decimal actualYield,
        [FromQuery] string? yieldUnit,
        [FromQuery] int? farmerId,
        CancellationToken ct)
    {
        var actor = await ResolveActorAsync(farmerId, ct);
        if (actor.Error is not null)
            return actor.Error;

        var (success, message, preview) = await harvestService.GetPreviewAsync(
            id, actualYield, yieldUnit, actor.Actor!.FarmerId, actor.Actor.UserId, ct);

        if (!success)
        {
            if (message.Contains("not found", StringComparison.OrdinalIgnoreCase))
                return NotFound(new { message });
            if (message.Contains("not active", StringComparison.OrdinalIgnoreCase) ||
                message.Contains("already harvested", StringComparison.OrdinalIgnoreCase))
                return Conflict(new { message });
            return BadRequest(new { message });
        }

        return Ok(preview);
    }

    [HttpPost("{id:int}/harvest")]
    public async Task<IActionResult> RecordHarvest(
        int id,
        [FromQuery] int? farmerId,
        [FromBody] RecordHarvestRequest request,
        CancellationToken ct)
    {
        var actor = await ResolveActorAsync(farmerId, ct);
        if (actor.Error is not null)
            return actor.Error;

        var (success, message, response) = await harvestService.RecordHarvestAsync(
            id,
            actor.Actor!.FarmerId,
            actor.Actor.UserId,
            actor.Actor.Role,
            request,
            ct);

        if (!success)
        {
            if (message.Contains("not found", StringComparison.OrdinalIgnoreCase))
                return NotFound(new { message });
            if (message.Contains("already been harvested", StringComparison.OrdinalIgnoreCase) ||
                message.Contains("changed concurrently", StringComparison.OrdinalIgnoreCase))
                return Conflict(new { message });
            return BadRequest(new { message });
        }

        return Ok(response);
    }

    private async Task<(IActionResult? Error, AppActorContext? Actor)> ResolveActorAsync(
        int? farmerId, CancellationToken ct)
    {
        var userClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userClaim, out var userId))
            return (Unauthorized(new { message = "You must be signed in." }), null);

        var (success, message, _, actor) = await harvestService.ResolveActorAsync(userId, farmerId, ct);
        if (success)
            return (null, actor);

        IActionResult error;
        if (message.Contains("not found", StringComparison.OrdinalIgnoreCase) ||
            message.Contains("inactive", StringComparison.OrdinalIgnoreCase))
            error = NotFound(new { message });
        else if (message == FarmerAccessService.NotAssignedMessage ||
                 message.Contains("Not authorized", StringComparison.OrdinalIgnoreCase))
            error = StatusCode(StatusCodes.Status403Forbidden, new { message });
        else
            error = BadRequest(new { message });

        return (error, null);
    }
}
