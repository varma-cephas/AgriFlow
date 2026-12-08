namespace backend.Models.Notifications
{
    public record NotificationDto(
        long Id,
        string Type,
        string Title,
        string? Body,
        string? Link,
        bool IsRead,
        DateTime CreatedAt
    );

    public record NotificationListResponse(int UnreadCount, List<NotificationDto> Items);
}
