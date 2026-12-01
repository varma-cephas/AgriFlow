using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    [ApiController]
    [Route("api/admin/assignments")]
    [Authorize(Roles = "Admin")]
    public class AdminAssignmentsController(IAdminAssignmentsService assignmentsService) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        private IActionResult ToActionResult<T>(AssignmentsResult<T> result) => result.Outcome switch
        {
            AssignmentsOutcome.Success => Ok(result.Data),
            AssignmentsOutcome.NotFound => NotFound(new { message = result.Message }),
            AssignmentsOutcome.Conflict => Conflict(new { message = result.Message }),
            _ => BadRequest(new { message = result.Message })
        };

        // GET /api/admin/assignments  – agents with their farmers, unassigned farmers, KPIs
        [HttpGet]
        public async Task<IActionResult> GetAssignments(CancellationToken ct) =>
            ToActionResult(await assignmentsService.GetOverviewAsync(ct));

        // POST /api/admin/assignments  – { agentId, farmerIds: [] }; new or moved per farmer
        [HttpPost]
        public async Task<IActionResult> AssignFarmers([FromBody] AssignFarmersRequest req, CancellationToken ct) =>
            ToActionResult(await assignmentsService.AssignFarmersAsync(GetCurrentUserId(), req, ct));

        // DELETE /api/admin/assignments/{farmerId}  – remove the farmer's agent
        [HttpDelete("{farmerId:int}")]
        public async Task<IActionResult> RemoveAssignment(int farmerId, CancellationToken ct) =>
            ToActionResult(await assignmentsService.RemoveAssignmentAsync(GetCurrentUserId(), farmerId, ct));
    }
}
