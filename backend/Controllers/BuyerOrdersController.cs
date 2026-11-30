using backend.Models.Buyer;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    [ApiController]
    [Route("api/buyer/orders")]
    [Authorize(Roles = "Buyer")]
    public class BuyerOrdersController(IBuyerOrdersService ordersService) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        private IActionResult ToActionResult<T>(BuyerOrdersResult<T> result) => result.Outcome switch
        {
            BuyerOrdersOutcome.Success => Ok(result.Data),
            BuyerOrdersOutcome.Forbidden => StatusCode(StatusCodes.Status403Forbidden, new { message = result.Message }),
            BuyerOrdersOutcome.NotFound => NotFound(new { message = result.Message }),
            BuyerOrdersOutcome.Conflict => Conflict(new { message = result.Message }),
            _ => BadRequest(new { message = result.Message })
        };

        // GET /api/buyer/orders?status=All&search=&farm=&from=&to=&page=1
        [HttpGet]
        public async Task<IActionResult> GetOrders([FromQuery] BuyerOrdersQuery query, CancellationToken ct) =>
            ToActionResult(await ordersService.GetOrdersAsync(GetCurrentUserId(), query, ct));

        // GET /api/buyer/orders/export?status=&search=&farm=&from=&to=  – CSV of every matching order
        [HttpGet("export")]
        public async Task<IActionResult> ExportOrders([FromQuery] BuyerOrdersQuery query, CancellationToken ct)
        {
            var result = await ordersService.ExportOrdersCsvAsync(GetCurrentUserId(), query, ct);
            if (result.Outcome != BuyerOrdersOutcome.Success)
                return ToActionResult(result);

            // UTF-8 BOM so Excel opens accented farm names correctly
            var bytes = System.Text.Encoding.UTF8.GetPreamble()
                .Concat(System.Text.Encoding.UTF8.GetBytes(result.Data!))
                .ToArray();
            return File(bytes, "text/csv", $"agriflow-orders-{DateTime.UtcNow:yyyyMMdd}.csv");
        }

        // POST /api/buyer/orders/{orderId}/cancel  – { reason }; only while the item is Placed
        [HttpPost("{orderId:int}/cancel")]
        public async Task<IActionResult> CancelOrder(int orderId, [FromBody] CancelOrderRequest req, CancellationToken ct) =>
            ToActionResult(await ordersService.CancelOrderAsync(GetCurrentUserId(), orderId, req?.Reason, ct));

        // GET /api/buyer/orders/{orderId}  – order details, items, timeline and invoice
        [HttpGet("{orderId:int}")]
        public async Task<IActionResult> GetOrderDetails(int orderId, CancellationToken ct) =>
            ToActionResult(await ordersService.GetOrderDetailsAsync(GetCurrentUserId(), orderId, ct));

        // POST /api/buyer/orders/{orderId}/delivery-check  – { items: [{ orderItemId, qtyAccepted, qtyRejected, rejectReason, note }] }
        [HttpPost("{orderId:int}/delivery-check")]
        public async Task<IActionResult> DeliveryCheck(int orderId, [FromBody] DeliveryCheckRequest req, CancellationToken ct) =>
            ToActionResult(await ordersService.DeliveryCheckAsync(GetCurrentUserId(), orderId, req, ct));
    }
}
