using backend.Data;
using backend.Data.Entities;
using backend.Models.Notifications;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    public class NotificationService(AppDbContext db) : INotificationService
    {
        // Column sizes from docs/agriFlow_schema.sql (notification)
        private const int TitleMaxLength = 150;
        private const int BodyMaxLength = 500;
        private const int MaxTake = 50;

        public void Notify(int userId, string type, string title, string? body = null, string? link = null)
        {
            db.Notifications.Add(new Notification
            {
                UserId = userId,
                Type = type,
                Title = Truncate(title, TitleMaxLength)!,
                Body = Truncate(body, BodyMaxLength),
                Link = link,
                CreatedAt = DateTime.UtcNow
            });
        }

        public async Task NotifyBusinessAsync(int businessId, string type, string title, string? body = null,
            string? link = null, CancellationToken ct = default)
        {
            var buyerIds = await db.Users
                .AsNoTracking()
                .Where(u => u.BuyerBusinessId == businessId && u.Role == "Buyer" && u.IsActive)
                .Select(u => u.Id)
                .ToListAsync(ct);
            foreach (var id in buyerIds)
                Notify(id, type, title, body, link);
        }

        public async Task NotifyAdminsAsync(string type, string title, string? body = null, string? link = null,
            CancellationToken ct = default)
        {
            var adminIds = await db.Users
                .AsNoTracking()
                .Where(u => u.Role == "Admin" && u.IsActive)
                .Select(u => u.Id)
                .ToListAsync(ct);
            foreach (var id in adminIds)
                Notify(id, type, title, body, link);
        }

        public async Task<NotificationListResponse> GetAsync(int userId, int take, CancellationToken ct = default)
        {
            take = Math.Clamp(take, 1, MaxTake);

            var items = await db.Notifications
                .AsNoTracking()
                .Where(n => n.UserId == userId)
                .OrderByDescending(n => n.CreatedAt)
                .ThenByDescending(n => n.Id)
                .Take(take)
                .Select(n => new NotificationDto(n.Id, n.Type, n.Title, n.Body, n.Link, n.IsRead, n.CreatedAt))
                .ToListAsync(ct);

            return new NotificationListResponse(await GetUnreadCountAsync(userId, ct), items);
        }

        public Task<int> GetUnreadCountAsync(int userId, CancellationToken ct = default) =>
            db.Notifications.CountAsync(n => n.UserId == userId && !n.IsRead, ct);

        public async Task<bool> MarkReadAsync(int userId, long notificationId, CancellationToken ct = default)
        {
            var updated = await db.Notifications
                .Where(n => n.Id == notificationId && n.UserId == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true), ct);
            return updated > 0;
        }

        public Task MarkAllReadAsync(int userId, CancellationToken ct = default) =>
            db.Notifications
                .Where(n => n.UserId == userId && !n.IsRead)
                .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true), ct);

        private static string? Truncate(string? value, int maxLength) =>
            value is null || value.Length <= maxLength ? value : value[..maxLength];
    }
}
