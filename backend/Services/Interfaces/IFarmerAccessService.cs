namespace backend.Services.Interfaces
{
    public enum FarmerAccessStatus
    {
        Allowed,
        FarmerNotFound,
        NotAssigned
    }

    public record FarmerAccessResult(FarmerAccessStatus Status, string? FarmerName = null);

    public interface IFarmerAccessService
    {
        /// <summary>
        /// Checks that the farmer exists and is assigned to the agent. When the agent is refused,
        /// writes an audit_log row with Result = 'Blocked' (actor = agent, OnBehalfOfFarmerId = farmer).
        /// </summary>
        Task<FarmerAccessResult> CheckAgentAccessAsync(int agentUserId, int farmerId, CancellationToken ct = default);
    }
}
