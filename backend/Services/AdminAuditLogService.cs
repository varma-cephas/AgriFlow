using backend.Data;
using backend.Data.Entities;
using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services;

public class AdminAuditLogService(AppDbContext db) : IAdminAuditLogService
{
    private sealed class AuditLogJoinedRow
    {
        public required AuditLog Log { get; init; }
        public required AppUser Actor { get; init; }
        public FarmerProfile? Farmer { get; init; }
    }

    public async Task<AdminAuditLogPagedResponse> GetAuditLogsAsync(
        AdminAuditLogQuery query, CancellationToken ct = default)
    {
        var page = Math.Max(1, query.Page);
        var pageSize = Math.Clamp(query.PageSize, 1, 100);

        var baseQuery = ApplyFilters(BuildJoinedQuery(), query);

        var totalCount = await baseQuery.CountAsync(ct);

        var items = await baseQuery
            .OrderByDescending(x => x.Log.At)
            .ThenByDescending(x => x.Log.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(x => new AdminAuditLogItemDto(
                x.Log.Id,
                x.Log.At,
                x.Log.ActorUserId,
                x.Actor.FullName,
                x.Actor.Role,
                x.Log.OnBehalfOfFarmerId,
                x.Farmer != null ? x.Farmer.FarmName : null,
                x.Log.Entity,
                x.Log.EntityId,
                x.Log.Action,
                x.Log.Summary,
                x.Log.Result,
                x.Log.Severity,
                x.Log.IpAddress
            ))
            .ToListAsync(ct);

        return new AdminAuditLogPagedResponse(items, totalCount, page, pageSize);
    }

    public async Task<IReadOnlyList<AdminAuditLogItemDto>> GetRecentActivityAsync(
        int take = 8, CancellationToken ct = default)
    {
        var boundedTake = Math.Clamp(take, 1, 25);

        return await BuildJoinedQuery()
            .OrderByDescending(x => x.Log.At)
            .ThenByDescending(x => x.Log.Id)
            .Take(boundedTake)
            .Select(x => new AdminAuditLogItemDto(
                x.Log.Id,
                x.Log.At,
                x.Log.ActorUserId,
                x.Actor.FullName,
                x.Actor.Role,
                x.Log.OnBehalfOfFarmerId,
                x.Farmer != null ? x.Farmer.FarmName : null,
                x.Log.Entity,
                x.Log.EntityId,
                x.Log.Action,
                x.Log.Summary,
                x.Log.Result,
                x.Log.Severity,
                x.Log.IpAddress
            ))
            .ToListAsync(ct);
    }

    // GET /api/export/admin/audit-log – same filters as the list, every matching row
    public async Task<IReadOnlyList<AdminAuditLogItemDto>> ExportAuditLogsAsync(
        AdminAuditLogQuery query, CancellationToken ct = default)
    {
        return await ApplyFilters(BuildJoinedQuery(), query)
            .OrderByDescending(x => x.Log.At)
            .ThenByDescending(x => x.Log.Id)
            .Select(x => new AdminAuditLogItemDto(
                x.Log.Id,
                x.Log.At,
                x.Log.ActorUserId,
                x.Actor.FullName,
                x.Actor.Role,
                x.Log.OnBehalfOfFarmerId,
                x.Farmer != null ? x.Farmer.FarmName : null,
                x.Log.Entity,
                x.Log.EntityId,
                x.Log.Action,
                x.Log.Summary,
                x.Log.Result,
                x.Log.Severity,
                x.Log.IpAddress
            ))
            .ToListAsync(ct);
    }

    private static IQueryable<AuditLogJoinedRow> ApplyFilters(
        IQueryable<AuditLogJoinedRow> baseQuery, AdminAuditLogQuery query)
    {
        if (!string.IsNullOrWhiteSpace(query.Entity))
        {
            var entity = query.Entity.Trim();
            baseQuery = baseQuery.Where(x => x.Log.Entity == entity);
        }

        if (!string.IsNullOrWhiteSpace(query.Role))
        {
            var role = query.Role.Trim();
            baseQuery = baseQuery.Where(x => x.Actor.Role == role);
        }

        if (!string.IsNullOrWhiteSpace(query.Result))
        {
            var result = query.Result.Trim();
            baseQuery = baseQuery.Where(x => x.Log.Result == result);
        }

        if (!string.IsNullOrWhiteSpace(query.Severity))
        {
            var severity = query.Severity.Trim();
            baseQuery = severity.Equals("Alerts", StringComparison.OrdinalIgnoreCase)
                ? baseQuery.Where(x => x.Log.Severity != AuditSeverity.Info)
                : baseQuery.Where(x => x.Log.Severity == severity);
        }

        if (query.From.HasValue)
        {
            var fromUtc = DateTime.SpecifyKind(query.From.Value.Date, DateTimeKind.Utc);
            baseQuery = baseQuery.Where(x => x.Log.At >= fromUtc);
        }

        if (query.To.HasValue)
        {
            var toExclusiveUtc = DateTime.SpecifyKind(query.To.Value.Date.AddDays(1), DateTimeKind.Utc);
            baseQuery = baseQuery.Where(x => x.Log.At < toExclusiveUtc);
        }

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = query.Search.Trim().ToLower();
            baseQuery = baseQuery.Where(x =>
                x.Log.Action.ToLower().Contains(term) ||
                (x.Log.Summary != null && x.Log.Summary.ToLower().Contains(term)) ||
                x.Actor.FullName.ToLower().Contains(term) ||
                (x.Log.EntityId != null && x.Log.EntityId.ToLower().Contains(term)) ||
                (x.Log.IpAddress != null && x.Log.IpAddress.Contains(term)) ||
                (x.Farmer != null && x.Farmer.FarmName.ToLower().Contains(term)));
        }

        return baseQuery;
    }

    private IQueryable<AuditLogJoinedRow> BuildJoinedQuery()
    {
        return from log in db.AuditLogs.AsNoTracking()
               join actor in db.Users.AsNoTracking()
                   on log.ActorUserId equals actor.Id
               join farmer in db.FarmerProfiles.AsNoTracking()
                   on log.OnBehalfOfFarmerId equals farmer.UserId into farmerGroup
               from farmer in farmerGroup.DefaultIfEmpty()
               select new AuditLogJoinedRow
               {
                   Log = log,
                   Actor = actor,
                   Farmer = farmer
               };
    }
}