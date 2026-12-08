using backend.Models.Invoices;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    [ApiController]
    [Authorize]
    public class InvoicesController(IInvoicesService invoicesService) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        private string GetCurrentRole() =>
            User.FindFirstValue(ClaimTypes.Role) ?? "";

        private IActionResult ToActionResult<T>(InvoicesResult<T> result) => result.Outcome switch
        {
            InvoicesOutcome.Success => Ok(result.Data),
            InvoicesOutcome.Forbidden => StatusCode(StatusCodes.Status403Forbidden, new { message = result.Message }),
            InvoicesOutcome.NotFound => NotFound(new { message = result.Message }),
            InvoicesOutcome.Conflict => Conflict(new { message = result.Message }),
            _ => BadRequest(new { message = result.Message })
        };

        // GET /api/buyer/invoices?status=Unpaid|Paid|All
        [HttpGet("api/buyer/invoices")]
        [Authorize(Roles = "Buyer")]
        public async Task<IActionResult> GetBuyerInvoices([FromQuery] InvoicesQuery query, CancellationToken ct) =>
            ToActionResult(await invoicesService.GetBuyerInvoicesAsync(GetCurrentUserId(), query, ct));

        // GET /api/farmer/invoices?status=Unpaid|Paid|All&farmerId=  (farmerId required for agents)
        [HttpGet("api/farmer/invoices")]
        [Authorize(Roles = "Farmer,Agent")]
        public async Task<IActionResult> GetFarmerInvoices([FromQuery] FarmerInvoicesQuery query, CancellationToken ct) =>
            ToActionResult(await invoicesService.GetFarmerInvoicesAsync(GetCurrentUserId(), GetCurrentRole(), query, ct));

        // GET /api/invoices/{id}  – buyer's business, farmer of the order, or Admin
        [HttpGet("api/invoices/{id:int}")]
        public async Task<IActionResult> GetInvoice(int id, CancellationToken ct) =>
            ToActionResult(await invoicesService.GetInvoiceDetailsAsync(GetCurrentUserId(), GetCurrentRole(), id, ct));

        // POST /api/invoices/{id}/pay  – { paymentMethod, reference, paidOn }; records a Pending payment for an admin to confirm
        [HttpPost("api/invoices/{id:int}/pay")]
        [Authorize(Roles = "Buyer")]
        public async Task<IActionResult> PayInvoice(int id, [FromBody] PayInvoiceRequest req, CancellationToken ct) =>
            ToActionResult(await invoicesService.PayInvoiceAsync(GetCurrentUserId(), id, req, ct));
    }
}
