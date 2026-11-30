using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    [ApiController]
    [Route("api/admin/verification")]
    [Authorize(Roles = "Admin")]
    public class AdminVerificationController(IAdminVerificationService verificationService) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        private IActionResult ToActionResult<T>(VerificationResult<T> result) => result.Outcome switch
        {
            VerificationOutcome.Success => Ok(result.Data),
            VerificationOutcome.NotFound => NotFound(new { message = result.Message }),
            _ => BadRequest(new { message = result.Message })
        };

        // ---------------- Businesses ----------------

        [HttpGet("businesses")]
        public async Task<IActionResult> GetBusinesses([FromQuery] string? status, CancellationToken ct) =>
            ToActionResult(await verificationService.GetBusinessesAsync(status, ct));

        [HttpPost("businesses/{id:int}/approve")]
        public async Task<IActionResult> ApproveBusiness(int id, CancellationToken ct) =>
            ToActionResult(await verificationService.ApproveBusinessAsync(GetCurrentUserId(), id, ct));

        [HttpPost("businesses/{id:int}/reject")]
        public async Task<IActionResult> RejectBusiness(
            int id, [FromBody] RejectVerificationRequest req, CancellationToken ct) =>
            ToActionResult(await verificationService.RejectBusinessAsync(GetCurrentUserId(), id, req.Reason, ct));

        // ---------------- Farms ----------------

        [HttpGet("farms")]
        public async Task<IActionResult> GetFarms([FromQuery] string? status, CancellationToken ct) =>
            ToActionResult(await verificationService.GetFarmsAsync(status, ct));

        [HttpPost("farms/{id:int}/approve")]
        public async Task<IActionResult> ApproveFarm(int id, CancellationToken ct) =>
            ToActionResult(await verificationService.ApproveFarmAsync(GetCurrentUserId(), id, ct));

        [HttpPost("farms/{id:int}/reject")]
        public async Task<IActionResult> RejectFarm(
            int id, [FromBody] RejectVerificationRequest req, CancellationToken ct) =>
            ToActionResult(await verificationService.RejectFarmAsync(GetCurrentUserId(), id, req.Reason, ct));

        // Active agents for the "Ask agent to visit" dropdown
        [HttpGet("agents")]
        public async Task<IActionResult> GetAgents(CancellationToken ct) =>
            Ok(await verificationService.GetActiveAgentsAsync(ct));

        [HttpPost("farms/{id:int}/visit-request")]
        public async Task<IActionResult> CreateVisitRequest(
            int id, [FromBody] CreateFarmVisitRequest req, CancellationToken ct)
        {
            var result = await verificationService.CreateFarmVisitRequestAsync(GetCurrentUserId(), id, req, ct);
            if (result.Outcome != VerificationOutcome.Success)
                return ToActionResult(result);

            return StatusCode(StatusCodes.Status201Created, result.Data);
        }
    }
}
