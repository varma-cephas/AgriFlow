using backend.Models.Auth;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Security.Claims;

namespace backend.Controllers
{
    [ApiController]
    [Route("api/auth")]
    [EnableRateLimiting("auth")]
    public class AuthController(IAuthService authService) : ControllerBase
    {
        [HttpPost("register/farmer")]
        public async Task<IActionResult> RegisterFarmer([FromBody] RegisterFarmerRequest request, CancellationToken ct)
        {
            var (outcome, message, challenge) = await authService.RegisterFarmerAsync(request, ct);
            return RegistrationResult(outcome, message, challenge);
        }

        [HttpPost("register/buyer")]
        public async Task<IActionResult> RegisterBuyer([FromBody] RegisterBuyerRequest request, CancellationToken ct)
        {
            var (outcome, message, challenge) = await authService.RegisterBuyerAsync(request, ct);
            return RegistrationResult(outcome, message, challenge);
        }

        // Duplicate email / National ID / land UPI / RDB code → 409; other validation failures → 400
        private IActionResult RegistrationResult(RegistrationOutcome outcome, string message, LoginChallengeResponse? challenge) =>
            outcome switch
            {
                RegistrationOutcome.Success => Ok(challenge),
                RegistrationOutcome.Conflict => Conflict(new { message }),
                _ => BadRequest(new { message })
            };

        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] LoginRequest request, CancellationToken ct)
        {
            var (success, message, data) = await authService.LoginAsync(request, ct);
            return success ? Ok(data) : Unauthorized(new { message });
        }

        [Authorize(Policy = "MfaPreAuthSetup")]
        [HttpPost("mfa/setup")]
        public async Task<IActionResult> SetupMfa(CancellationToken ct)
        {
            var userId = GetUserIdFromClaims();
            if (userId is null) return Unauthorized();

            var (success, message, data) = await authService.BeginMfaSetupAsync(userId.Value, ct);
            return success ? Ok(data) : BadRequest(new { message });
        }

        [Authorize(Policy = "MfaPreAuthSetup")]
        [HttpPost("mfa/confirm")]
        public async Task<IActionResult> ConfirmMfa([FromBody] ConfirmMfaRequest request, CancellationToken ct)
        {
            var userId = GetUserIdFromClaims();
            if (userId is null) return Unauthorized();

            var (success, message, data) = await authService.ConfirmMfaSetupAsync(userId.Value, request.Code, ct);
            return success ? Ok(data) : BadRequest(new { message });
        }

        [AllowAnonymous]
        [HttpPost("mfa/verify")]
        public async Task<IActionResult> VerifyMfa([FromBody] VerifyMfaRequest request, CancellationToken ct)
        {
            var (success, message, data) = await authService.VerifyMfaAndSignInAsync(request, ct);
            return success ? Ok(data) : Unauthorized(new { message });
        }

        [AllowAnonymous]
        [HttpPost("reset-password")]
        public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordWithMfaRequest request, CancellationToken ct)
        {
            var (success, message) = await authService.ResetPasswordWithMfaAsync(request, ct);
            return success ? Ok(new { message }) : BadRequest(new { message });
        }

        // Signed-in "who am I" call made on page loads: not a guessing target, so outside the sign-in limit
        [Authorize]
        [DisableRateLimiting]
        [HttpGet("me")]
        public async Task<IActionResult> GetCurrentUser(CancellationToken ct)
        {
            var userId = GetUserIdFromClaims();
            if (userId is null) return Unauthorized();

            var profile = await authService.GetCurrentUserProfileAsync(userId.Value, ct);
            return profile is null ? NotFound() : Ok(profile);
        }

        private int? GetUserIdFromClaims()
        {
            var raw = User.FindFirstValue(ClaimTypes.NameIdentifier);
            return int.TryParse(raw, out var id) ? id : null;
        }

        [Authorize(Policy = "MfaPreAuth")]
        [HttpPost("mfa/change-initial-password")]
        public async Task<IActionResult> ChangeInitialPassword(
            [FromBody] ChangeInitialPasswordRequest request, CancellationToken ct)
        {
            var userId = GetUserIdFromClaims();
            if (userId is null) return Unauthorized();

            var (success, message) = await authService.ChangeInitialPasswordAsync(userId.Value, request.NewPassword, ct);
            return success ? Ok(new { message }) : BadRequest(new { message });
        }
    }
}
