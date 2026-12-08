using backend.Models.Notifications;

namespace backend.Services.Interfaces
{
    /// <summary>
    /// In-app notifications. The Notify methods only add rows to the request's DbContext,
    /// like IAuditLogService: the caller's SaveChanges saves them together with the change.
    /// </summary>
    public interface INotificationService
    {
        void Notify(int userId, string type, string title, string? body = null, string? link = null);

        // Every active buyer user of the business
        Task NotifyBusinessAsync(int businessId, string type, string title, string? body = null, string? link = null,
            CancellationToken ct = default);

        // Every active admin
        Task NotifyAdminsAsync(string type, string title, string? body = null, string? link = null,
            CancellationToken ct = default);

        Task<NotificationListResponse> GetAsync(int userId, int take, CancellationToken ct = default);

        Task<int> GetUnreadCountAsync(int userId, CancellationToken ct = default);

        Task<bool> MarkReadAsync(int userId, long notificationId, CancellationToken ct = default);

        Task MarkAllReadAsync(int userId, CancellationToken ct = default);
    }
}
