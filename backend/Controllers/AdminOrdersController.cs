using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers
{
    [ApiController]
    [Route("api/admin/orders")]
    [Authorize(Roles = "Admin")]
    public class AdminOrdersController(IAdminOrdersService adminOrdersService) : ControllerBase
    {
        // GET /api/admin/orders?status=&buyer=&farm=&from=&to=&search=&page=
        [HttpGet]
        public async Task<IActionResult> GetOrders([FromQuery] AdminOrdersQuery query, CancellationToken ct)
        {
            var result = await adminOrdersService.GetOrdersAsync(query, ct);
            return result.Outcome == AdminOrdersOutcome.Success
                ? Ok(result.Data)
                : BadRequest(new { message = result.Message });
        }
    }
}
