namespace backend.Models.SeedStock
{
    public record LowStockSummaryDto(
        int LowStockCount,
        List<LowStockItemDto> Items
    );

    public record LowStockItemDto(
        int SeedStockId,
        int FarmerId,
        string FarmerName,
        string CropName,
        string Variety,
        decimal Quantity,
        string Unit
    );
}
