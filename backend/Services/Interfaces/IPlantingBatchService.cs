using backend.Models.PlantingBatch;
using backend.Services.Interfaces;

namespace backend.Services.Interfaces
{
    public interface IPlantingBatchService
    {
        Task<(bool success, string message, int? resolvedFarmerId, AppActorContext? context)>
            ResolveActorAsync(int? userId, int? farmerId, CancellationToken ct);

        Task<(bool success, RecordPlantingResponse? result, InsufficientSeedResponse? insufficientSeed, string? errorMessage)>
            RecordPlantingAsync(
                int farmerId,
                AppActorContext actor,
                RecordPlantingRequest request,
                CancellationToken ct);

        Task<(bool success, InsufficientSeedResponse? insufficientSeed)>
            ValidateSeedAvailabilityAsync(
                int farmerId,
                int seedStockId,
                decimal quantityPlanted,
                CancellationToken ct);

        Task<(bool success, PlantingListResponse? result, string? errorMessage)>
            ListPlantingsAsync(int farmerId, string? status, CancellationToken ct);

        Task<PlantingDetailResponse?> GetPlantingDetailAsync(int batchId, int farmerId, CancellationToken ct);
    }
}
