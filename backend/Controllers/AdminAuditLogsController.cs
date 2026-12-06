using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers
{
    [ApiController]
    [Route("api/admin/audit-logs")]
    [Authorize(Roles = "Admin")]
    public class AdminAuditLogsController(IAdminAuditLogService auditLogService) : ControllerBase
    {
        [HttpGet]
        public async Task<IActionResult> GetAuditLogs(
            [FromQuery] AdminAuditLogQuery query, CancellationToken ct)
        {
            var result = await auditLogService.GetAuditLogsAsync(query, ct);
            return Ok(result);
        }

        [HttpGet("recent")]
        public async Task<IActionResult> GetRecentActivity(
            [FromQuery] int take = 8, CancellationToken ct = default)
        {
            var items = await auditLogService.GetRecentActivityAsync(take, ct);
            return Ok(items);
        }
    }
}
