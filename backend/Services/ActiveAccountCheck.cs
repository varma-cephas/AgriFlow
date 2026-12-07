using System.Security.Claims;
using backend.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    /// <summary>
    /// Runs after a JWT's signature and lifetime pass. Tokens last 8 hours, so without this
    /// a deactivated or banned user would keep working until their token ran out.
    /// </summary>
    public static class ActiveAccountCheck
    {
        public static async Task OnTokenValidated(TokenValidatedContext context)
        {
            var raw = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
            if (!int.TryParse(raw, out var userId))
            {
                context.Fail("Token has no user id.");
                return;
            }

            var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
            var isActive = await db.Users
                .AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => (bool?)u.IsActive)
                .FirstOrDefaultAsync(context.HttpContext.RequestAborted);

            if (isActive != true)
                context.Fail("Account is deactivated or no longer exists.");
        }
    }
}
