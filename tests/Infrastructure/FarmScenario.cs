using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using backend.Models.Harvest;
using backend.Models.Orders;
using backend.Models.PlantingBatch;
using backend.Models.Reservations;
using backend.Models.SeedStock;

namespace tests.Infrastructure
{
    /// <summary>
    /// Builds test data through the real API, the way a farmer and buyer would.
    /// Every call uses a unique seed variety, so tests don't step on each other.
    /// </summary>
    public static class FarmScenario
    {
        public const string Farmer = "farmer@agriflow.test";              // verified farm
        public const string Buyer = "buyer@agriflow.test";                // verified business
        public const string PendingBuyer = "pendingbuyer@agriflow.test";  // business waiting for verification
        public const string Agent = "agent@agriflow.test";                // assigned to one agent-registered farmer only
        public const string Admin = "admin@agriflow.test";

        public static DateOnly KigaliToday => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(2));

        public static async Task<int> CreateSeedStockAsync(HttpClient farmer, decimal quantity)
        {
            var response = await farmer.PostAsJsonAsync("/api/seed-stock",
                new CreateSeedStockRequest(null, "Tomato", $"T-{Guid.NewGuid():N}"[..20], quantity, "kg", "Test supplier"));
            await ExpectAsync(response, HttpStatusCode.Created);
            return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();
        }

        public static Task<HttpResponseMessage> PlantAsync(HttpClient farmer, int seedStockId, decimal seedUsed, decimal expectedYield,
            decimal price = 1000m, bool openForReservation = true, decimal minOrderQty = 1m) =>
            farmer.PostAsJsonAsync("/api/plantings", new RecordPlantingRequest(
                seedStockId, seedUsed, KigaliToday.AddDays(-30), "Test field", 0.5m,
                "kg", "A", price, minOrderQty, openForReservation, expectedYield));

        /// <summary>Seed stock + planting: an Upcoming listing buyers can reserve.</summary>
        public static async Task<RecordPlantingResponse> CreateUpcomingListingAsync(HttpClient farmer, decimal expectedYield, decimal price = 1000m,
            bool openForReservation = true, decimal minOrderQty = 1m)
        {
            var seedId = await CreateSeedStockAsync(farmer, 10m);
            var response = await PlantAsync(farmer, seedId, 2m, expectedYield, price, openForReservation, minOrderQty);
            await ExpectAsync(response, HttpStatusCode.Created);
            return (await response.Content.ReadFromJsonAsync<RecordPlantingResponse>())!;
        }

        /// <summary>Planting harvested with no reservations: an Available listing with <paramref name="quantity"/> to sell.</summary>
        public static async Task<RecordPlantingResponse> CreateAvailableListingAsync(HttpClient farmer, decimal quantity, decimal price = 1000m)
        {
            var planting = await CreateUpcomingListingAsync(farmer, quantity, price);
            var harvest = await HarvestAsync(farmer, planting.BatchId, quantity);
            await ExpectAsync(harvest, HttpStatusCode.OK);
            return planting;
        }

        public static Task<HttpResponseMessage> HarvestAsync(HttpClient farmer, int batchId, decimal actualYield) =>
            farmer.PostAsJsonAsync($"/api/plantings/{batchId}/harvest", new RecordHarvestRequest { ActualYield = actualYield });

        public static Task<HttpResponseMessage> ReserveAsync(HttpClient buyer, int listingId, decimal quantity) =>
            buyer.PostAsJsonAsync("/api/reservations", new ReserveRequest { ListingId = listingId, Quantity = quantity });

        public static Task<HttpResponseMessage> OrderAsync(HttpClient buyer, int listingId, decimal quantity) =>
            buyer.PostAsJsonAsync("/api/orders", new PlaceOrderRequest
            {
                ListingId = listingId,
                Quantity = quantity,
                DeliveryDate = KigaliToday.AddDays(3),
                DeliveryAddress = "Kimironko, Kigali"
            });

        /// <summary>Asserts the status code and shows the response body when it doesn't match.</summary>
        public static async Task ExpectAsync(HttpResponseMessage response, HttpStatusCode expected)
        {
            if (response.StatusCode != expected)
                Assert.Fail($"{response.RequestMessage?.Method} {response.RequestMessage?.RequestUri?.PathAndQuery}: expected {(int)expected}, got {(int)response.StatusCode}. Body: {await response.Content.ReadAsStringAsync()}");
        }
    }
}
