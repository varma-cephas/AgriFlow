using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    [ApiController]
    [Route("api/admin/users")]
    [Authorize(Roles = "Admin")]
    public class AdminUsersController(IAdminUsersService usersService) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        private IActionResult ToActionResult<T>(AdminUsersResult<T> result) => result.Outcome switch
        {
            AdminUsersOutcome.Success => Ok(result.Data),
            AdminUsersOutcome.NotFound => NotFound(new { message = result.Message }),
            AdminUsersOutcome.Conflict => Conflict(new { message = result.Message }),
            _ => BadRequest(new { message = result.Message })
        };

        // GET /api/admin/users?role=All&search=&district=&status=All&page=1&pageSize=20
        [HttpGet]
        public async Task<IActionResult> GetUsers(
            [FromQuery] string? role,
            [FromQuery] string? search,
            [FromQuery] string? district,
            [FromQuery] string? status,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20,
            CancellationToken ct = default) =>
            ToActionResult(await usersService.GetUsersAsync(role, search, district, status, page, pageSize, ct));

        // GET /api/admin/users/export?role=&search=&district=&status=  – CSV of every matching user
        [HttpGet("export")]
        public async Task<IActionResult> ExportUsers(
            [FromQuery] string? role,
            [FromQuery] string? search,
            [FromQuery] string? district,
            [FromQuery] string? status,
            CancellationToken ct = default)
        {
            var result = await usersService.ExportUsersCsvAsync(GetCurrentUserId(), role, search, district, status, ct);
            if (result.Outcome != AdminUsersOutcome.Success)
                return ToActionResult(result);

            // UTF-8 BOM so Excel shows names like "Mukamana" with accents correctly
            var bytes = System.Text.Encoding.UTF8.GetPreamble()
                .Concat(System.Text.Encoding.UTF8.GetBytes(result.Data!))
                .ToArray();
            return File(bytes, "text/csv", $"agriflow-users-{DateTime.UtcNow:yyyyMMdd}.csv");
        }

        // POST /api/admin/users  – creates an Agent or Admin with a one-time temporary password
        [HttpPost]
        public async Task<IActionResult> CreateUser([FromBody] CreateAdminUserRequest req, CancellationToken ct)
        {
            var result = await usersService.CreateUserAsync(GetCurrentUserId(), req, ct);
            if (result.Outcome != AdminUsersOutcome.Success)
                return ToActionResult(result);

            return StatusCode(StatusCodes.Status201Created, result.Data);
        }

        // PUT /api/admin/users/{id}/role  – Agent <-> Admin only
        [HttpPut("{id:int}/role")]
        public async Task<IActionResult> ChangeRole(int id, [FromBody] ChangeUserRoleRequest req, CancellationToken ct) =>
            ToActionResult(await usersService.ChangeRoleAsync(GetCurrentUserId(), id, req, ct));

        // GET /api/admin/users/{id}  – details for the Edit pop-up
        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetUser(int id, CancellationToken ct) =>
            ToActionResult(await usersService.GetUserAsync(id, ct));

        // PUT /api/admin/users/{id}  – email, National ID and land UPI can't be changed
        [HttpPut("{id:int}")]
        public async Task<IActionResult> UpdateUser(int id, [FromBody] UpdateAdminUserRequest req, CancellationToken ct) =>
            ToActionResult(await usersService.UpdateUserAsync(GetCurrentUserId(), id, req, ct));

        // POST /api/admin/users/{id}/deactivate  – blocks sign-in and ends current sessions
        [HttpPost("{id:int}/deactivate")]
        public async Task<IActionResult> Deactivate(int id, [FromBody] DeactivateUserRequest req, CancellationToken ct) =>
            ToActionResult(await usersService.DeactivateUserAsync(GetCurrentUserId(), id, req, ct));

        // POST /api/admin/users/{id}/reactivate
        [HttpPost("{id:int}/reactivate")]
        public async Task<IActionResult> Reactivate(int id, CancellationToken ct) =>
            ToActionResult(await usersService.ReactivateUserAsync(GetCurrentUserId(), id, ct));

        // POST /api/admin/users/{id}/reset-password  – one-time temporary password, changed at next sign-in
        [HttpPost("{id:int}/reset-password")]
        public async Task<IActionResult> ResetPassword(int id, CancellationToken ct) =>
            ToActionResult(await usersService.ResetPasswordAsync(GetCurrentUserId(), id, ct));

        // POST /api/admin/users/{id}/reset-authenticator  – lost phone: link a new app at next sign-in
        [HttpPost("{id:int}/reset-authenticator")]
        public async Task<IActionResult> ResetAuthenticator(int id, CancellationToken ct) =>
            ToActionResult(await usersService.ResetAuthenticatorAsync(GetCurrentUserId(), id, ct));

        // POST /api/admin/users/{id}/unlock  – ends a lock from too many failed sign-ins
        [HttpPost("{id:int}/unlock")]
        public async Task<IActionResult> Unlock(int id, CancellationToken ct) =>
            ToActionResult(await usersService.UnlockAsync(GetCurrentUserId(), id, ct));

        // GET /api/admin/users/{id}/security  – sign-in state, recent attempts and activity
        [HttpGet("{id:int}/security")]
        public async Task<IActionResult> GetSecurity(int id, CancellationToken ct) =>
            ToActionResult(await usersService.GetSecurityAsync(id, ct));
    }
}
