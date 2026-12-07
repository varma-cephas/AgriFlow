using backend.Data.Entities;
using backend.Models.Invoices;

namespace backend.Services
{
    // Payment methods, reference format and the DTO, shared by the buyer and admin sides
    public static class PaymentRules
    {
        public const int ReferenceMinLength = 4;
        public const int ReferenceMaxLength = 60;
        public const int RejectReasonMaxLength = 300;

        public static readonly string[] Methods = ["MobileMoney", "BankTransfer", "Cash"];

        public static string? ParseMethod(string? value)
        {
            var trimmed = value?.Trim();
            return Methods.FirstOrDefault(m => m.Equals(trimmed, StringComparison.OrdinalIgnoreCase));
        }

        // Upper case, no spaces or dashes, so "mp 2412-0001" and "MP24120001" count as the same reference
        public static string? NormalizeReference(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            var cleaned = new string(value.Where(c => !char.IsWhiteSpace(c) && c != '-').ToArray()).ToUpperInvariant();
            if (cleaned.Length < ReferenceMinLength || cleaned.Length > ReferenceMaxLength) return null;
            return cleaned.All(char.IsAsciiLetterOrDigit) ? cleaned : null;
        }

        // One receipt per confirmed payment, numbered from the payment's own Id so it is unique without a counter
        public static string ReceiptNumberFor(int paymentId) => $"RCT-{paymentId:00000}";

        public static string Label(string method) => method switch
        {
            "MobileMoney" => "Mobile money",
            "BankTransfer" => "Bank transfer",
            "Cash" => "Cash",
            _ => method
        };

        public static PaymentDto ToDto(Payment p) =>
            new(p.Id, p.InvoiceId, p.Amount, p.Method, p.Reference, p.PaidOn, p.Status, p.SubmittedAt, p.ReviewedAt, p.RejectReason, p.ReceiptNumber);
    }
}
