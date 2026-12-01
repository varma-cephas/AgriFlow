namespace backend.Models.Admin
{
    // ---------- Requests ----------

    public class AssignFarmersRequest
    {
        public int AgentId { get; set; }
        public List<int>? FarmerIds { get; set; }
    }

    // ---------- Responses ----------

    public record AssignmentKpisDto(
        int AssignedFarmers,
        int FarmersWithoutAgent,
        int ActiveAgents,
        decimal AvgFarmersPerAgent
    );

    public record AssignedFarmerDto(
        int FarmerId,
        string FullName,
        string FarmName,
        string District,
        string Sector,
        string VerificationStatus,
        DateTime AssignedAt
    );

    public record AgentAssignmentsDto(
        int Id,
        string FullName,
        string? Email,
        string? Phone,
        string? District,
        bool IsActive,
        DateTime? LastLoginAt,
        int FarmerCount,
        List<AssignedFarmerDto> Farmers
    );

    public record UnassignedFarmerDto(
        int FarmerId,
        string FullName,
        string FarmName,
        string District,
        string Sector,
        string VerificationStatus
    );

    public record AssignmentsOverviewResponse(
        AssignmentKpisDto Kpis,
        List<AgentAssignmentsDto> Agents,
        List<UnassignedFarmerDto> UnassignedFarmers
    );

    public record FarmerAssignmentResultDto(
        int FarmerId,
        string FarmerName,
        string Status,                 // New | Moved | Unchanged
        int? PreviousAgentId = null,
        string? PreviousAgentName = null
    );

    public record AssignFarmersResponse(
        int AgentId,
        string AgentName,
        List<FarmerAssignmentResultDto> Results
    );

    public record RemoveAssignmentResponse(
        string Message,
        int FarmerId,
        int PreviousAgentId
    );

    // ---------- Result wrapper ----------

    public enum AssignmentsOutcome { Success, BadRequest, NotFound, Conflict }

    public record AssignmentsResult<T>(AssignmentsOutcome Outcome, string Message, T? Data = default);
}
