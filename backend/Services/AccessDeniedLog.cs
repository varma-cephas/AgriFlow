using System.Security.Claims;
using backend.Data;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authentication.JwtBearer;

namespace backend.Services
{
    /// <summary>
    /// Logs a signed-in request refused with 403 (for example a farmer opening an admin page).
    /// Sign-in steps in progress (MFA pre-auth tokens) are expected to be refused and aren't logged.
    /// </summary>
    public static class AccessDeniedLog
    {
        public static async Task OnForbidden(ForbiddenContext context)
        {
            var principal = context.HttpContext.User;
            if (principal.HasClaim("token_use", "mfa_preauth"))
                return;

            if (!int.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
                return;

            var services = context.HttpContext.RequestServices;
            var db = services.GetRequiredService<AppDbContext>();
            var audit = services.GetRequiredService<IAuditLogService>();
            var request = context.HttpContext.Request;
            var role = principal.FindFirstValue(ClaimTypes.Role) ?? "user";

            audit.Add(userId, "Endpoint", null, "AccessDenied",
                $"{role} was refused {request.Method} {request.Path}", result: "Blocked");

            try
            {
                await db.SaveChangesAsync(context.HttpContext.RequestAborted);
            }
            catch (Exception ex)
            {
                // Logging must never turn the 403 into a 500
                services.GetRequiredService<ILogger<ForbiddenContext>>()
                    .LogWarning(ex, "Could not record AccessDenied for user {UserId}", userId);
            }
        }
    }
}
