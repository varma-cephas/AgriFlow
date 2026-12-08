using backend.Data;
using backend.Data.Entities;
using backend.Models.Admin;
using backend.Models.Auth;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using System.Text.RegularExpressions;

namespace backend.Services
{
    public partial class AdminVerificationService(AppDbContext db, IAuditLogService audit, INotificationService notifications) : IAdminVerificationService
    {
        private const int MaxReasonLength = 500;
        private const int MaxNoteLength = 500;

        private static readonly string[] BusinessStatuses = ["Pending", "Verified", "Rejected"];
        private static readonly string[] FarmStatuses = ["Unverified", "Verified", "Rejected"];

        [GeneratedRegex(@"^\d{9}$")]
        private static partial Regex RdbCodeRegex();

        // =================================================================
        // Businesses
        // =================================================================

        public async Task<VerificationResult<BusinessVerificationListResponse>> GetBusinessesAsync(
            string? status, CancellationToken ct = default)
        {
            var normalized = NormalizeStatus(status, "Pending", BusinessStatuses);
            if (normalized is null)
                return new(VerificationOutcome.BadRequest, "Status must be Pending, Verified or Rejected.");

            var countsByStatus = await db.BuyerBusinesses
                .AsNoTracking()
                .GroupBy(b => b.VerificationStatus)
                .Select(g => new { Status = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.Status, x => x.Count, ct);

            // Names (trimmed, case-insensitive) used by more than one business
            var duplicateNames = (await db.BuyerBusinesses
                    .AsNoTracking()
                    .GroupBy(b => b.Name.Trim().ToLower())
                    .Where(g => g.Count() > 1)
                    .Select(g => g.Key)
                    .ToListAsync(ct))
                .ToHashSet();

            var rows = await db.BuyerBusinesses
                .AsNoTracking()
                .Where(b => b.VerificationStatus == normalized)
                .OrderBy(b => b.CreatedAt)
                .Select(b => new
                {
                    b.Id,
                    b.Name,
                    b.BusinessType,
                    b.RdbCompanyCode,
                    b.Address,
                    b.City,
                    BusinessPhone = b.Phone,
                    b.CreatedAt,
                    b.VerificationStatus,
                    b.VerifiedByUserId,
                    b.VerifiedAt,
                    b.RejectionReason,
                    b.RejectionCount,
                    Documents = db.VerificationDocuments
                        .Where(d => d.BuyerBusinessId == b.Id)
                        .OrderBy(d => d.Type)
                        .Select(d => new VerificationDocumentDto(d.Id, d.Type, d.FileName, d.ContentType, d.SizeBytes, d.UploadedAt))
                        .ToList(),
                    Contact = b.Users
                        .Where(u => u.Role == "Buyer")
                        .OrderBy(u => u.Id)
                        .Select(u => new { u.FullName, u.Email, u.Phone })
                        .FirstOrDefault()
                })
                .ToListAsync(ct);

            var items = rows.Select(r => new BusinessVerificationItemDto(
                r.Id,
                r.Name,
                r.BusinessType,
                r.RdbCompanyCode,
                r.Address,
                r.City,
                r.Contact?.FullName,
                r.Contact?.Email,
                string.IsNullOrWhiteSpace(r.Contact?.Phone) ? r.BusinessPhone : r.Contact!.Phone,
                r.CreatedAt,
                r.VerificationStatus,
                r.VerifiedByUserId,
                r.VerifiedAt,
                r.RejectionReason,
                new BusinessChecksDto(
                    RdbCodeRegex().IsMatch(r.RdbCompanyCode.Trim()),
                    duplicateNames.Contains(r.Name.Trim().ToLower())),
                r.RejectionCount,
                r.Documents
            )).ToList();

            var counts = new BusinessStatusCountsDto(
                countsByStatus.GetValueOrDefault("Pending"),
                countsByStatus.GetValueOrDefault("Verified"),
                countsByStatus.GetValueOrDefault("Rejected"));

            var (monthStart, ninetyDaysAgo, _) = StatWindows();

            var verifiedThisMonth = await db.BuyerBusinesses
                .AsNoTracking()
                .CountAsync(b => b.VerificationStatus == "Verified" && b.VerifiedAt >= monthStart, ct);

            // Rejections set VerifiedAt (decision time); fall back to CreatedAt for older rows.
            var rejectedLast90Days = await db.BuyerBusinesses
                .AsNoTracking()
                .CountAsync(b => b.VerificationStatus == "Rejected"
                    && (b.VerifiedAt ?? b.CreatedAt) >= ninetyDaysAgo, ct);

            return new(VerificationOutcome.Success, "OK",
                new BusinessVerificationListResponse(
                    AccountRules.MaxVerificationRejections, normalized, counts, new BusinessStatsDto(verifiedThisMonth, rejectedLast90Days), items));
        }

        public async Task<VerificationResult<VerificationDecisionResponse>> ApproveBusinessAsync(
            int adminUserId, int businessId, CancellationToken ct = default)
        {
            var business = await db.BuyerBusinesses.FirstOrDefaultAsync(b => b.Id == businessId, ct);
            if (business is null)
                return new(VerificationOutcome.NotFound, "Business not found.");

            if (business.VerificationStatus != "Pending")
                return new(VerificationOutcome.BadRequest,
                    $"Only pending businesses can be approved. This business is {business.VerificationStatus}.");

            // An approval rests on the uploaded RDB certificate, not only the typed company code
            if (!await db.VerificationDocuments.AnyAsync(d => d.BuyerBusinessId == business.Id && d.Type == "RdbCertificate", ct))
                return new(VerificationOutcome.BadRequest,
                    "Can't approve yet: the RDB certificate hasn't been uploaded.");

            business.VerificationStatus = "Verified";
            business.VerifiedByUserId = adminUserId;
            business.VerifiedAt = DateTime.UtcNow;
            business.RejectionReason = null;

            audit.Add(adminUserId, "BuyerBusiness", business.Id.ToString(), "ApproveBusiness",
                $"Approved business \"{business.Name}\" (RDB {business.RdbCompanyCode})");
            await notifications.NotifyBusinessAsync(business.Id, "BusinessApproved", "Your business is verified",
                $"{business.Name} can now order from the marketplace.", "/buyer/marketplace", ct);

            await db.SaveChangesAsync(ct);

            return new(VerificationOutcome.Success, "Business approved.",
                ToDecision(business.Id, business.VerificationStatus, business.VerifiedByUserId,
                    business.VerifiedAt, business.RejectionReason, "Business approved."));
        }

        public async Task<VerificationResult<VerificationDecisionResponse>> RejectBusinessAsync(
            int adminUserId, int businessId, string? reason, CancellationToken ct = default)
        {
            var reasonError = ValidateReason(reason);
            if (reasonError is not null)
                return new(VerificationOutcome.BadRequest, reasonError);

            var business = await db.BuyerBusinesses.FirstOrDefaultAsync(b => b.Id == businessId, ct);
            if (business is null)
                return new(VerificationOutcome.NotFound, "Business not found.");

            if (business.VerificationStatus != "Pending")
                return new(VerificationOutcome.BadRequest,
                    $"Only pending businesses can be rejected. This business is {business.VerificationStatus}.");

            var trimmedReason = reason!.Trim();
            business.VerificationStatus = "Rejected";
            business.RejectionReason = trimmedReason;
            business.VerifiedByUserId = adminUserId;
            business.VerifiedAt = DateTime.UtcNow;
            business.RejectionCount++;

            audit.Add(adminUserId, "BuyerBusiness", business.Id.ToString(), "RejectBusiness",
                $"Rejected business \"{business.Name}\" (RDB {business.RdbCompanyCode}), "
                + $"rejection {business.RejectionCount} of {AccountRules.MaxVerificationRejections}. Reason: {trimmedReason}");
            await notifications.NotifyBusinessAsync(business.Id, "BusinessRejected", "Your business details were not approved",
                $"Reason: {trimmedReason}. You can correct them and send them again.", "/pending", ct);

            var banned = false;
            if (business.RejectionCount >= AccountRules.MaxVerificationRejections)
            {
                var buyers = await db.Users
                    .Where(u => u.BuyerBusinessId == business.Id && u.Role == "Buyer" && u.IsActive)
                    .ToListAsync(ct);
                foreach (var buyer in buyers)
                    AccountRules.BanAfterRejections(buyer, audit, adminUserId);
                banned = buyers.Count > 0;
            }

            await db.SaveChangesAsync(ct);

            var message = banned
                ? $"Business rejected {AccountRules.MaxVerificationRejections} times. The account is now deactivated."
                : "Business rejected.";
            return new(VerificationOutcome.Success, message,
                ToDecision(business.Id, business.VerificationStatus, business.VerifiedByUserId,
                    business.VerifiedAt, business.RejectionReason, message, banned));
        }

        // =================================================================
        // Farms (self-registered only: RegisteredByAgentId IS NULL)
        // =================================================================

        public async Task<VerificationResult<FarmVerificationListResponse>> GetFarmsAsync(
            string? status, CancellationToken ct = default)
        {
            var normalized = NormalizeStatus(status, "Unverified", FarmStatuses);
            if (normalized is null)
                return new(VerificationOutcome.BadRequest, "Status must be Unverified, Verified or Rejected.");

            var selfRegistered = db.FarmerProfiles
                .AsNoTracking()
                .Where(f => f.RegisteredByAgentId == null);

            var countsByStatus = await selfRegistered
                .GroupBy(f => f.VerificationStatus)
                .Select(g => new { Status = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.Status, x => x.Count, ct);

            var openVisitRequestsTotal = await db.FarmVisitRequests
                .AsNoTracking()
                .CountAsync(v => v.Status == "Requested" && v.Farmer.RegisteredByAgentId == null, ct);

            var items = await selfRegistered
                .Where(f => f.VerificationStatus == normalized)
                .OrderBy(f => f.CreatedAt)
                .Select(f => new FarmVerificationItemDto(
                    f.UserId,
                    f.User.FullName,
                    f.User.Phone,
                    f.FarmName,
                    f.NationalIdMasked,
                    f.LandUpi,
                    f.Province,
                    f.District,
                    f.Sector,
                    f.Cell,
                    f.Village,
                    f.MainCrops,
                    f.FarmSizeHa,
                    f.CooperativeName,
                    f.CooperativeMemberNo,
                    f.CreatedAt,
                    f.VerificationStatus,
                    f.VerifiedByUserId,
                    f.VerifiedAt,
                    f.RejectionReason,
                    db.FarmVisitRequests.Count(v => v.FarmerId == f.UserId && v.Status == "Requested"),
                    new FarmChecksDto(
                        // Compares the keyed hash only – the real/encrypted ID never leaves the database.
                        db.FarmerProfiles.Any(o => o.UserId != f.UserId && o.NationalIdHash == f.NationalIdHash),
                        db.FarmerProfiles.Any(o => o.UserId != f.UserId && o.LandUpi == f.LandUpi)),
                    f.RejectionCount,
                    db.VerificationDocuments
                        .Where(d => d.FarmerUserId == f.UserId)
                        .OrderBy(d => d.Type)
                        .Select(d => new VerificationDocumentDto(d.Id, d.Type, d.FileName, d.ContentType, d.SizeBytes, d.UploadedAt))
                        .ToList(),
                    db.FarmVisitRequests
                        .Where(v => v.FarmerId == f.UserId)
                        .OrderByDescending(v => v.CreatedAt)
                        .Select(v => new FarmVisitHistoryDto(
                            v.Id,
                            db.Users.Where(u => u.Id == v.AgentId).Select(u => u.FullName).FirstOrDefault() ?? "Unknown agent",
                            v.VisitBy,
                            v.Status,
                            v.Note,
                            v.CreatedAt,
                            v.CompletedAt))
                        .ToList()
                ))
                .ToListAsync(ct);

            var counts = new FarmStatusCountsDto(
                countsByStatus.GetValueOrDefault("Unverified"),
                countsByStatus.GetValueOrDefault("Verified"),
                countsByStatus.GetValueOrDefault("Rejected"));

            var (_, ninetyDaysAgo, endOfWeek) = StatWindows();

            // All verified farms, including agent-registered (auto-verified) ones
            var verifiedTotal = await db.FarmerProfiles
                .AsNoTracking()
                .CountAsync(f => f.VerificationStatus == "Verified", ct);

            var verifiedByAgents = await db.FarmerProfiles
                .AsNoTracking()
                .CountAsync(f => f.VerificationStatus == "Verified" && f.RegisteredByAgentId != null, ct);

            var rejectedLast90Days = await selfRegistered
                .CountAsync(f => f.VerificationStatus == "Rejected"
                    && (f.VerifiedAt ?? f.CreatedAt) >= ninetyDaysAgo, ct);

            // Open requests due by the end of this week (Sunday), overdue ones included
            var visitsDueThisWeek = await db.FarmVisitRequests
                .AsNoTracking()
                .CountAsync(v => v.Status == "Requested"
                    && v.Farmer.RegisteredByAgentId == null
                    && v.VisitBy <= endOfWeek, ct);

            var stats = new FarmStatsDto(verifiedTotal, verifiedByAgents, rejectedLast90Days, visitsDueThisWeek);

            return new(VerificationOutcome.Success, "OK",
                new FarmVerificationListResponse(AccountRules.MaxVerificationRejections, normalized, counts, openVisitRequestsTotal, stats, items));
        }

        public async Task<VerificationResult<VerificationDecisionResponse>> ApproveFarmAsync(
            int adminUserId, int farmerId, CancellationToken ct = default)
        {
            var farm = await FindSelfRegisteredFarmAsync(farmerId, ct);
            if (farm is null)
                return new(VerificationOutcome.NotFound, "Farm not found.");

            if (farm.VerificationStatus != "Unverified")
                return new(VerificationOutcome.BadRequest,
                    $"Only unverified farms can be approved. This farm is {farm.VerificationStatus}.");

            // Self-registered farms need their land title and ID photo (agent-visited farms are verified in person)
            var uploaded = await db.VerificationDocuments
                .Where(d => d.FarmerUserId == farm.UserId)
                .Select(d => d.Type)
                .ToListAsync(ct);
            var missing = new[] { ("LandTitle", "land title"), ("NationalId", "National ID photo") }
                .Where(t => !uploaded.Contains(t.Item1))
                .Select(t => t.Item2)
                .ToList();
            if (missing.Count > 0)
                return new(VerificationOutcome.BadRequest,
                    $"Can't approve yet: the {string.Join(" and ", missing)} {(missing.Count == 1 ? "hasn't" : "haven't")} been uploaded.");

            farm.VerificationStatus = "Verified";
            farm.VerifiedByUserId = adminUserId;
            farm.VerifiedAt = DateTime.UtcNow;
            farm.RejectionReason = null;

            audit.Add(adminUserId, "FarmerProfile", farm.UserId.ToString(), "ApproveFarm",
                $"Approved farm \"{farm.FarmName}\" of {farm.User.FullName}");
            notifications.Notify(farm.UserId, "FarmApproved", "Your farm is verified",
                $"{farm.FarmName} can now list produce.", "/farmer/dashboard");

            await db.SaveChangesAsync(ct);

            return new(VerificationOutcome.Success, "Farm approved.",
                ToDecision(farm.UserId, farm.VerificationStatus, farm.VerifiedByUserId,
                    farm.VerifiedAt, farm.RejectionReason, "Farm approved."));
        }

        public async Task<VerificationResult<VerificationDecisionResponse>> RejectFarmAsync(
            int adminUserId, int farmerId, string? reason, CancellationToken ct = default)
        {
            var reasonError = ValidateReason(reason);
            if (reasonError is not null)
                return new(VerificationOutcome.BadRequest, reasonError);

            var farm = await FindSelfRegisteredFarmAsync(farmerId, ct);
            if (farm is null)
                return new(VerificationOutcome.NotFound, "Farm not found.");

            if (farm.VerificationStatus != "Unverified")
                return new(VerificationOutcome.BadRequest,
                    $"Only unverified farms can be rejected. This farm is {farm.VerificationStatus}.");

            var trimmedReason = reason!.Trim();
            farm.VerificationStatus = "Rejected";
            farm.RejectionReason = trimmedReason;
            farm.VerifiedByUserId = adminUserId;
            farm.VerifiedAt = DateTime.UtcNow;
            farm.RejectionCount++;

            audit.Add(adminUserId, "FarmerProfile", farm.UserId.ToString(), "RejectFarm",
                $"Rejected farm \"{farm.FarmName}\" of {farm.User.FullName}, "
                + $"rejection {farm.RejectionCount} of {AccountRules.MaxVerificationRejections}. Reason: {trimmedReason}");
            notifications.Notify(farm.UserId, "FarmRejected", "Your farm details were not approved",
                $"Reason: {trimmedReason}. You can correct them and send them again.", "/pending");

            var banned = farm.RejectionCount >= AccountRules.MaxVerificationRejections && farm.User.IsActive;
            if (banned)
                AccountRules.BanAfterRejections(farm.User, audit, adminUserId);

            await db.SaveChangesAsync(ct);

            var message = banned
                ? $"Farm rejected {AccountRules.MaxVerificationRejections} times. The account is now deactivated."
                : "Farm rejected.";
            return new(VerificationOutcome.Success, message,
                ToDecision(farm.UserId, farm.VerificationStatus, farm.VerifiedByUserId,
                    farm.VerifiedAt, farm.RejectionReason, message, banned));
        }

        public Task<List<AgentOptionDto>> GetActiveAgentsAsync(CancellationToken ct = default) =>
            db.Users
                .AsNoTracking()
                .Where(u => u.Role == "Agent" && u.IsActive)
                .OrderBy(u => u.FullName)
                .Select(u => new AgentOptionDto(u.Id, u.FullName, u.JobTitle))
                .ToListAsync(ct);

        public async Task<VerificationResult<FarmVisitRequestResponse>> CreateFarmVisitRequestAsync(
            int adminUserId, int farmerId, CreateFarmVisitRequest req, CancellationToken ct = default)
        {
            if (req.AgentId is null or <= 0)
                return new(VerificationOutcome.BadRequest, "agentId is required.");

            if (req.VisitBy is null)
                return new(VerificationOutcome.BadRequest, "visitBy is required (format yyyy-MM-dd).");

            if (req.VisitBy.Value < DateOnly.FromDateTime(DateTime.UtcNow))
                return new(VerificationOutcome.BadRequest, "visitBy cannot be in the past.");

            var note = string.IsNullOrWhiteSpace(req.Note) ? null : req.Note.Trim();
            if (note is { Length: > MaxNoteLength })
                return new(VerificationOutcome.BadRequest, $"Note must be {MaxNoteLength} characters or fewer.");

            var farm = await FindSelfRegisteredFarmAsync(farmerId, ct);
            if (farm is null)
                return new(VerificationOutcome.NotFound, "Farm not found.");

            if (farm.VerificationStatus != "Unverified")
                return new(VerificationOutcome.BadRequest,
                    $"Visits can only be requested for unverified farms. This farm is {farm.VerificationStatus}.");

            var agent = await db.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.Id == req.AgentId.Value, ct);

            if (agent is null || agent.Role != "Agent")
                return new(VerificationOutcome.BadRequest, "agentId must belong to a user with the Agent role.");

            if (!agent.IsActive)
                return new(VerificationOutcome.BadRequest, "This agent is suspended and cannot be assigned visits.");

            var visit = new FarmVisitRequest
            {
                FarmerId = farm.UserId,
                AgentId = agent.Id,
                RequestedByUserId = adminUserId,
                VisitBy = req.VisitBy.Value,
                Note = note,
                Status = "Requested",
                CreatedAt = DateTime.UtcNow
            };
            db.FarmVisitRequests.Add(visit);

            // Save first so the new visit Id can be written to the audit row; wrap both in one transaction.
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await db.SaveChangesAsync(ct);

            audit.Add(adminUserId, "FarmVisitRequest", visit.Id.ToString(), "RequestFarmVisit",
                $"Asked agent {agent.FullName} to visit \"{farm.FarmName}\" of {farm.User.FullName} by {visit.VisitBy:yyyy-MM-dd}");
            notifications.Notify(agent.Id, "FarmVisitRequested", $"Visit {farm.FarmName} by {visit.VisitBy:dd MMM}",
                $"{farm.User.FullName}, {farm.District}. {note}", "/agent/farm-visits");
            notifications.Notify(farm.UserId, "FarmVisitScheduled", "An agent will visit your farm",
                $"{agent.FullName} will visit {farm.FarmName} by {visit.VisitBy:dd MMM} to check your details.", "/pending");

            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            return new(VerificationOutcome.Success, "Visit requested.",
                new FarmVisitRequestResponse(
                    visit.Id, visit.FarmerId, visit.AgentId, agent.FullName, visit.RequestedByUserId,
                    visit.VisitBy, visit.Note, visit.Status, visit.CreatedAt));
        }

        // =================================================================
        // Helpers
        // =================================================================

        private Task<FarmerProfile?> FindSelfRegisteredFarmAsync(int farmerId, CancellationToken ct) =>
            db.FarmerProfiles
                .Include(f => f.User)
                .FirstOrDefaultAsync(f => f.UserId == farmerId && f.RegisteredByAgentId == null, ct);

        // Time windows for KPI stats (UTC): start of this month, 90 days ago, end of this week (Sunday).
        private static (DateTime MonthStart, DateTime NinetyDaysAgo, DateOnly EndOfWeek) StatWindows()
        {
            var now = DateTime.UtcNow;
            var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
            var today = DateOnly.FromDateTime(now);
            var daysUntilSunday = ((int)DayOfWeek.Sunday - (int)today.DayOfWeek + 7) % 7;
            return (monthStart, now.AddDays(-90), today.AddDays(daysUntilSunday));
        }

        private static string? NormalizeStatus(string? status, string defaultStatus, string[] allowed)
        {
            if (string.IsNullOrWhiteSpace(status))
                return defaultStatus;

            return allowed.FirstOrDefault(s => s.Equals(status.Trim(), StringComparison.OrdinalIgnoreCase));
        }

        private static string? ValidateReason(string? reason)
        {
            if (string.IsNullOrWhiteSpace(reason))
                return "A reason is required to reject.";

            if (reason.Trim().Length > MaxReasonLength)
                return $"Reason must be {MaxReasonLength} characters or fewer.";

            return null;
        }

        private static VerificationDecisionResponse ToDecision(
            int id, string status, int? verifiedBy, DateTime? verifiedAt, string? reason, string message,
            bool accountBanned = false) =>
            new(id, status, verifiedBy, verifiedAt, reason, message, accountBanned);
    }
}
