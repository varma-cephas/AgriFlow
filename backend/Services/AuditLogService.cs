using backend.Data;
using backend.Data.Entities;
using backend.Services.Interfaces;

namespace backend.Services
{
    /// <summary>
    /// The one place that writes audit_log rows. It only adds the row to the request's
    /// DbContext; the caller's SaveChanges / transaction saves it together with the change.
    /// The level comes from AuditSeverity unless the caller passes one; the IP is the request's.
    /// </summary>
    public class AuditLogService(AppDbContext db, IHttpContextAccessor http) : IAuditLogService
    {
        // Column sizes from docs/agriFlow_schema.sql (audit_log)
        private const int ActionMaxLength = 60;
        private const int SummaryMaxLength = 500;

        public void Add(int actorUserId, string entity, string? entityId, string action, string? summary,
            string result = "Success", int? onBehalfOfFarmerId = null, string? severity = null)
        {
            db.AuditLogs.Add(new AuditLog
            {
                ActorUserId = actorUserId,
                OnBehalfOfFarmerId = onBehalfOfFarmerId,
                Entity = entity,
                EntityId = entityId,
                Action = Truncate(action, ActionMaxLength)!,
                Summary = Truncate(summary, SummaryMaxLength),
                Result = result,
                Severity = severity ?? AuditSeverity.For(action, result),
                IpAddress = SecurityRules.ClientIp(http.HttpContext)
            });
        }

        private static string? Truncate(string? value, int maxLength) =>
            value is null || value.Length <= maxLength ? value : value[..maxLength];
    }
}
