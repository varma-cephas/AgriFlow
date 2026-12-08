using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    [ApiController]
    [Route("api/admin/payments")]
    [Authorize(Roles = "Admin")]
    public class AdminPaymentsController(IAdminPaymentsService payments) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        private IActionResult ToActionResult<T>(AdminPaymentsResult<T> result) => result.Outcome switch
        {
            AdminPaymentsOutcome.Success => Ok(result.Data),
            AdminPaymentsOutcome.NotFound => NotFound(new { message = result.Message }),
            AdminPaymentsOutcome.Conflict => Conflict(new { message = result.Message }),
            _ => BadRequest(new { message = result.Message })
        };

        // GET /api/admin/payments?status=Pending|Confirmed|Rejected|All&page=&pageSize=
        [HttpGet]
        public async Task<IActionResult> GetPayments([FromQuery] AdminPaymentsQuery query, CancellationToken ct) =>
            ToActionResult(await payments.GetPaymentsAsync(query, ct));

        // POST /api/admin/payments/{id}/confirm  – marks the invoice paid
        [HttpPost("{id:int}/confirm")]
        public async Task<IActionResult> Confirm(int id, CancellationToken ct) =>
            ToActionResult(await payments.ConfirmAsync(GetCurrentUserId(), id, ct));

        // POST /api/admin/payments/{id}/reject  – { reason }; the invoice stays unpaid
        [HttpPost("{id:int}/reject")]
        public async Task<IActionResult> Reject(int id, [FromBody] RejectPaymentRequest? req, CancellationToken ct) =>
            ToActionResult(await payments.RejectAsync(GetCurrentUserId(), id, req?.Reason, ct));
    }
}
