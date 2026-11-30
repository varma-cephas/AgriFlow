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

        // GET /api/admin/users?role=All&search=&district=&page=1&pageSize=20
        [HttpGet]
        public async Task<IActionResult> GetUsers(
            [FromQuery] string? role,
            [FromQuery] string? search,
            [FromQuery] string? district,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20,
            CancellationToken ct = default) =>
            ToActionResult(await usersService.GetUsersAsync(role, search, district, page, pageSize, ct));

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
    }
}
