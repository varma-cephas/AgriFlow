using backend.Models.Harvest;

namespace backend.Services.Interfaces;

public interface IHarvestService
{
    Task<(bool Success, string Message, int? FarmerId, AppActorContext? Actor)> ResolveActorAsync(
        int? userId, int? farmerId, CancellationToken ct);

    Task<(bool Success, string Message, HarvestPreviewResponse? Preview)> GetPreviewAsync(
        int batchId, decimal actualYield, string? yieldUnit, int farmerId, int? actorUserId, CancellationToken ct);

    Task<(bool Success, string Message, HarvestResponse? Response)> RecordHarvestAsync(
        int batchId, int farmerId, int actorUserId, string actorRole, RecordHarvestRequest request,
        CancellationToken ct);
}
