using backend.Services;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers;

/// <summary>
/// Works out which farmer a Farmer/Agent request acts for.
/// Farmers act for themselves; agents must pass ?farmerId= for a farmer assigned to them
/// (refusals are logged as Blocked by <see cref="IFarmerAccessService"/>).
/// </summary>
public static class FarmerScope
{
    public static async Task<(int FarmerId, IActionResult? Error)> ResolveFarmerAsync(
        this ControllerBase controller, IFarmerAccessService farmerAccess, int? requestedFarmerId, CancellationToken ct)
    {
        var user = controller.User;
        if (!int.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            return (0, controller.Unauthorized(new { message = "You must be signed in." }));

        if (user.IsInRole("Farmer"))
        {
            return requestedFarmerId is null || requestedFarmerId == userId
                ? (userId, null)
                : (0, Forbidden(controller, "You can only access your own farm records."));
        }

        if (!user.IsInRole("Agent"))
            return (0, Forbidden(controller, "Only farmers and agents can access farm records."));

        if (requestedFarmerId is null)
            return (0, controller.BadRequest(new { message = "farmerId is required when an agent acts for a farmer." }));

        var access = await farmerAccess.CheckAgentAccessAsync(userId, requestedFarmerId.Value, ct);
        return access.Status switch
        {
            FarmerAccessStatus.Allowed => (requestedFarmerId.Value, null),
            FarmerAccessStatus.FarmerNotFound => (0, controller.NotFound(new { message = FarmerAccessService.FarmerNotFoundMessage })),
            _ => (0, Forbidden(controller, FarmerAccessService.NotAssignedMessage))
        };
    }

    public static IActionResult Forbidden(this ControllerBase controller, string message) =>
        controller.StatusCode(StatusCodes.Status403Forbidden, new { message });
}
