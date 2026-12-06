namespace backend.Models.Harvest;

public sealed class RecordHarvestRequest
{
    public decimal ActualYield { get; set; }
    public string? YieldUnit { get; set; }
    public DateOnly? HarvestDate { get; set; }
    public string? Grade { get; set; }
}

public sealed class HarvestReservationPreview
{
    public int OrderItemId { get; init; }
    public int OrderId { get; init; }
    public string OrderNumber { get; init; } = string.Empty;
    public string BuyerName { get; init; } = string.Empty;
    public string City { get; init; } = string.Empty;
    public DateTime? ReservedAt { get; init; }
    public decimal ReservedQty { get; init; }
    public string Outcome { get; init; } = string.Empty;
    public decimal Allocated { get; init; }
    public decimal Shortfall { get; init; }
    public string? CancelType { get; init; }
}

public sealed class HarvestPreviewResponse
{
    public int BatchId { get; init; }
    public string BatchCode { get; init; } = string.Empty;
    public string CropName { get; init; } = string.Empty;
    public string Variety { get; init; } = string.Empty;
    public string? FieldName { get; init; }
    public DateOnly PlantingDate { get; init; }
    public string ListingCode { get; init; } = string.Empty;
    public string ListingUnit { get; init; } = string.Empty;
    public decimal ActualYield { get; init; }
    public decimal TotalReserved { get; init; }
    public decimal TotalAllocated { get; init; }
    public decimal TotalShortfall { get; init; }
    public decimal LeftToSell { get; init; }
    public string ListingStatus { get; init; } = string.Empty;
    public string WarningMessage { get; init; } = string.Empty;
    public IReadOnlyList<HarvestReservationPreview> Reservations { get; init; } = [];
}

public sealed class HarvestResponse
{
    public int BatchId { get; init; }
    public string BatchCode { get; init; } = string.Empty;
    public string ListingCode { get; init; } = string.Empty;
    public decimal ActualYield { get; init; }
    public string YieldUnit { get; init; } = string.Empty;
    public decimal LeftToSell { get; init; }
    public string ListingStatus { get; init; } = string.Empty;
    public int FilledCount { get; init; }
    public int PartlyCount { get; init; }
    public int CancelledCount { get; init; }
    public string Message { get; init; } = string.Empty;
}
