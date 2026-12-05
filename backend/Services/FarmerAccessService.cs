using backend.Data;
using backend.Data.Entities;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    public class FarmerAccessService(AppDbContext db, IHttpContextAccessor httpContextAccessor) : IFarmerAccessService
    {
        public const string NotAssignedMessage = "This farmer isn't assigned to you.";
        public const string FarmerNotFoundMessage = "Farmer not found.";

        public async Task<FarmerAccessResult> CheckAgentAccessAsync(int agentUserId, int farmerId, CancellationToken ct = default)
        {
            var farmerName = await db.FarmerProfiles
                .AsNoTracking()
                .Where(fp => fp.UserId == farmerId)
                .Select(fp => fp.User.FullName)
                .FirstOrDefaultAsync(ct);

            if (farmerName is null)
                return new FarmerAccessResult(FarmerAccessStatus.FarmerNotFound);

            var isAssigned = await db.AgentFarmerAssignments
                .AsNoTracking()
                .AnyAsync(a => a.AgentId == agentUserId && a.FarmerId == farmerId, ct);

            if (isAssigned)
                return new FarmerAccessResult(FarmerAccessStatus.Allowed, farmerName);

            db.AuditLogs.Add(new AuditLog
            {
                ActorUserId = agentUserId,
                OnBehalfOfFarmerId = farmerId,
                Entity = "Farmer",
                EntityId = farmerId.ToString(),
                Action = AttemptedAction(),
                Summary = $"Blocked: {farmerName} is not assigned to this agent.",
                Result = "Blocked"
            });
            await db.SaveChangesAsync(ct);

            return new FarmerAccessResult(FarmerAccessStatus.NotAssigned, farmerName);
        }

        // e.g. "POST /api/seed-stock" – the request the agent tried to make (audit_log.Action is 60 chars max)
        private string AttemptedAction()
        {
            var request = httpContextAccessor.HttpContext?.Request;
            var action = request is null ? "Access farmer records" : $"{request.Method} {request.Path}";
            return action.Length <= 60 ? action : action[..60];
        }
    }
}
