using System.Net;
using System.Net.Http.Json;
using backend.Models.Invoices;
using backend.Data.Entities;
using backend.Models.Buyer;
using backend.Models.Disputes;
using backend.Models.Farmer;
using Microsoft.EntityFrameworkCore;

namespace tests.Infrastructure
{
    /// <summary>
    /// Takes an order through its life the way the farmer and buyer would (order, confirm, dispatch,
    /// delivery check, dispute), and creates extra verified businesses when a test needs a second buyer.
    /// </summary>
    public static class OrderScenario
    {
        public record PlacedOrder(int OrderId, int ItemId);

        /// <summary>Places an order through the API and returns its order and item ids.</summary>
        public static async Task<PlacedOrder> PlaceAsync(SqlServerFixture fx, HttpClient buyer, int listingId, decimal quantity)
        {
            await FarmScenario.ExpectAsync(await FarmScenario.OrderAsync(buyer, listingId, quantity), HttpStatusCode.Created);
            return await LatestItemAsync(fx, listingId);
        }

        /// <summary>The newest order item on a listing (each test uses its own listing).</summary>
        public static async Task<PlacedOrder> LatestItemAsync(SqlServerFixture fx, int listingId)
        {
            await using var db = fx.CreateDbContext();
            var item = await db.OrderItems.AsNoTracking()
                .Where(i => i.ListingId == listingId)
                .OrderByDescending(i => i.Id)
                .FirstAsync();
            return new PlacedOrder(item.OrderId, item.Id);
        }

        public static Task<HttpResponseMessage> CancelAsync(HttpClient buyer, int orderId, string? reason) =>
            buyer.PostAsJsonAsync($"/api/buyer/orders/{orderId}/cancel", new CancelOrderRequest { Reason = reason });

        public static async Task ConfirmAsync(HttpClient farmer, int itemId, decimal quantity) =>
            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync($"/api/farmer/orders/{itemId}/confirm",
                new ConfirmFarmerOrderRequest { QuantityToSupply = quantity, DeliveryDate = DateTime.UtcNow.Date.AddDays(2) }), HttpStatusCode.OK);

        /// <summary>
        /// Order → confirm → dispatch → delivery check. The buyer accepts <paramref name="accepted"/> and
        /// rejects <paramref name="rejected"/>; the delivery check creates an Unpaid invoice.
        /// </summary>
        public static async Task<PlacedOrder> DeliveredAsync(SqlServerFixture fx, HttpClient farmer, HttpClient buyer,
            int listingId, decimal accepted, decimal rejected)
        {
            var quantity = accepted + rejected;
            var order = await PlaceAsync(fx, buyer, listingId, quantity);
            await ConfirmAsync(farmer, order.ItemId, quantity);
            await FarmScenario.ExpectAsync(await farmer.PostAsJsonAsync($"/api/farmer/orders/{order.ItemId}/dispatch",
                new DispatchFarmerOrderRequest { VehicleInfo = "RAD 123 A" }), HttpStatusCode.OK);
            await FarmScenario.ExpectAsync(await buyer.PostAsJsonAsync($"/api/buyer/orders/{order.OrderId}/delivery-check", new DeliveryCheckRequest
            {
                Items = [new DeliveryCheckItem
                {
                    OrderItemId = order.ItemId,
                    QtyAccepted = accepted,
                    QtyRejected = rejected,
                    RejectReason = rejected > 0 ? "Bruised" : null
                }]
            }), HttpStatusCode.OK);
            return order;
        }

        // The buyer reports a payment; it stays Pending until an admin confirms it
        public static Task<HttpResponseMessage> ReportPaymentAsync(HttpClient buyer, int invoiceId, string? reference = null) =>
            buyer.PostAsJsonAsync($"/api/invoices/{invoiceId}/pay", new PayInvoiceRequest
            {
                PaymentMethod = "MobileMoney",
                Reference = reference ?? $"MP{Guid.NewGuid():N}"[..14],
                PaidOn = DateOnly.FromDateTime(DateTime.UtcNow)
            });

        // Reports a payment and has the admin confirm it, so the invoice ends up Paid
        public static async Task<PaymentDto> PayAndConfirmAsync(HttpClient buyer, HttpClient admin, int invoiceId)
        {
            var report = await ReportPaymentAsync(buyer, invoiceId);
            await FarmScenario.ExpectAsync(report, HttpStatusCode.OK);
            var payment = (await report.Content.ReadFromJsonAsync<PaymentDto>())!;
            await FarmScenario.ExpectAsync(await admin.PostAsync($"/api/admin/payments/{payment.Id}/confirm", null), HttpStatusCode.OK);
            return payment;
        }

        public static Task<HttpResponseMessage> RaiseDisputeAsync(HttpClient farmer, int itemId, string statement = "The produce left the farm in good condition.") =>
            farmer.PostAsJsonAsync("/api/disputes", new RaiseDisputeRequest { OrderItemId = itemId, FarmerStatement = statement });

        public static Task<HttpResponseMessage> ResolveDisputeAsync(HttpClient admin, int disputeId, string outcome, string note = "Checked the delivery photos.") =>
            admin.PostAsJsonAsync($"/api/admin/disputes/{disputeId}/resolve", new ResolveDisputeRequest { Outcome = outcome, Note = note });

        private static readonly SemaphoreSlim OtherBuyerLock = new(1, 1);
        private static readonly System.Runtime.CompilerServices.ConditionalWeakTable<SqlServerFixture, string> OtherBuyers = new();

        /// <summary>
        /// A second verified business with one buyer user (same password as the seeded users), so a test can
        /// check that one business can't see or change another business's orders. Created once per test run
        /// and shared: each new user's sign-in costs 3 of the 10 auth requests a minute the API allows.
        /// Tests must not place orders as this buyer. Returns the user's email.
        /// </summary>
        public static async Task<string> OtherVerifiedBuyerAsync(SqlServerFixture fx)
        {
            await OtherBuyerLock.WaitAsync();
            try
            {
                if (!OtherBuyers.TryGetValue(fx, out var email))
                {
                    email = await CreateVerifiedBuyerAsync(fx);
                    OtherBuyers.Add(fx, email);
                }
                return email;
            }
            finally
            {
                OtherBuyerLock.Release();
            }
        }

        private static async Task<string> CreateVerifiedBuyerAsync(SqlServerFixture fx)
        {
            await using var db = fx.CreateDbContext();
            var seededBuyer = await db.Users.AsNoTracking().SingleAsync(u => u.Email == FarmScenario.Buyer);
            var suffix = Guid.NewGuid().ToString("N")[..8];

            var business = new BuyerBusiness
            {
                Name = $"Test Business {suffix}",
                BusinessType = "Restaurant",
                RdbCompanyCode = Random.Shared.Next(100_000_000, 999_999_999).ToString(),
                Address = "Remera, Kigali",
                City = "Kigali",
                VerificationStatus = "Verified",
                VerifiedAt = DateTime.UtcNow
            };
            var user = new AppUser
            {
                FullName = $"Test Buyer {suffix}",
                Email = $"buyer-{suffix}@agriflow.test",
                PasswordHash = seededBuyer.PasswordHash,
                Role = "Buyer",
                BuyerBusiness = business
            };
            db.Users.Add(user);
            await db.SaveChangesAsync();
            return user.Email;
        }
    }
}
