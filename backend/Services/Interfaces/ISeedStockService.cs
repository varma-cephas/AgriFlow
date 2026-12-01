using backend.Models.SeedStock;

namespace backend.Services.Interfaces
{
    public interface ISeedStockService
    {
        Task<(bool success, string message, int? resolvedFarmerId, AppActorContext? context)> 
            ResolveActorAsync(int? userId, int? farmerId, CancellationToken ct);

        Task<(bool success, List<SeedStockItemDto> items)> 
            GetSeedStockAsync(int farmerId, CancellationToken ct);

        Task<(bool success, SeedStockItemDto? item)> 
            GetSeedStockByIdAsync(int id, int farmerId, CancellationToken ct);

        Task<(bool success, string message, SeedStockItemDto? item)> 
            CreateSeedStockAsync(int farmerId, int userId, string userRole, CreateSeedStockRequest req, CancellationToken ct);

        Task<(bool success, string message, SeedStockItemDto? item)> 
            UpdateSeedStockAsync(int id, int farmerId, int userId, string userRole, UpdateSeedStockRequest req, CancellationToken ct);

        Task<(bool success, string message, int? batchesCount)> 
            DeleteSeedStockAsync(int id, int farmerId, int userId, string userRole, CancellationToken ct);

        Task<LowStockSummaryDto> GetLowStockSummaryAsync(int farmerId, CancellationToken ct);
    }

    public record AppActorContext(
        int UserId,
        string FullName,
        string Role,
        int FarmerId
    );
}
