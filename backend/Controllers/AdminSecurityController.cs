using backend.Models.Admin;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers
{
    [ApiController]
    [Route("api/admin/security")]
    [Authorize(Roles = "Admin")]
    public class AdminSecurityController(IAdminSecurityService securityService) : ControllerBase
    {
        // GET /api/admin/security/overview?hours=24  – alerts and counts for the period
        [HttpGet("overview")]
        public async Task<IActionResult> GetOverview([FromQuery] int hours = SecurityRules.DefaultAlertHours,
            CancellationToken ct = default) =>
            Ok(await securityService.GetOverviewAsync(hours, ct));

        // GET /api/admin/security/sign-ins?outcome=Failed&search=&page=1&pageSize=25
        [HttpGet("sign-ins")]
        public async Task<IActionResult> GetSignIns([FromQuery] SignInAttemptQuery query, CancellationToken ct) =>
            Ok(await securityService.GetSignInsAsync(query, ct));
    }
}
