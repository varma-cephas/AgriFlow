using backend.Models.Auth;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Security.Claims;

namespace backend.Controllers
{
    // The signed-in user's own account (any role)
    [ApiController]
    [Route("api/account")]
    [Authorize]
    public class AccountController(IAccountService account) : ControllerBase
    {
        public const string PasswordCheckLimit = "account-password-check";

        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        private IActionResult ToActionResult<T>(AccountResult<T> result) => result.Outcome switch
        {
            AccountOutcome.Success => Ok(result.Data),
            AccountOutcome.Forbidden => StatusCode(StatusCodes.Status403Forbidden, new { message = result.Message }),
            AccountOutcome.NotFound => NotFound(new { message = result.Message }),
            AccountOutcome.Conflict => Conflict(new { message = result.Message }),
            _ => BadRequest(new { message = result.Message })
        };

        // GET /api/account
        [HttpGet]
        public async Task<IActionResult> Get(CancellationToken ct) =>
            ToActionResult(await account.GetAsync(GetCurrentUserId(), ct));

        // PUT /api/account/profile  – { fullName, phone, preferredLanguage? }
        [HttpPut("profile")]
        public async Task<IActionResult> UpdateProfile([FromBody] UpdateMyProfileRequest req, CancellationToken ct) =>
            ToActionResult(await account.UpdateProfileAsync(GetCurrentUserId(), req, ct));

        // PUT /api/account/language  – { language }; farmers only
        [HttpPut("language")]
        public async Task<IActionResult> SetLanguage([FromBody] SetLanguageRequest req, CancellationToken ct) =>
            ToActionResult(await account.SetLanguageAsync(GetCurrentUserId(), req, ct));

        // POST /api/account/change-password  – { currentPassword, newPassword }; returns a new token for this device
        [HttpPost("change-password")]
        [EnableRateLimiting(PasswordCheckLimit)]
        public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest req, CancellationToken ct) =>
            ToActionResult(await account.ChangePasswordAsync(GetCurrentUserId(), req, ct));

        // POST /api/account/sign-out-other-devices  – returns a new token for this device
        [HttpPost("sign-out-other-devices")]
        public async Task<IActionResult> SignOutOtherDevices(CancellationToken ct) =>
            ToActionResult(await account.SignOutOtherDevicesAsync(GetCurrentUserId(), ct));

        // POST /api/account/close  – { password, reason? }; deactivates the account (an admin can reactivate it)
        [HttpPost("close")]
        [EnableRateLimiting(PasswordCheckLimit)]
        public async Task<IActionResult> Close([FromBody] CloseAccountRequest req, CancellationToken ct)
        {
            var result = await account.CloseAsync(GetCurrentUserId(), req, ct);
            return result.Outcome == AccountOutcome.Success ? NoContent() : ToActionResult(result);
        }
    }
}
