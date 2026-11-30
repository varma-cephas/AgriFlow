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

        // POST /api/buyer/orders/{orderId}/cancel  – { reason }; only while the item is Placed
        [HttpPost("{orderId:int}/cancel")]
        public async Task<IActionResult> CancelOrder(int orderId, [FromBody] CancelOrderRequest req, CancellationToken ct) =>
            ToActionResult(await ordersService.CancelOrderAsync(GetCurrentUserId(), orderId, req?.Reason, ct));
    }
}
