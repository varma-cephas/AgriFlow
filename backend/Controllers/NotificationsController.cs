using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace backend.Controllers
{
    // The signed-in user's own notifications (any role)
    [ApiController]
    [Route("api/notifications")]
    [Authorize]
    public class NotificationsController(INotificationService notifications) : ControllerBase
    {
        private int GetCurrentUserId() =>
            int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        // GET /api/notifications?take=20  – newest first, with the unread count
        [HttpGet]
        public async Task<IActionResult> Get([FromQuery] int take = 20, CancellationToken ct = default) =>
            Ok(await notifications.GetAsync(GetCurrentUserId(), take, ct));

        // GET /api/notifications/unread-count  – for the bell badge
        [HttpGet("unread-count")]
        public async Task<IActionResult> UnreadCount(CancellationToken ct) =>
            Ok(new { unreadCount = await notifications.GetUnreadCountAsync(GetCurrentUserId(), ct) });

        [HttpPost("{id:long}/read")]
        public async Task<IActionResult> MarkRead(long id, CancellationToken ct) =>
            await notifications.MarkReadAsync(GetCurrentUserId(), id, ct)
                ? NoContent()
                : NotFound(new { message = "Notification not found." });

        [HttpPost("read-all")]
        public async Task<IActionResult> MarkAllRead(CancellationToken ct)
        {
            await notifications.MarkAllReadAsync(GetCurrentUserId(), ct);
            return NoContent();
        }
    }
}
