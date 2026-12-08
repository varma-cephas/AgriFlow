using System.Text.RegularExpressions;
using backend.Data;
using backend.Data.Entities;
using backend.Models.Auth;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    public partial class AccountService(
        AppDbContext db,
        ITokenService tokenService,
        IAuditLogService audit,
        INotificationService notifications) : IAccountService
    {
        private static readonly string[] Languages = ["Kinyarwanda", "English", "French"];
        private static readonly string[] OpenItemStatuses = ["Placed", "Confirmed", "Dispatched"];

        [GeneratedRegex(@"^\+?[0-9 ]{9,20}$")]
        private static partial Regex PhoneRegex();

        public async Task<AccountResult<AccountDto>> GetAsync(int userId, CancellationToken ct = default)
        {
            var user = await LoadAsync(userId, ct);
            if (user is null)
                return new(AccountOutcome.NotFound, "Account not found.");
            return new(AccountOutcome.Success, "OK", await ToDtoAsync(user, ct));
        }

        public async Task<AccountResult<AccountDto>> UpdateProfileAsync(int userId, UpdateMyProfileRequest req, CancellationToken ct = default)
        {
            var user = await LoadAsync(userId, ct);
            if (user is null)
                return new(AccountOutcome.NotFound, "Account not found.");

            var fullName = req.FullName?.Trim() ?? "";
            if (fullName.Length < 2 || fullName.Length > 100)
                return new(AccountOutcome.BadRequest, "Full name must be 2 to 100 characters.");

            var phone = string.IsNullOrWhiteSpace(req.Phone) ? null : req.Phone.Trim();
            if (phone is not null && !PhoneRegex().IsMatch(phone))
                return new(AccountOutcome.BadRequest, "Enter a valid phone number, e.g. +250 788 123 456.");
            if (phone is null && user.Role is "Farmer" or "Buyer")
                return new(AccountOutcome.BadRequest, "A phone number is required so buyers and farms can reach you.");

            string? language = null;
            if (user.FarmerProfile is not null && req.PreferredLanguage is not null)
            {
                language = Languages.FirstOrDefault(l => l.Equals(req.PreferredLanguage.Trim(), StringComparison.OrdinalIgnoreCase));
                if (language is null)
                    return new(AccountOutcome.BadRequest, "Preferred language must be Kinyarwanda, English or French.");
            }

            var changes = new List<string>();
            if (user.FullName != fullName) changes.Add($"name: {user.FullName} → {fullName}");
            if (user.Phone != phone) changes.Add($"phone: {user.Phone ?? "—"} → {phone ?? "—"}");
            if (language is not null && user.FarmerProfile!.PreferredLanguage != language)
                changes.Add($"language: {user.FarmerProfile.PreferredLanguage} → {language}");

            if (changes.Count > 0)
            {
                user.FullName = fullName;
                user.Phone = phone;
                if (language is not null) user.FarmerProfile!.PreferredLanguage = language;
                audit.Add(userId, "AppUser", userId.ToString(), "UpdatedOwnProfile", string.Join("; ", changes));
                await db.SaveChangesAsync(ct);
            }

            return new(AccountOutcome.Success, changes.Count > 0 ? "Profile updated." : "Nothing changed.", await ToDtoAsync(user, ct));
        }

        // Farmers only: the language their screens open in. Other roles keep the choice in the browser.
        public async Task<AccountResult<AccountDto>> SetLanguageAsync(int userId, SetLanguageRequest req, CancellationToken ct = default)
        {
            var user = await LoadAsync(userId, ct);
            if (user is null)
                return new(AccountOutcome.NotFound, "Account not found.");
            if (user.FarmerProfile is null)
                return new(AccountOutcome.BadRequest, "Only farmers have a saved language.");

            var language = Languages.FirstOrDefault(l => l.Equals(req.Language?.Trim(), StringComparison.OrdinalIgnoreCase));
            if (language is null)
                return new(AccountOutcome.BadRequest, "Language must be Kinyarwanda, English or French.");

            if (user.FarmerProfile.PreferredLanguage != language)
            {
                user.FarmerProfile.PreferredLanguage = language;
                await db.SaveChangesAsync(ct);
            }
            return new(AccountOutcome.Success, "Language saved.", await ToDtoAsync(user, ct));
        }

        public async Task<AccountResult<SessionRenewedResponse>> ChangePasswordAsync(int userId, ChangePasswordRequest req, CancellationToken ct = default)
        {
            var user = await LoadAsync(userId, ct);
            if (user is null)
                return new(AccountOutcome.NotFound, "Account not found.");
            if (string.IsNullOrEmpty(user.PasswordHash))
                return new(AccountOutcome.Forbidden, "This account has no password. It is managed by your agent.");

            if (!BCrypt.Net.BCrypt.Verify(req.CurrentPassword ?? "", user.PasswordHash))
            {
                audit.Add(userId, "AppUser", userId.ToString(), "ChangePassword", "Wrong current password", result: "Blocked");
                await db.SaveChangesAsync(ct);
                return new(AccountOutcome.BadRequest, "Your current password is not correct.");
            }

            var newPassword = req.NewPassword ?? "";
            if (newPassword.Length < 8 || newPassword.Length > 100)
                return new(AccountOutcome.BadRequest, "The new password must be 8 to 100 characters.");
            if (BCrypt.Net.BCrypt.Verify(newPassword, user.PasswordHash))
                return new(AccountOutcome.BadRequest, "The new password must be different from the current one.");

            user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(newPassword);
            user.SessionVersion++;
            audit.Add(userId, "AppUser", userId.ToString(), "ChangedPassword", $"{user.FullName} changed their password; other devices were signed out.");
            await db.SaveChangesAsync(ct);

            return new(AccountOutcome.Success, "Password changed.",
                new SessionRenewedResponse("Password changed. You were signed out on your other devices.", NewSession(user)));
        }

        public async Task<AccountResult<SessionRenewedResponse>> SignOutOtherDevicesAsync(int userId, CancellationToken ct = default)
        {
            var user = await LoadAsync(userId, ct);
            if (user is null)
                return new(AccountOutcome.NotFound, "Account not found.");

            user.SessionVersion++;
            audit.Add(userId, "AppUser", userId.ToString(), "SignedOutOtherDevices", $"{user.FullName} signed out all other devices.");
            await db.SaveChangesAsync(ct);

            return new(AccountOutcome.Success, "Signed out of other devices.",
                new SessionRenewedResponse("You were signed out on all your other devices.", NewSession(user)));
        }

        public async Task<AccountResult<bool>> CloseAsync(int userId, CloseAccountRequest req, CancellationToken ct = default)
        {
            var user = await LoadAsync(userId, ct);
            if (user is null)
                return new(AccountOutcome.NotFound, "Account not found.");

            var blocked = await CloseBlockedReasonAsync(user, ct);
            if (blocked is not null)
                return new(AccountOutcome.Conflict, blocked);

            if (string.IsNullOrEmpty(user.PasswordHash) || !BCrypt.Net.BCrypt.Verify(req.Password ?? "", user.PasswordHash))
            {
                audit.Add(userId, "AppUser", userId.ToString(), "CloseOwnAccount", "Wrong password", result: "Blocked");
                await db.SaveChangesAsync(ct);
                return new(AccountOutcome.BadRequest, "Your password is not correct.");
            }

            var reason = string.IsNullOrWhiteSpace(req.Reason) ? null : req.Reason.Trim();
            if (reason?.Length > 300)
                return new(AccountOutcome.BadRequest, "The reason must be 300 characters or fewer.");

            user.IsActive = false;
            user.SuspendedReason = reason is null ? "Closed by the user" : $"Closed by the user: {reason}";
            user.SessionVersion++;
            audit.Add(userId, "AppUser", userId.ToString(), "ClosedOwnAccount",
                $"{user.FullName} ({user.Role}) closed their account{(reason is null ? "" : $". Reason: {reason}")}");
            await notifications.NotifyAdminsAsync("AccountClosed", $"{user.FullName} closed their account",
                $"{user.Role}{(reason is null ? "" : $". Reason: {reason}")}. An admin can reactivate it from Users & roles.", "/admin/users", ct);
            await db.SaveChangesAsync(ct);

            return new(AccountOutcome.Success, "Your account is closed.", true);
        }

        // ---------- helpers ----------

        private Task<AppUser?> LoadAsync(int userId, CancellationToken ct) =>
            db.Users
                .Include(u => u.FarmerProfile)
                .Include(u => u.BuyerBusiness)
                .FirstOrDefaultAsync(u => u.Id == userId && u.IsActive, ct);

        private AuthResponse NewSession(AppUser user)
        {
            var status = AuthService.ResolveVerificationStatus(user);
            return new AuthResponse(tokenService.GenerateToken(user, status), user.Id, user.FullName, user.Email ?? "",
                user.Role, status, user.BuyerBusinessId);
        }

        private async Task<AccountDto> ToDtoAsync(AppUser user, CancellationToken ct)
        {
            var blocked = await CloseBlockedReasonAsync(user, ct);
            return new AccountDto(user.Id, user.FullName, user.Email, user.Phone, user.Role,
                user.FarmerProfile?.PreferredLanguage, user.CreatedAt, user.LastLoginAt, blocked is null, blocked);
        }

        private Task<string?> CloseBlockedReasonAsync(AppUser user, CancellationToken ct) => OpenObligationsAsync(db, user, ct);

        // Closing or erasing must not leave a buyer or a farm waiting on goods or money. Also used by PrivacyService.
        internal static async Task<string?> OpenObligationsAsync(AppDbContext db, AppUser user, CancellationToken ct)
        {
            switch (user.Role)
            {
                case "Admin":
                case "Agent":
                    return "Staff accounts are closed by an administrator. Ask an admin to deactivate yours.";

                case "Farmer":
                {
                    var openOrders = await db.OrderItems.AnyAsync(oi =>
                        oi.Listing.FarmerId == user.Id && OpenItemStatuses.Contains(oi.Status), ct);
                    if (openOrders)
                        return "You have orders that are not finished. Deliver or cancel them first.";
                    var unpaid = await db.Invoices.AnyAsync(i => i.Status == "Unpaid" &&
                        db.OrderItems.Any(oi => oi.OrderId == i.OrderId && oi.Listing.FarmerId == user.Id), ct);
                    if (unpaid)
                        return "Some of your invoices are not paid yet. Close the account once they are settled.";
                    var disputes = await db.Disputes.AnyAsync(d => d.Status == "Open" && d.OrderItem.Listing.FarmerId == user.Id, ct);
                    return disputes ? "You have an open dispute. Wait until an admin resolves it." : null;
                }

                case "Buyer":
                {
                    if (user.BuyerBusinessId is not int businessId) return null;
                    // Others in the business keep its orders going
                    var othersActive = await db.Users.AnyAsync(u =>
                        u.BuyerBusinessId == businessId && u.Id != user.Id && u.IsActive, ct);
                    if (othersActive) return null;

                    var openOrders = await db.OrderItems.AnyAsync(oi =>
                        oi.Order.BuyerBusinessId == businessId && OpenItemStatuses.Contains(oi.Status), ct);
                    if (openOrders)
                        return "Your business has orders that are not finished. Receive or cancel them first.";
                    var unpaid = await db.Invoices.AnyAsync(i => i.Status == "Unpaid" &&
                        db.Orders.Any(o => o.Id == i.OrderId && o.BuyerBusinessId == businessId), ct);
                    return unpaid ? "Your business has unpaid invoices. Pay them before closing the account." : null;
                }

                default:
                    return null;
            }
        }
    }
}
