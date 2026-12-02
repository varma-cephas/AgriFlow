namespace backend.Models.Admin
{
    public class AdminAuditLogQuery
    {
        public string? Search { get; set; }
        public string? Entity { get; set; }
        public string? Role { get; set; }
        public string? Result { get; set; }
        public DateTime? From { get; set; }
        public DateTime? To { get; set; }
        public int Page { get; set; } = 1;
        public int PageSize { get; set; } = 25;
    }

    public record AdminAuditLogItemDto(
        long Id,
        DateTime At,
        int ActorUserId,
        string ActorName,
        string ActorRole,
        int? OnBehalfOfFarmerId,
        string? OnBehalfOfFarmName,
        string Entity,
        string? EntityId,
        string Action,
        string? Summary,
        string Result
    );

    public record AdminAuditLogPagedResponse(
        IReadOnlyList<AdminAuditLogItemDto> Items,
        int TotalCount,
        int Page,
        int PageSize
    );
}
