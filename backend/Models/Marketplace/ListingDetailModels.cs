namespace backend.Models.Marketplace;

public record FarmTrackRecordDto(
    int OrdersDelivered,
    decimal? OnTimePercent,     // null when the farm has no delivery history yet
    decimal? RejectedPercent);

public record FarmReviewDto(int Stars, string? Comment, string Buyer, DateTime CreatedAt);

public record FarmRatingSummaryDto(
    decimal? Average,           // null until the farm has MinRatingsToShow ratings
    int Count,
    int MinRatingsToShow,
    IReadOnlyList<FarmReviewDto> Recent);   // newest comments that are not hidden; empty below MinRatingsToShow

public record ListingFarmDto(
    string FarmName,
    string FarmerName,
    string District,
    string Province,
    FarmTrackRecordDto TrackRecord,
    FarmRatingSummaryDto? Rating = null);

public record ListingTraceabilityDto(
    string? SeedVariety,
    string? SeedSupplier,
    DateOnly PlantingDate,
    DateOnly ExpectedHarvestDate,
    DateOnly? HarvestDate,
    decimal? HarvestAmount,
    string? HarvestUnit,
    DateTime ListedAt,
    string BatchCode,           // e.g. B-017
    string? FieldName);         // e.g. North field

public record ListingDetailDto(
    int Id,
    string Code,
    string Status,              // Available | Upcoming | SoldOut
    string Crop,
    string Grade,
    string? Description,
    decimal PricePerUnit,       // RWF
    string Unit,
    decimal? UnitSizeKg,
    decimal MinOrderQty,
    decimal AvailableQty,       // Available: stock now. Upcoming: estimated qty still unreserved. SoldOut: 0
    bool OpenForReservation,
    ListingTraceabilityDto Traceability,
    ListingFarmDto Farm);