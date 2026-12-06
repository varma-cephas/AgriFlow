namespace backend.Models.SeedStock
{
    public record SeedStockItemDto(
        int Id,
        int FarmerId,
        int CropId,
        string CropName,
        string Variety,
        string? Supplier,
        decimal Quantity,
        string Unit,
        string LastUpdated,
        int BatchesCount,
        bool LowStock,
        int MaturityDays
    );
}
