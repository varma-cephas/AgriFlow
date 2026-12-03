namespace backend.Models.PlantingBatch
{
    public record RecordPlantingRequest(
        int SeedStockId,
        decimal QuantityPlanted,
        DateOnly PlantingDate,
        string? FieldName,
        decimal? AreaHa,
        string Unit,
        string Grade,
        decimal PricePerUnit,
        decimal MinOrderQty,
        bool OpenForReservation,
        decimal ExpectedYield
    );
}
