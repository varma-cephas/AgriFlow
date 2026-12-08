using System.Security.Claims;
using backend.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    /// <summary>
    /// Runs after a JWT's signature and lifetime pass. Tokens last 8 hours, so without this
    /// a deactivated or banned user would keep working until their token ran out.
    /// It also refuses tokens from before a password change or "sign out other devices".
    /// </summary>
    public static class ActiveAccountCheck
    {
        public const string SessionVersionClaim = "sv";

        public static async Task OnTokenValidated(TokenValidatedContext context)
        {
            var rawId = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
            if (!int.TryParse(rawId, out var userId))
            {
                context.Fail("Token has no user id.");
                return;
            }

            var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
            var account = await db.Users
                .AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => new { u.IsActive, u.SessionVersion })
                .FirstOrDefaultAsync(context.HttpContext.RequestAborted);

            if (account is null || !account.IsActive)
            {
                context.Fail("Account is deactivated or no longer exists.");
                return;
            }

            // MFA pre-auth tokens carry no session version; they last 5 minutes and only reach the MFA endpoints
            var raw = context.Principal!.FindFirstValue(SessionVersionClaim);
            if (raw is not null && (!int.TryParse(raw, out var version) || version != account.SessionVersion))
                context.Fail("This session was signed out.");
        }
    }
}
