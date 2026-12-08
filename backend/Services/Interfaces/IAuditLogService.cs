namespace backend.Services.Interfaces
{
    public interface IAuditLogService
    {
        /// <summary>
        /// Adds an audit_log row to the current DbContext. It is saved by the caller's
        /// SaveChanges (and therefore inside the caller's transaction, if any).
        /// </summary>
        void Add(int actorUserId, string entity, string? entityId, string action, string? summary,
            string result = "Success", int? onBehalfOfFarmerId = null, string? severity = null);
    }
}
