namespace backend.Models.SeedStock
{
    public record CreateSeedStockRequest(
        int? CropId,
        string? CropName,
        string Variety,
        decimal Quantity,
        string? Unit,
        string? Supplier
    );

    public record UpdateSeedStockRequest(
        int? CropId,
        string? CropName,
        string Variety,
        decimal Quantity,
        string? Unit,
        string? Supplier
    );
}
