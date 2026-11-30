using System.Security.Claims;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers;

[ApiController]
[Route("api/buyer/dashboard")]
[Authorize(Roles = "Buyer")]
public class BuyerDashboardController(IBuyerDashboardService dashboardService) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        if (!int.TryParse(User.FindFirstValue("buyer_business_id"), out var businessId))
            return Forbid();

        var userName = User.FindFirstValue(ClaimTypes.Name) ?? "";

        var result = await dashboardService.GetAsync(businessId, userName, ct);
        return result is null
            ? NotFound(new { message = "Business not found." })
            : Ok(result);
    }
}