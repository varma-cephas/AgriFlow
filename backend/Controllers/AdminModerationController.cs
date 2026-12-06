using System.Security.Claims;
using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers
{
    [ApiController]
    [Authorize(Roles = "Admin")]
    public class AdminModerationController(IAdminModerationService moderationService) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        private IActionResult ToActionResult<T>(ModerationResult<T> result) => result.Outcome switch
        {
            ModerationOutcome.Success => Ok(result.Data),
            ModerationOutcome.NotFound => NotFound(new { message = result.Message }),
            ModerationOutcome.Conflict => Conflict(new { message = result.Message }),
            _ => BadRequest(new { message = result.Message })
        };

        // GET /api/admin/moderation?tab=Reported|Hidden|All&page=1
        [HttpGet("api/admin/moderation")]
        public async Task<IActionResult> GetModeration([FromQuery] ModerationQuery query, CancellationToken ct) =>
            ToActionResult(await moderationService.GetModerationAsync(query, ct));

        // POST /api/admin/listings/{id}/hide   body: { "reason": "..." }
        [HttpPost("api/admin/listings/{id:int}/hide")]
        public async Task<IActionResult> HideListing(int id, [FromBody] HideListingRequest req, CancellationToken ct) =>
            ToActionResult(await moderationService.HideListingAsync(GetCurrentUserId(), id, req.Reason, ct));

        // POST /api/admin/reports/{id}/keep   body: { "note": "..." }
        [HttpPost("api/admin/reports/{id:int}/keep")]
        public async Task<IActionResult> KeepReport(int id, [FromBody] KeepReportRequest req, CancellationToken ct) =>
            ToActionResult(await moderationService.KeepReportAsync(GetCurrentUserId(), id, req.Note, ct));
    }
}
