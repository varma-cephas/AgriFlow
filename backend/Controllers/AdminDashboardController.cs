using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers
{
    [ApiController]
    [Route("api/admin/dashboard")]
    [Authorize(Roles = "Admin")]
    public class AdminDashboardController(IAdminDashboardService dashboardService) : ControllerBase
    {
        // GET /api/admin/dashboard
        [HttpGet]
        public async Task<IActionResult> Get(CancellationToken ct) =>
            Ok(await dashboardService.GetAsync(ct));
    }
}
