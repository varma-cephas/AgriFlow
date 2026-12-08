using backend.Models.Privacy;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Security.Claims;
using System.Text.Json;

namespace backend.Controllers
{
    // The signed-in user's privacy: notice acceptance, data export, erasure request
    [ApiController]
    [Route("api/privacy")]
    [Authorize]
    public class PrivacyController(IPrivacyService privacy) : ControllerBase
    {
        private static readonly JsonSerializerOptions ExportJson = new(JsonSerializerDefaults.Web) { WriteIndented = true };

        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        internal static IActionResult ToActionResult<T>(ControllerBase c, PrivacyResult<T> result) => result.Outcome switch
        {
            PrivacyOutcome.Success => c.Ok(result.Data),
            PrivacyOutcome.Forbidden => c.StatusCode(StatusCodes.Status403Forbidden, new { message = result.Message }),
            PrivacyOutcome.NotFound => c.NotFound(new { message = result.Message }),
            PrivacyOutcome.Conflict => c.Conflict(new { message = result.Message }),
            _ => c.BadRequest(new { message = result.Message })
        };

        // GET /api/privacy  – accepted notice version, latest erasure request
        [HttpGet]
        public async Task<IActionResult> Get(CancellationToken ct) =>
            ToActionResult(this, await privacy.GetStatusAsync(GetCurrentUserId(), ct));

        // POST /api/privacy/accept  – accepts the current privacy notice
        [HttpPost("accept")]
        public async Task<IActionResult> Accept(CancellationToken ct) =>
            ToActionResult(this, await privacy.AcceptAsync(GetCurrentUserId(), ct));

        // GET /api/privacy/export  – downloads everything AgriFlow holds about the user as a JSON file
        [HttpGet("export")]
        public async Task<IActionResult> Export(CancellationToken ct)
        {
            var result = await privacy.ExportAsync(GetCurrentUserId(), ct);
            if (result.Outcome != PrivacyOutcome.Success) return ToActionResult(this, result);

            var bytes = JsonSerializer.SerializeToUtf8Bytes(result.Data, ExportJson);
            return File(bytes, "application/json", $"agriflow-my-data-{DateTime.UtcNow:yyyy-MM-dd}.json");
        }

        // POST /api/privacy/erasure  – { password, reason? }; an admin completes or rejects it
        [HttpPost("erasure")]
        [EnableRateLimiting(AccountController.PasswordCheckLimit)]
        public async Task<IActionResult> RequestErasure([FromBody] RequestErasureRequest req, CancellationToken ct) =>
            ToActionResult(this, await privacy.RequestErasureAsync(GetCurrentUserId(), req, ct));

        // DELETE /api/privacy/erasure  – withdraws a waiting request
        [HttpDelete("erasure")]
        public async Task<IActionResult> CancelErasure(CancellationToken ct) =>
            ToActionResult(this, await privacy.CancelErasureAsync(GetCurrentUserId(), ct));
    }

    [ApiController]
    [Route("api/admin/privacy-requests")]
    [Authorize(Roles = "Admin")]
    public class AdminPrivacyController(IPrivacyService privacy) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        // GET /api/admin/privacy-requests?status=Pending|Completed|Rejected|All
        [HttpGet]
        public async Task<IActionResult> Get([FromQuery] string? status, CancellationToken ct) =>
            PrivacyController.ToActionResult(this, await privacy.GetRequestsAsync(status, ct));

        // POST /api/admin/privacy-requests/{id}/complete  – { note? }; erases the user's personal data
        [HttpPost("{id:int}/complete")]
        public async Task<IActionResult> Complete(int id, [FromBody] ReviewPrivacyRequest? req, CancellationToken ct) =>
            PrivacyController.ToActionResult(this, await privacy.CompleteAsync(GetCurrentUserId(), id, req?.Note, ct));

        // POST /api/admin/privacy-requests/{id}/reject  – { note }; tells the user why
        [HttpPost("{id:int}/reject")]
        public async Task<IActionResult> Reject(int id, [FromBody] ReviewPrivacyRequest? req, CancellationToken ct) =>
            PrivacyController.ToActionResult(this, await privacy.RejectAsync(GetCurrentUserId(), id, req?.Note, ct));
    }
}
