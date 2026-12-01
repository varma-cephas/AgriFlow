using backend.Models.Buyer;

namespace backend.Services.Interfaces
{
    public interface IBuyerOrdersService
    {
        Task<BuyerOrdersResult<BuyerOrdersResponse>> GetOrdersAsync(
            int buyerUserId, BuyerOrdersQuery query, CancellationToken ct = default);

        Task<BuyerOrdersResult<string>> ExportOrdersCsvAsync(
            int buyerUserId, BuyerOrdersQuery query, CancellationToken ct = default);

        Task<BuyerOrdersResult<BuyerOrderDto>> CancelOrderAsync(
            int buyerUserId, int orderId, string? reason, CancellationToken ct = default);

        Task<BuyerOrdersResult<BuyerOrderDetailsDto>> GetOrderDetailsAsync(
            int buyerUserId, int orderId, CancellationToken ct = default);

        Task<BuyerOrdersResult<DeliveryCheckResultDto>> DeliveryCheckAsync(
            int buyerUserId, int orderId, DeliveryCheckRequest? req, CancellationToken ct = default);
    }
}
