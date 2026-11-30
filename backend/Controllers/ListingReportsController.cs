using System.Security.Claims;
using backend.Models.ListingReports;
using backend.Models.Orders;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers;

[ApiController]
[Route("api/listing-reports")]
[Authorize(Roles = "Buyer")]
public class ListingReportsController(IListingReportService reportService) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Report([FromBody] ReportListingRequest request, CancellationToken ct)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) ||
            !int.TryParse(User.FindFirstValue("buyer_business_id"), out var businessId))
            return Forbid();

        var result = await reportService.ReportAsync(userId, businessId, request, ct);

        return result.Outcome switch
        {
            ServiceOutcome.Ok => StatusCode(StatusCodes.Status201Created, result.Data),
            ServiceOutcome.Forbidden => StatusCode(StatusCodes.Status403Forbidden, new { message = result.Message }),
            ServiceOutcome.NotFound => NotFound(new { message = result.Message }),
            ServiceOutcome.Conflict => Conflict(new { message = result.Message }),
            _ => BadRequest(new { message = result.Message })
        };
    }
}