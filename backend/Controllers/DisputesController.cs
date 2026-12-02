using backend.Models.Disputes;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    [ApiController]
    [Authorize]
    public class DisputesController(IDisputesService disputesService) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        private string GetCurrentRole() =>
            User.FindFirstValue(ClaimTypes.Role) ?? "";

        private IActionResult ToActionResult<T>(DisputesResult<T> result) => result.Outcome switch
        {
            DisputesOutcome.Success => Ok(result.Data),
            DisputesOutcome.Created => StatusCode(StatusCodes.Status201Created, result.Data),
            DisputesOutcome.Forbidden => StatusCode(StatusCodes.Status403Forbidden, new { message = result.Message }),
            DisputesOutcome.NotFound => NotFound(new { message = result.Message }),
            DisputesOutcome.Conflict => Conflict(new { message = result.Message }),
            _ => BadRequest(new { message = result.Message })
        };

        // POST /api/disputes  – { orderItemId, farmerStatement, farmerId? }  (farmerId required for agents)
        [HttpPost("api/disputes")]
        [Authorize(Roles = "Farmer,Agent")]
        public async Task<IActionResult> Raise([FromBody] RaiseDisputeRequest req, CancellationToken ct) =>
            ToActionResult(await disputesService.RaiseAsync(GetCurrentUserId(), GetCurrentRole(), req, ct));

        // PUT /api/disputes/{id}/buyer-statement  – { statement }
        [HttpPut("api/disputes/{id:int}/buyer-statement")]
        [Authorize(Roles = "Buyer")]
        public async Task<IActionResult> AddBuyerStatement(int id, [FromBody] BuyerStatementRequest req, CancellationToken ct) =>
            ToActionResult(await disputesService.AddBuyerStatementAsync(GetCurrentUserId(), id, req, ct));

        // GET /api/farmer/disputes?farmerId=  – delivered items with a rejected quantity + latest dispute
        [HttpGet("api/farmer/disputes")]
        [Authorize(Roles = "Farmer,Agent")]
        public async Task<IActionResult> GetFarmerDisputes([FromQuery] FarmerDisputesQuery query, CancellationToken ct) =>
            ToActionResult(await disputesService.GetFarmerDisputesAsync(GetCurrentUserId(), GetCurrentRole(), query, ct));

        // GET /api/buyer/orders/{orderId}/disputes  – disputes on an order of the buyer's business
        [HttpGet("api/buyer/orders/{orderId:int}/disputes")]
        [Authorize(Roles = "Buyer")]
        public async Task<IActionResult> GetBuyerOrderDisputes(int orderId, CancellationToken ct) =>
            ToActionResult(await disputesService.GetBuyerOrderDisputesAsync(GetCurrentUserId(), orderId, ct));

        // GET /api/admin/disputes?status=Open|Resolved|All
        [HttpGet("api/admin/disputes")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> GetAdminDisputes([FromQuery] AdminDisputesQuery query, CancellationToken ct) =>
            ToActionResult(await disputesService.GetAdminDisputesAsync(query, ct));

        // POST /api/admin/disputes/{id}/resolve  – { outcome: BuyerCheck|FarmSide|Split, note }
        [HttpPost("api/admin/disputes/{id:int}/resolve")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> Resolve(int id, [FromBody] ResolveDisputeRequest req, CancellationToken ct) =>
            ToActionResult(await disputesService.ResolveAsync(GetCurrentUserId(), id, req, ct));
    }
}
