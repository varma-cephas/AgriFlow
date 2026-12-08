using backend.Models.Auth;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    // A rejected farmer or buyer sends corrected details back for review
    [ApiController]
    [Route("api/verification")]
    public class VerificationController(IVerificationResubmitService resubmitService) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        [Authorize(Roles = "Farmer")]
        [HttpPost("farm/resubmit")]
        public async Task<IActionResult> ResubmitFarm([FromBody] ResubmitFarmRequest request, CancellationToken ct)
        {
            var (outcome, message, data) = await resubmitService.ResubmitFarmAsync(GetCurrentUserId(), request, ct);
            return ToResult(outcome, message, data);
        }

        [Authorize(Roles = "Buyer")]
        [HttpPost("business/resubmit")]
        public async Task<IActionResult> ResubmitBusiness([FromBody] ResubmitBusinessRequest request, CancellationToken ct)
        {
            var (outcome, message, data) = await resubmitService.ResubmitBusinessAsync(GetCurrentUserId(), request, ct);
            return ToResult(outcome, message, data);
        }

        private IActionResult ToResult(RegistrationOutcome outcome, string message, ResubmitVerificationResponse? data) =>
            outcome switch
            {
                RegistrationOutcome.Success => Ok(data),
                RegistrationOutcome.Conflict => Conflict(new { message }),
                _ => BadRequest(new { message })
            };
    }
}
