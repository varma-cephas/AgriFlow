using backend.Data;
using backend.Data.Entities;
using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Services
{
    public class AdminAssignmentsService(AppDbContext db) : IAdminAssignmentsService
    {
        private const int MaxFarmersPerRequest = 200;
        private const string AuditEntity = "AgentFarmerAssignment";

        // =================================================================
        // GET overview
        // =================================================================

        public async Task<AssignmentsResult<AssignmentsOverviewResponse>> GetOverviewAsync(CancellationToken ct = default)
        {
            var agents = await db.Users
                .AsNoTracking()
                .Where(u => u.Role == "Agent")
                .OrderBy(u => u.FullName)
                .Select(u => new { u.Id, u.FullName, u.Email, u.Phone, u.JobTitle, u.IsActive, u.LastLoginAt })
                .ToListAsync(ct);

            var assigned = await db.AgentFarmerAssignments
                .AsNoTracking()
                .OrderBy(a => a.Farmer.User.FullName)
                .Select(a => new
                {
                    a.AgentId,
                    Farmer = new AssignedFarmerDto(
                        a.FarmerId,
                        a.Farmer.User.FullName,
                        a.Farmer.FarmName,
                        a.Farmer.District,
                        a.Farmer.Sector,
                        a.Farmer.VerificationStatus,
                        a.AssignedAt)
                })
                .ToListAsync(ct);

            var unassigned = await db.FarmerProfiles
                .AsNoTracking()
                .Where(f => !db.AgentFarmerAssignments.Any(a => a.FarmerId == f.UserId))
                .OrderBy(f => f.User.FullName)
                .Select(f => new UnassignedFarmerDto(
                    f.UserId, f.User.FullName, f.FarmName, f.District, f.Sector, f.VerificationStatus))
                .ToListAsync(ct);

            var farmersByAgent = assigned
                .GroupBy(a => a.AgentId)
                .ToDictionary(g => g.Key, g => g.Select(x => x.Farmer).ToList());

            var agentDtos = agents
                .Select(a =>
                {
                    var farmers = farmersByAgent.GetValueOrDefault(a.Id) ?? [];
                    return new AgentAssignmentsDto(
                        a.Id, a.FullName, a.Email, a.Phone, ExtractDistrict(a.JobTitle),
                        a.IsActive, a.LastLoginAt, farmers.Count, farmers);
                })
                .ToList();

            var activeAgents = agents.Count(a => a.IsActive);
            var avg = activeAgents == 0
                ? 0m
                : Math.Round((decimal)assigned.Count / activeAgents, 1, MidpointRounding.AwayFromZero);

            var kpis = new AssignmentKpisDto(assigned.Count, unassigned.Count, activeAgents, avg);

            return new(AssignmentsOutcome.Success, "OK",
                new AssignmentsOverviewResponse(kpis, agentDtos, unassigned));
        }

        // =================================================================
        // POST assign (new or move)
        // =================================================================

        public async Task<AssignmentsResult<AssignFarmersResponse>> AssignFarmersAsync(
            int adminUserId, AssignFarmersRequest req, CancellationToken ct = default)
        {
            if (req is null)
                return new(AssignmentsOutcome.BadRequest, "Request body is required.");

            if (req.AgentId <= 0)
                return new(AssignmentsOutcome.BadRequest, "agentId is required.");

            var farmerIds = (req.FarmerIds ?? []).Distinct().ToList();
            if (farmerIds.Count == 0)
                return new(AssignmentsOutcome.BadRequest, "farmerIds must contain at least one farmer.");

            if (farmerIds.Count > MaxFarmersPerRequest)
                return new(AssignmentsOutcome.BadRequest,
                    $"You can assign at most {MaxFarmersPerRequest} farmers per request.");

            if (farmerIds.Any(id => id <= 0))
                return new(AssignmentsOutcome.BadRequest, "farmerIds must be positive numbers.");

            var agent = await db.Users
                .AsNoTracking()
                .Where(u => u.Id == req.AgentId)
                .Select(u => new { u.Id, u.FullName, u.Role, u.IsActive })
                .FirstOrDefaultAsync(ct);

            if (agent is null)
                return new(AssignmentsOutcome.NotFound, "Agent not found.");

            if (agent.Role != "Agent")
                return new(AssignmentsOutcome.BadRequest, "The selected user is not an agent.");

            if (!agent.IsActive)
                return new(AssignmentsOutcome.BadRequest, "The selected agent is suspended.");

            var farmers = await db.FarmerProfiles
                .AsNoTracking()
                .Where(f => farmerIds.Contains(f.UserId))
                .Select(f => new { f.UserId, f.User.FullName })
                .ToDictionaryAsync(f => f.UserId, f => f.FullName, ct);

            var missing = farmerIds.Where(id => !farmers.ContainsKey(id)).ToList();
            if (missing.Count > 0)
                return new(AssignmentsOutcome.NotFound, $"Farmer(s) not found: {string.Join(", ", missing)}.");

            await using var tx = await db.Database.BeginTransactionAsync(ct);
            try
            {
                var existing = await db.AgentFarmerAssignments
                    .Where(a => farmerIds.Contains(a.FarmerId))
                    .Include(a => a.Agent)
                    .ToDictionaryAsync(a => a.FarmerId, ct);

                var now = DateTime.UtcNow;
                var results = new List<FarmerAssignmentResultDto>(farmerIds.Count);

                foreach (var farmerId in farmerIds)
                {
                    var farmerName = farmers[farmerId];

                    if (!existing.TryGetValue(farmerId, out var row))
                    {
                        db.AgentFarmerAssignments.Add(new AgentFarmerAssignment
                        {
                            AgentId = agent.Id,
                            FarmerId = farmerId,
                            AssignedByUserId = adminUserId,
                            AssignedAt = now
                        });

                        AddAudit(adminUserId, farmerId, "Assigned farmer to agent",
                            $"Farmer {farmerName} ({farmerId}) → agent {agent.FullName} ({agent.Id})");

                        results.Add(new(farmerId, farmerName, "New"));
                    }
                    else if (row.AgentId == agent.Id)
                    {
                        results.Add(new(farmerId, farmerName, "Unchanged"));
                    }
                    else
                    {
                        var previousAgentId = row.AgentId;
                        var previousAgentName = row.Agent.FullName;

                        // FarmerId is unique, so the existing row is replaced in place.
                        // Consent was given to the previous agent, so it is cleared.
                        row.AgentId = agent.Id;
                        row.AssignedByUserId = adminUserId;
                        row.AssignedAt = now;
                        row.ConsentRecordedAt = null;
                        row.ConsentPlace = null;

                        AddAudit(adminUserId, farmerId, "Moved farmer to agent",
                            $"Farmer {farmerName} ({farmerId}): agent {previousAgentName} ({previousAgentId}) → {agent.FullName} ({agent.Id})");

                        results.Add(new(farmerId, farmerName, "Moved", previousAgentId, previousAgentName));
                    }
                }

                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);

                return new(AssignmentsOutcome.Success, "Assignments saved.",
                    new AssignFarmersResponse(agent.Id, agent.FullName, results));
            }
            catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex))
            {
                await tx.RollbackAsync(ct);
                return new(AssignmentsOutcome.Conflict,
                    "One or more farmers were assigned by someone else at the same time. Reload and try again.");
            }
        }

        // =================================================================
        // DELETE assignment
        // =================================================================

        public async Task<AssignmentsResult<RemoveAssignmentResponse>> RemoveAssignmentAsync(
            int adminUserId, int farmerId, CancellationToken ct = default)
        {
            var row = await db.AgentFarmerAssignments
                .Include(a => a.Agent)
                .Include(a => a.Farmer).ThenInclude(f => f.User)
                .FirstOrDefaultAsync(a => a.FarmerId == farmerId, ct);

            if (row is null)
                return new(AssignmentsOutcome.NotFound, "This farmer has no agent assignment.");

            var previousAgentId = row.AgentId;

            await using var tx = await db.Database.BeginTransactionAsync(ct);

            db.AgentFarmerAssignments.Remove(row);
            AddAudit(adminUserId, farmerId, "Removed farmer assignment",
                $"Farmer {row.Farmer.User.FullName} ({farmerId}) removed from agent {row.Agent.FullName} ({previousAgentId})");

            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            return new(AssignmentsOutcome.Success, "Assignment removed.",
                new RemoveAssignmentResponse("Assignment removed.", farmerId, previousAgentId));
        }

        // =================================================================
        // Helpers
        // =================================================================

        // Agent district is stored in JobTitle as "Field agent · <District>" (same as AdminUsersService).
        private static string? ExtractDistrict(string? jobTitle)
        {
            if (string.IsNullOrWhiteSpace(jobTitle))
                return null;

            var idx = jobTitle.LastIndexOf('·');
            if (idx < 0 || idx == jobTitle.Length - 1)
                return null;

            var district = jobTitle[(idx + 1)..].Trim();
            return district.Length == 0 ? null : district;
        }

        private void AddAudit(int actorUserId, int farmerId, string action, string summary)
        {
            db.AuditLogs.Add(new AuditLog
            {
                ActorUserId = actorUserId,
                Entity = AuditEntity,
                EntityId = farmerId.ToString(),
                Action = action,
                Summary = summary.Length > 500 ? summary[..500] : summary,
                Result = "Success"
            });
        }

        private static bool IsUniqueConstraintViolation(DbUpdateException ex) =>
            ex.InnerException is SqlException { Number: 2601 or 2627 };
    }
}
