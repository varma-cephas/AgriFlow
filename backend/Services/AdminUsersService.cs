using backend.Data;
using backend.Data.Entities;
using backend.Models.Admin;
using backend.Services.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using System.Globalization;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;

namespace backend.Services
{
    public class AdminUsersService(AppDbContext db, IAuditLogService audit, INotificationService notifications) : IAdminUsersService
    {
        private const int MaxPageSize = 100;
        private const string AgentTitlePrefix = "Field agent";
        private const string DistrictSeparator = " · ";
        private const string AdminTitle = "Administrator";
        private const int MaxSuspendReasonLength = 300;

        private static readonly string[] ListRoles = ["All", "Farmer", "Buyer", "Agent", "Admin"];
        private static readonly string[] StaffRoles = ["Agent", "Admin"];
        private static readonly string[] ListStatuses = ["All", "Active", "Pending", "Rejected", "Suspended"];
        private static readonly string[] BusinessTypes =
            ["Supermarket", "Hotel", "Restaurant", "School", "Hospital", "Processor", "Exporter", "Other"];

        // =================================================================
        // List
        // =================================================================

        public async Task<AdminUsersResult<AdminUserListResponse>> GetUsersAsync(
            string? role, string? search, string? district, string? status, int page, int pageSize,
            CancellationToken ct = default)
        {
            var (query, filterError) = BuildFilteredQuery(role, search, district, status);
            if (query is null)
                return new(AdminUsersOutcome.BadRequest, filterError!);

            if (page < 1)
                return new(AdminUsersOutcome.BadRequest, "page must be 1 or greater.");

            if (pageSize < 1 || pageSize > MaxPageSize)
                return new(AdminUsersOutcome.BadRequest, $"pageSize must be between 1 and {MaxPageSize}.");

            // Counts + KPIs cover every account, regardless of filters
            var countsByRole = await db.Users
                .AsNoTracking()
                .GroupBy(u => u.Role)
                .Select(g => new { Role = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.Role, x => x.Count, ct);

            var counts = new UserRoleCountsDto(
                countsByRole.Values.Sum(),
                countsByRole.GetValueOrDefault("Farmer"),
                countsByRole.GetValueOrDefault("Buyer"),
                countsByRole.GetValueOrDefault("Agent"),
                countsByRole.GetValueOrDefault("Admin"));

            var now = DateTime.UtcNow;
            var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
            var newByRole = await db.Users
                .AsNoTracking()
                .Where(u => u.CreatedAt >= monthStart)
                .GroupBy(u => u.Role)
                .Select(g => new { Role = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.Role, x => x.Count, ct);

            // Agent district lives in JobTitle, so distinct districts are counted in memory.
            var agentTitles = await db.Users
                .AsNoTracking()
                .Where(u => u.Role == "Agent")
                .Select(u => u.JobTitle)
                .ToListAsync(ct);
            var agentDistricts = agentTitles
                .Select(ExtractDistrict)
                .Where(d => d is not null)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Count();

            var kpis = new UserKpisDto(
                counts.All,
                counts.Agent,
                newByRole.Values.Sum(),
                counts.Admin,
                agentDistricts,
                newByRole.GetValueOrDefault("Farmer"),
                newByRole.GetValueOrDefault("Buyer"));

            var totalItems = await query.CountAsync(ct);
            var totalPages = (int)Math.Ceiling(totalItems / (double)pageSize);

            var rows = await ProjectRows(query
                    .OrderByDescending(u => u.CreatedAt)
                    .ThenByDescending(u => u.Id)
                    .Skip((page - 1) * pageSize)
                    .Take(pageSize))
                .ToListAsync(ct);

            var items = rows.Select(ToDto).ToList();

            return new(AdminUsersOutcome.Success, "OK",
                new AdminUserListResponse(page, pageSize, totalItems, totalPages, counts, kpis, items));
        }

        // =================================================================
        // Export (CSV, every row matching the filters)
        // =================================================================

        public async Task<AdminUsersResult<string>> ExportUsersCsvAsync(
            int adminUserId, string? role, string? search, string? district, string? status, CancellationToken ct = default)
        {
            var (query, filterError) = BuildFilteredQuery(role, search, district, status);
            if (query is null)
                return new(AdminUsersOutcome.BadRequest, filterError!);

            var rows = await ProjectRows(query
                    .OrderByDescending(u => u.CreatedAt)
                    .ThenByDescending(u => u.Id))
                .ToListAsync(ct);

            var sb = new StringBuilder();
            sb.AppendLine("Id,Full name,Email,Phone,Role,Organisation,District,Assigned farmers,Status,Created at (UTC),Last login (UTC)");

            foreach (var item in rows.Select(ToDto))
            {
                sb.AppendJoin(',',
                    item.Id.ToString(CultureInfo.InvariantCulture),
                    Csv(item.FullName),
                    Csv(item.Email),
                    Csv(item.Phone),
                    Csv(item.Role),
                    Csv(item.Organisation),
                    Csv(item.District),
                    item.AssignedFarmers?.ToString(CultureInfo.InvariantCulture) ?? "",
                    Csv(item.Status),
                    item.CreatedAt.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture),
                    item.LastLoginAt?.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture) ?? "");
                sb.AppendLine();
            }

            // A full copy of everyone's contact details leaving the system is worth a trace
            audit.Add(adminUserId, "AppUser", null, "ExportedUsers",
                $"Exported {rows.Count} user{(rows.Count == 1 ? "" : "s")} to CSV"
                + $" (role {role ?? "All"}, status {status ?? "All"}"
                + (string.IsNullOrWhiteSpace(district) ? "" : $", district {district.Trim()}")
                + (string.IsNullOrWhiteSpace(search) ? "" : $", search \"{search.Trim()}\"") + ")");
            await db.SaveChangesAsync(ct);

            return new(AdminUsersOutcome.Success, "OK", sb.ToString());
        }

        // =================================================================
        // Shared query building
        // =================================================================

        // Returns (query, null) or (null, error message).
        private (IQueryable<AppUser>? Query, string? Error) BuildFilteredQuery(
            string? role, string? search, string? district, string? status)
        {
            var normalizedRole = Normalize(role, "All", ListRoles);
            if (normalizedRole is null)
                return (null, "Role must be All, Farmer, Buyer, Agent or Admin.");

            var normalizedStatus = Normalize(status, "All", ListStatuses);
            if (normalizedStatus is null)
                return (null, "Status must be All, Active, Pending, Rejected or Suspended.");

            var query = db.Users.AsNoTracking().AsQueryable();

            if (normalizedRole != "All")
                query = query.Where(u => u.Role == normalizedRole);

            if (!string.IsNullOrWhiteSpace(search))
            {
                var s = search.Trim();
                query = query.Where(u =>
                    u.FullName.Contains(s)
                    || (u.Email != null && u.Email.Contains(s))
                    || (u.Phone != null && u.Phone.Contains(s))
                    || (u.BuyerBusiness != null && u.BuyerBusiness.Name.Contains(s))
                    || (u.FarmerProfile != null && u.FarmerProfile.FarmName.Contains(s)));
            }

            if (!string.IsNullOrWhiteSpace(district))
            {
                var d = district.Trim();
                var agentSuffix = "·" + d;          // matches "Field agent · Nyagatare" and "Field agent ·Nyagatare"
                var agentSuffixSpaced = "· " + d;
                query = query.Where(u =>
                    (u.Role == "Farmer" && u.FarmerProfile != null && u.FarmerProfile.District == d)
                    || (u.Role == "Buyer" && u.BuyerBusiness != null && u.BuyerBusiness.City == d)
                    || (u.Role == "Agent" && u.JobTitle != null
                        && (u.JobTitle.EndsWith(agentSuffixSpaced) || u.JobTitle.EndsWith(agentSuffix))));
            }

            // Same rules as ToDto's status, expressed in SQL
            query = normalizedStatus switch
            {
                "Suspended" => query.Where(u => !u.IsActive),
                "Rejected" => query.Where(u => u.IsActive && (
                    (u.Role == "Buyer" && u.BuyerBusiness != null && u.BuyerBusiness.VerificationStatus == "Rejected")
                    || (u.Role == "Farmer" && u.FarmerProfile != null && u.FarmerProfile.VerificationStatus == "Rejected"))),
                "Pending" => query.Where(u => u.IsActive && (
                    (u.Role == "Buyer" && (u.BuyerBusiness == null || u.BuyerBusiness.VerificationStatus == "Pending"))
                    || (u.Role == "Farmer" && (u.FarmerProfile == null || u.FarmerProfile.VerificationStatus == "Unverified")))),
                "Active" => query.Where(u => u.IsActive && (
                    u.Role == "Agent" || u.Role == "Admin"
                    || (u.Role == "Buyer" && u.BuyerBusiness != null && u.BuyerBusiness.VerificationStatus == "Verified")
                    || (u.Role == "Farmer" && u.FarmerProfile != null && u.FarmerProfile.VerificationStatus == "Verified"))),
                _ => query
            };

            return (query, null);
        }

        private IQueryable<UserRow> ProjectRows(IQueryable<AppUser> query) =>
            query.Select(u => new UserRow(
                    u.Id,
                    u.FullName,
                    u.Email,
                    u.Phone,
                    u.Role,
                    u.IsActive,
                    u.JobTitle,
                    u.CreatedAt,
                    u.LastLoginAt,
                    u.SuspendedReason,
                    u.IsMfaEnabled,
                    u.LockedUntil,
                    u.BuyerBusiness != null ? u.BuyerBusiness.Name : null,
                    u.BuyerBusiness != null ? u.BuyerBusiness.City : null,
                    u.BuyerBusiness != null ? u.BuyerBusiness.VerificationStatus : null,
                    u.FarmerProfile != null ? u.FarmerProfile.FarmName : null,
                    u.FarmerProfile != null ? u.FarmerProfile.District : null,
                    u.FarmerProfile != null ? u.FarmerProfile.VerificationStatus : null,
                    db.AgentFarmerAssignments.Count(a => a.AgentId == u.Id)));

        // =================================================================
        // Create (Agent / Admin)
        // =================================================================

        public async Task<AdminUsersResult<CreatedAdminUserResponse>> CreateUserAsync(
            int adminUserId, CreateAdminUserRequest req, CancellationToken ct = default)
        {
            var fullName = req.FullName?.Trim();
            if (string.IsNullOrWhiteSpace(fullName))
                return new(AdminUsersOutcome.BadRequest, "fullName is required.");
            if (fullName.Length > 150)
                return new(AdminUsersOutcome.BadRequest, "fullName must be 150 characters or fewer.");

            var role = Normalize(req.Role, null, StaffRoles);
            if (role is null)
                return new(AdminUsersOutcome.BadRequest, "role must be Agent or Admin.");

            var email = req.Email?.Trim().ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(email) || email.Length > 256 || !IsValidEmail(email))
                return new(AdminUsersOutcome.BadRequest, "A valid email is required.");

            var phone = string.IsNullOrWhiteSpace(req.Phone) ? null : req.Phone.Trim();
            if (phone is { Length: > 20 })
                return new(AdminUsersOutcome.BadRequest, "phone must be 20 characters or fewer.");

            var district = string.IsNullOrWhiteSpace(req.District) ? null : req.District.Trim();
            if (role == "Agent" && district is null)
                return new(AdminUsersOutcome.BadRequest, "district is required for agents.");
            if (district is { Length: > 60 })
                return new(AdminUsersOutcome.BadRequest, "district must be 60 characters or fewer.");

            if (await db.Users.AnyAsync(u => u.Email == email, ct))
                return new(AdminUsersOutcome.Conflict, "Email is already in use.");

            var temporaryPassword = GenerateTemporaryPassword();

            var user = new AppUser
            {
                FullName = fullName,
                Email = email,
                Phone = phone,
                // Same hashing as registration (AuthService)
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(temporaryPassword),
                Role = role,
                IsActive = true,
                JobTitle = BuildJobTitle(role, district),
                CreatedAt = DateTime.UtcNow,
                MustChangePassword = true
            };

            await using var tx = await db.Database.BeginTransactionAsync(ct);
            try
            {
                db.Users.Add(user);
                await db.SaveChangesAsync(ct);

                audit.Add(adminUserId, "AppUser", user.Id.ToString(), "CreateUser",
                    $"Created {role} account for {user.FullName} ({user.Email})"
                    + (district is null ? "" : $" · district {district}"),
                    severity: role == "Admin" ? AuditSeverity.Critical : null);

                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
            }
            catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex))
            {
                await tx.RollbackAsync(ct);
                return new(AdminUsersOutcome.Conflict, "Email is already in use.");
            }

            var dto = ToDto(new UserRow(user.Id, user.FullName, user.Email, user.Phone, user.Role, user.IsActive,
                user.JobTitle, user.CreatedAt, user.LastLoginAt, null, false, null, null, null, null, null, null, null, 0));

            return new(AdminUsersOutcome.Success, "User created.",
                new CreatedAdminUserResponse(dto, temporaryPassword,
                    "User created. Share the temporary password securely – it will not be shown again."));
        }

        // =================================================================
        // Change role (Agent <-> Admin)
        // =================================================================

        public async Task<AdminUsersResult<ChangeUserRoleResponse>> ChangeRoleAsync(
            int adminUserId, int userId, ChangeUserRoleRequest req, CancellationToken ct = default)
        {
            var newRole = Normalize(req.Role, null, StaffRoles);
            if (newRole is null)
                return new(AdminUsersOutcome.BadRequest, "role must be Agent or Admin.");

            var newDistrict = string.IsNullOrWhiteSpace(req.District) ? null : req.District.Trim();
            if (newRole == "Agent" && newDistrict is null)
                return new(AdminUsersOutcome.BadRequest, "district is required when the new role is Agent.");
            if (newDistrict is { Length: > 60 })
                return new(AdminUsersOutcome.BadRequest, "district must be 60 characters or fewer.");

            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null)
                return new(AdminUsersOutcome.NotFound, "User not found.");

            if (user.Id == adminUserId)
                return new(AdminUsersOutcome.BadRequest, "You can't change your own role.");

            if (!StaffRoles.Contains(user.Role))
                return new(AdminUsersOutcome.BadRequest,
                    $"Only Agent or Admin users can have their role changed. This user is a {user.Role}.");

            if (user.Role == newRole)
                return new(AdminUsersOutcome.BadRequest, $"User is already {newRole}.");

            var previousRole = user.Role;
            var previousDistrict = previousRole == "Agent" ? ExtractDistrict(user.JobTitle) : null;

            user.Role = newRole;
            // Agent district lives in JobTitle ("Field agent · X"); no extra column.
            user.JobTitle = BuildJobTitle(newRole, newDistrict);

            var summary = $"{previousRole} → {newRole} for {user.FullName} ({user.Email})";
            if (previousDistrict is not null)
                summary += $" · was agent in {previousDistrict}";
            if (newRole == "Agent")
                summary += $" · district {newDistrict}";

            audit.Add(adminUserId, "AppUser", user.Id.ToString(), "ChangeUserRole", summary);

            await db.SaveChangesAsync(ct);

            var assigned = newRole == "Agent"
                ? await db.AgentFarmerAssignments.CountAsync(a => a.AgentId == user.Id, ct)
                : 0;

            var dto = ToDto(new UserRow(user.Id, user.FullName, user.Email, user.Phone, user.Role, user.IsActive,
                user.JobTitle, user.CreatedAt, user.LastLoginAt, null, user.IsMfaEnabled, user.LockedUntil, null, null, null, null, null, null, assigned));

            return new(AdminUsersOutcome.Success, "Role updated.",
                new ChangeUserRoleResponse(dto, previousRole, $"Role changed from {previousRole} to {newRole}."));
        }

        // =================================================================
        // Edit (email, National ID and land UPI are not editable)
        // =================================================================

        public async Task<AdminUsersResult<AdminUserDetailDto>> GetUserAsync(int userId, CancellationToken ct = default)
        {
            var user = await db.Users
                .AsNoTracking()
                .Include(u => u.FarmerProfile)
                .Include(u => u.BuyerBusiness)
                .FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null)
                return new(AdminUsersOutcome.NotFound, "User not found.");

            var f = user.Role == "Farmer" ? user.FarmerProfile : null;
            var b = user.Role == "Buyer" ? user.BuyerBusiness : null;

            return new(AdminUsersOutcome.Success, "OK", new AdminUserDetailDto(
                user.Id, user.FullName, user.Email, user.Phone, user.Role,
                user.Role == "Agent" ? ExtractDistrict(user.JobTitle) : null,
                f is null ? null : new FarmDetailsDto(f.FarmName, f.NationalIdMasked, f.LandUpi, f.Province, f.District,
                    f.Sector, f.Cell, f.Village, f.MainCrops, f.FarmSizeHa, f.CooperativeName, f.CooperativeMemberNo),
                b is null ? null : new BusinessDetailsDto(b.Name, b.BusinessType, b.RdbCompanyCode, b.Address, b.City, b.Phone)));
        }

        public async Task<AdminUsersResult<UserAccountActionResponse>> UpdateUserAsync(
            int adminUserId, int userId, UpdateAdminUserRequest req, CancellationToken ct = default)
        {
            var user = await db.Users
                .Include(u => u.FarmerProfile)
                .Include(u => u.BuyerBusiness)
                .FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null)
                return new(AdminUsersOutcome.NotFound, "User not found.");

            if (user.Id == adminUserId)
                return new(AdminUsersOutcome.BadRequest, "You can't edit your own account here.");

            var errors = new List<string>();
            var changes = new List<string>();

            var fullName = Required(req.FullName, "fullName", 150, errors);
            var phone = Optional(req.Phone, "phone", 20, errors);

            string? agentDistrict = null;
            if (user.Role == "Agent")
                agentDistrict = Required(req.District, "district", 60, errors);

            var farm = user.Role == "Farmer" ? user.FarmerProfile : null;
            var business = user.Role == "Buyer" ? user.BuyerBusiness : null;

            if (farm is not null && req.Farm is null)
                errors.Add("farm details are required for farmers.");
            if (business is not null && req.Business is null)
                errors.Add("business details are required for buyers.");

            // Farm (National ID and land UPI are left as they are)
            string? farmName = null, province = null, farmDistrict = null, sector = null, cell = null,
                village = null, mainCrops = null, coopName = null, coopNo = null;
            if (farm is not null && req.Farm is { } fr)
            {
                farmName = Required(fr.FarmName, "farm.farmName", 150, errors);
                province = Required(fr.Province, "farm.province", 40, errors);
                farmDistrict = Required(fr.District, "farm.district", 60, errors);
                sector = Required(fr.Sector, "farm.sector", 60, errors);
                cell = Required(fr.Cell, "farm.cell", 60, errors);
                village = Required(fr.Village, "farm.village", 60, errors);
                mainCrops = Required(fr.MainCrops, "farm.mainCrops", 200, errors);
                coopName = Optional(fr.CooperativeName, "farm.cooperativeName", 150, errors);
                coopNo = Optional(fr.CooperativeMemberNo, "farm.cooperativeMemberNo", 50, errors);
                if (fr.FarmSizeHa is <= 0 or > 100000)
                    errors.Add("farm.farmSizeHa must be between 0.01 and 100000.");
            }

            // Business (shared by every buyer user of that business)
            string? businessName = null, businessType = null, rdb = null, address = null, city = null, businessPhone = null;
            if (business is not null && req.Business is { } br)
            {
                businessName = Required(br.Name, "business.name", 150, errors);
                businessType = Normalize(br.BusinessType, null, BusinessTypes);
                if (businessType is null)
                    errors.Add($"business.businessType must be one of: {string.Join(", ", BusinessTypes)}.");
                rdb = Required(br.RdbCompanyCode, "business.rdbCompanyCode", 20, errors)?.ToUpperInvariant();
                address = Required(br.Address, "business.address", 250, errors);
                city = Required(br.City, "business.city", 80, errors);
                businessPhone = Optional(br.Phone, "business.phone", 20, errors);
            }

            if (errors.Count > 0)
                return new(AdminUsersOutcome.BadRequest, string.Join(" ", errors));

            if (business is not null && rdb != business.RdbCompanyCode &&
                await db.BuyerBusinesses.AnyAsync(x => x.Id != business.Id && x.RdbCompanyCode == rdb, ct))
                return new(AdminUsersOutcome.Conflict, "This RDB Company Code is already registered.");

            user.FullName = Track(changes, "name", user.FullName, fullName!);
            user.Phone = Track(changes, "phone", user.Phone, phone);
            if (user.Role == "Agent")
                user.JobTitle = Track(changes, "job title", user.JobTitle, BuildJobTitle("Agent", agentDistrict));

            if (farm is not null)
            {
                farm.FarmName = Track(changes, "farm name", farm.FarmName, farmName!);
                farm.Province = Track(changes, "province", farm.Province, province!);
                farm.District = Track(changes, "district", farm.District, farmDistrict!);
                farm.Sector = Track(changes, "sector", farm.Sector, sector!);
                farm.Cell = Track(changes, "cell", farm.Cell, cell!);
                farm.Village = Track(changes, "village", farm.Village, village!);
                farm.MainCrops = Track(changes, "main crops", farm.MainCrops, mainCrops!);
                farm.FarmSizeHa = Track(changes, "farm size (ha)", farm.FarmSizeHa, req.Farm!.FarmSizeHa);
                farm.CooperativeName = Track(changes, "cooperative", farm.CooperativeName, coopName);
                farm.CooperativeMemberNo = Track(changes, "cooperative member no.", farm.CooperativeMemberNo, coopNo);
            }

            if (business is not null)
            {
                business.Name = Track(changes, "business name", business.Name, businessName!);
                business.BusinessType = Track(changes, "business type", business.BusinessType, businessType!);
                business.RdbCompanyCode = Track(changes, "RDB code", business.RdbCompanyCode, rdb!);
                business.Address = Track(changes, "address", business.Address, address!);
                business.City = Track(changes, "city", business.City, city!);
                business.Phone = Track(changes, "business phone", business.Phone, businessPhone);
            }

            if (changes.Count == 0)
                return new(AdminUsersOutcome.BadRequest, "Nothing was changed.");

            audit.Add(adminUserId, "AppUser", user.Id.ToString(), "EditUser",
                $"Edited {user.Role} {user.FullName} ({user.Email}): {string.Join("; ", changes)}");

            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex))
            {
                return new(AdminUsersOutcome.Conflict, "This RDB Company Code is already registered.");
            }

            return new(AdminUsersOutcome.Success, "User updated.",
                new UserAccountActionResponse(await LoadDtoAsync(user.Id, ct), $"{user.FullName}'s details were updated."));
        }

        // Trimmed value, or null with an error added when it is missing or too long
        private static string? Required(string? value, string field, int maxLength, List<string> errors)
        {
            var v = value?.Trim();
            if (string.IsNullOrWhiteSpace(v))
            {
                errors.Add($"{field} is required.");
                return null;
            }
            if (v.Length > maxLength)
                errors.Add($"{field} must be {maxLength} characters or fewer.");
            return v;
        }

        // Trimmed value or null when empty; adds an error when too long
        private static string? Optional(string? value, string field, int maxLength, List<string> errors)
        {
            var v = string.IsNullOrWhiteSpace(value) ? null : value.Trim();
            if (v is { Length: var len } && len > maxLength)
                errors.Add($"{field} must be {maxLength} characters or fewer.");
            return v;
        }

        // Returns the new value and records "label: old → new" when it differs
        private static T Track<T>(List<string> changes, string label, T oldValue, T newValue)
        {
            if (!EqualityComparer<T>.Default.Equals(oldValue, newValue))
                changes.Add($"{label}: {(oldValue?.ToString() is { Length: > 0 } o ? o : "—")} → {(newValue?.ToString() is { Length: > 0 } n ? n : "—")}");
            return newValue;
        }

        // =================================================================
        // Deactivate / reactivate
        // =================================================================

        public async Task<AdminUsersResult<UserAccountActionResponse>> DeactivateUserAsync(
            int adminUserId, int userId, DeactivateUserRequest req, CancellationToken ct = default)
        {
            var reason = req.Reason?.Trim();
            if (string.IsNullOrWhiteSpace(reason))
                return new(AdminUsersOutcome.BadRequest, "A reason is required to deactivate an account.");
            if (reason.Length > MaxSuspendReasonLength)
                return new(AdminUsersOutcome.BadRequest, $"Reason must be {MaxSuspendReasonLength} characters or fewer.");

            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null)
                return new(AdminUsersOutcome.NotFound, "User not found.");

            if (user.Id == adminUserId)
                return new(AdminUsersOutcome.BadRequest, "You can't deactivate your own account.");

            if (!user.IsActive)
                return new(AdminUsersOutcome.BadRequest, "This account is already deactivated.");

            if (user.Role == "Admin" &&
                !await db.Users.AnyAsync(u => u.Role == "Admin" && u.IsActive && u.Id != user.Id, ct))
                return new(AdminUsersOutcome.BadRequest, "You can't deactivate the last active admin.");

            user.IsActive = false;
            user.SuspendedReason = reason;

            audit.Add(adminUserId, "AppUser", user.Id.ToString(), "DeactivateUser",
                $"Deactivated {user.Role} {user.FullName} ({user.Email}). Reason: {reason}");

            await db.SaveChangesAsync(ct);

            return new(AdminUsersOutcome.Success, "Account deactivated.",
                new UserAccountActionResponse(await LoadDtoAsync(user.Id, ct), $"{user.FullName}'s account is deactivated."));
        }

        public async Task<AdminUsersResult<UserAccountActionResponse>> ReactivateUserAsync(
            int adminUserId, int userId, CancellationToken ct = default)
        {
            var user = await db.Users
                .Include(u => u.FarmerProfile)
                .Include(u => u.BuyerBusiness)
                .FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null)
                return new(AdminUsersOutcome.NotFound, "User not found.");

            if (user.IsActive)
                return new(AdminUsersOutcome.BadRequest, "This account is already active.");

            user.IsActive = true;
            user.SuspendedReason = null;

            // Banned after too many rejections: reactivating gives the user a fresh set of attempts
            var summary = $"Reactivated {user.Role} {user.FullName} ({user.Email})";
            if (user.FarmerProfile is { RejectionCount: >= AccountRules.MaxVerificationRejections } farm)
            {
                farm.RejectionCount = 0;
                summary += " · verification attempts reset";
            }
            if (user.BuyerBusiness is { RejectionCount: >= AccountRules.MaxVerificationRejections } business)
            {
                business.RejectionCount = 0;
                summary += " · verification attempts reset";
            }

            audit.Add(adminUserId, "AppUser", user.Id.ToString(), "ReactivateUser", summary);

            await db.SaveChangesAsync(ct);

            return new(AdminUsersOutcome.Success, "Account reactivated.",
                new UserAccountActionResponse(await LoadDtoAsync(user.Id, ct), $"{user.FullName}'s account is active again."));
        }

        // =================================================================
        // Sign-in help: reset password, reset authenticator, unlock
        // =================================================================

        public async Task<AdminUsersResult<AdminPasswordResetResponse>> ResetPasswordAsync(
            int adminUserId, int userId, CancellationToken ct = default)
        {
            var (user, error) = await LoadSignInTargetAsync(adminUserId, userId, "reset your own password", ct);
            if (user is null)
                return new(error!.Value.Outcome, error.Value.Message);

            var temporaryPassword = GenerateTemporaryPassword();
            user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(temporaryPassword);
            user.MustChangePassword = true;
            user.FailedLoginCount = 0;
            user.LockedUntil = null;
            user.SessionVersion++;   // signed out everywhere until they sign in with the temporary password

            var adminName = await AdminNameAsync(adminUserId, ct);
            audit.Add(adminUserId, "AppUser", user.Id.ToString(), "AdminResetPassword",
                $"{adminName} reset the password of {user.Role} {user.FullName} ({user.Email}); they must choose a new one at sign-in");
            await NotifyOtherAdminsAsync(adminUserId, "Password reset by an admin",
                $"{adminName} reset the password of {user.FullName} ({user.Role}).", ct);

            await db.SaveChangesAsync(ct);

            return new(AdminUsersOutcome.Success, "Password reset.",
                new AdminPasswordResetResponse(await LoadDtoAsync(user.Id, ct), temporaryPassword,
                    $"Give {user.FullName} this temporary password in person or by phone. It is shown only once, " +
                    "and they must choose a new password when they sign in."));
        }

        public async Task<AdminUsersResult<UserAccountActionResponse>> ResetAuthenticatorAsync(
            int adminUserId, int userId, CancellationToken ct = default)
        {
            var (user, error) = await LoadSignInTargetAsync(adminUserId, userId, "reset your own authenticator", ct);
            if (user is null)
                return new(error!.Value.Outcome, error.Value.Message);

            if (!user.IsMfaEnabled && user.TotpSecretEncrypted is null)
                return new(AdminUsersOutcome.BadRequest, $"{user.FullName} hasn't set up an authenticator yet.");

            user.IsMfaEnabled = false;
            user.TotpSecretEncrypted = null;
            user.MfaRecoveryCodesHash = null;
            user.SessionVersion++;

            var adminName = await AdminNameAsync(adminUserId, ct);
            audit.Add(adminUserId, "AppUser", user.Id.ToString(), "AdminResetAuthenticator",
                $"{adminName} removed the authenticator of {user.Role} {user.FullName} ({user.Email}); they set up a new one at sign-in");
            notifications.Notify(user.Id, "AuthenticatorReset", "Your authenticator was reset",
                "An admin removed the authenticator app from your account. Link a new one the next time you sign in.");
            await NotifyOtherAdminsAsync(adminUserId, "Authenticator reset by an admin",
                $"{adminName} removed the authenticator of {user.FullName} ({user.Role}).", ct);

            await db.SaveChangesAsync(ct);

            return new(AdminUsersOutcome.Success, "Authenticator reset.",
                new UserAccountActionResponse(await LoadDtoAsync(user.Id, ct),
                    $"{user.FullName} will link a new authenticator app the next time they sign in."));
        }

        public async Task<AdminUsersResult<UserAccountActionResponse>> UnlockAsync(
            int adminUserId, int userId, CancellationToken ct = default)
        {
            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null)
                return new(AdminUsersOutcome.NotFound, "User not found.");

            if (!SecurityRules.IsLocked(user.LockedUntil, DateTime.UtcNow))
                return new(AdminUsersOutcome.BadRequest, "This account isn't locked.");

            user.LockedUntil = null;
            user.FailedLoginCount = 0;

            audit.Add(adminUserId, "AppUser", user.Id.ToString(), "AdminUnlockAccount",
                $"Unlocked sign-in for {user.Role} {user.FullName} ({user.Email})");

            await db.SaveChangesAsync(ct);

            return new(AdminUsersOutcome.Success, "Account unlocked.",
                new UserAccountActionResponse(await LoadDtoAsync(user.Id, ct), $"{user.FullName} can sign in again."));
        }

        // Sign-in state, recent sign-in attempts and recent activity for the user's Security panel
        public async Task<AdminUsersResult<AdminUserSecurityDto>> GetSecurityAsync(int userId, CancellationToken ct = default)
        {
            var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null)
                return new(AdminUsersOutcome.NotFound, "User not found.");

            var now = DateTime.UtcNow;
            var since = now.AddDays(-30);
            var email = user.Email;

            var attempts = await db.LoginAttempts.AsNoTracking()
                .Where(a => a.UserId == userId || (email != null && a.Email == email))
                .OrderByDescending(a => a.At).ThenByDescending(a => a.Id)
                .Take(20)
                .Select(a => new SignInAttemptDto(a.Id, a.At, a.Email, a.IpAddress, a.Outcome))
                .ToListAsync(ct);

            var failed30 = await db.LoginAttempts.AsNoTracking()
                .CountAsync(a => (a.UserId == userId || (email != null && a.Email == email))
                                 && a.At >= since && LoginOutcome.Failures.Contains(a.Outcome), ct);

            var idText = userId.ToString(CultureInfo.InvariantCulture);
            var activity = await (
                    from l in db.AuditLogs.AsNoTracking()
                    where l.ActorUserId == userId || (l.Entity == "AppUser" && l.EntityId == idText)
                    join a in db.Users.AsNoTracking() on l.ActorUserId equals a.Id
                    orderby l.At descending, l.Id descending
                    select new UserActivityDto(l.Id, l.At, a.FullName, l.Action, l.Summary, l.Result, l.Severity, l.IpAddress))
                .Take(20)
                .ToListAsync(ct);

            return new(AdminUsersOutcome.Success, "OK", new AdminUserSecurityDto(
                user.Id,
                HasSignIn(user),
                user.IsMfaEnabled,
                user.MustChangePassword,
                SecurityRules.IsLocked(user.LockedUntil, now) ? user.LockedUntil : null,
                user.FailedLoginCount,
                user.LastLoginAt,
                failed30,
                attempts,
                activity));
        }

        // Agent-registered farmers have no sign-in (placeholder email, random hash)
        private static bool HasSignIn(AppUser user) =>
            !string.IsNullOrWhiteSpace(user.Email)
            && !user.Email.EndsWith(".local", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrEmpty(user.PasswordHash);

        private async Task<(AppUser? User, (AdminUsersOutcome Outcome, string Message)? Error)> LoadSignInTargetAsync(
            int adminUserId, int userId, string selfAction, CancellationToken ct)
        {
            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
            if (user is null)
                return (null, (AdminUsersOutcome.NotFound, "User not found."));

            if (user.Id == adminUserId)
                return (null, (AdminUsersOutcome.BadRequest, $"You can't {selfAction} here. Use your account settings instead."));

            if (!HasSignIn(user))
                return (null, (AdminUsersOutcome.BadRequest,
                    $"{user.FullName} doesn't sign in to AgriFlow; their agent manages the account."));

            return (user, null);
        }

        private async Task<string> AdminNameAsync(int adminUserId, CancellationToken ct) =>
            await db.Users.Where(u => u.Id == adminUserId).Select(u => u.FullName).FirstOrDefaultAsync(ct)
            ?? $"Admin #{adminUserId}";

        // Every other active admin hears about it: one admin taking over accounts shouldn't go unnoticed
        private async Task NotifyOtherAdminsAsync(int adminUserId, string title, string body, CancellationToken ct)
        {
            var adminIds = await db.Users
                .Where(u => u.Role == "Admin" && u.IsActive && u.Id != adminUserId)
                .Select(u => u.Id)
                .ToListAsync(ct);
            foreach (var id in adminIds)
                notifications.Notify(id, "AdminSecurityAction", title, body, "/admin/audit-logs");
        }

        // =================================================================
        // Helpers
        // =================================================================

        private async Task<AdminUserItemDto> LoadDtoAsync(int userId, CancellationToken ct) =>
            ToDto(await ProjectRows(db.Users.AsNoTracking().Where(u => u.Id == userId)).SingleAsync(ct));

        private sealed record UserRow(
            int Id,
            string FullName,
            string? Email,
            string? Phone,
            string Role,
            bool IsActive,
            string? JobTitle,
            DateTime CreatedAt,
            DateTime? LastLoginAt,
            string? SuspendedReason,
            bool MfaEnabled,
            DateTime? LockedUntil,
            string? BusinessName,
            string? BusinessCity,
            string? BusinessStatus,
            string? FarmName,
            string? FarmDistrict,
            string? FarmStatus,
            int AssignedFarmers);

        private static AdminUserItemDto ToDto(UserRow r)
        {
            string? organisation = null;
            string? district = null;
            int? assigned = null;
            string? verificationStatus = null;   // only buyers and farmers are verified

            switch (r.Role)
            {
                case "Buyer":
                    organisation = r.BusinessName;
                    district = r.BusinessCity;
                    verificationStatus = r.BusinessStatus ?? "Pending";
                    break;
                case "Farmer":
                    organisation = r.FarmName;
                    district = r.FarmDistrict;
                    verificationStatus = r.FarmStatus ?? "Unverified";
                    break;
                case "Agent":
                    district = ExtractDistrict(r.JobTitle);
                    assigned = r.AssignedFarmers;
                    var farmersLabel = r.AssignedFarmers == 1 ? "farmer" : "farmers";
                    organisation = district is null
                        ? $"{r.AssignedFarmers} {farmersLabel}"
                        : $"{district} · {r.AssignedFarmers} {farmersLabel}";
                    break;
            }

            var status = !r.IsActive ? "Suspended"
                : verificationStatus is null or "Verified" ? "Active"
                : verificationStatus == "Rejected" ? "Rejected"
                : "Pending";   // business "Pending" / farm "Unverified"

            return new AdminUserItemDto(r.Id, r.FullName, r.Email, r.Phone, r.Role, organisation, district,
                assigned, status, r.CreatedAt, r.LastLoginAt, r.IsActive ? null : r.SuspendedReason,
                r.MfaEnabled, SecurityRules.IsLocked(r.LockedUntil, DateTime.UtcNow) ? r.LockedUntil : null);
        }

        private static string BuildJobTitle(string role, string? district) =>
            role == "Agent" ? $"{AgentTitlePrefix}{DistrictSeparator}{district}" : AdminTitle;

        // "Field agent · Nyagatare" -> "Nyagatare" (same convention as AgentService)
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

        private static string GenerateTemporaryPassword()
        {
            // No look-alike characters (0/O, 1/l/I). Guaranteed upper, lower, digit and symbol.
            const string upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
            const string lower = "abcdefghijkmnpqrstuvwxyz";
            const string digits = "23456789";
            const string symbols = "!@#$%*?";
            const string all = upper + lower + digits + symbols;
            const int length = 12;

            var chars = new char[length];
            chars[0] = upper[RandomNumberGenerator.GetInt32(upper.Length)];
            chars[1] = lower[RandomNumberGenerator.GetInt32(lower.Length)];
            chars[2] = digits[RandomNumberGenerator.GetInt32(digits.Length)];
            chars[3] = symbols[RandomNumberGenerator.GetInt32(symbols.Length)];
            for (var i = 4; i < length; i++)
                chars[i] = all[RandomNumberGenerator.GetInt32(all.Length)];

            RandomNumberGenerator.Shuffle(chars.AsSpan());
            return new string(chars);
        }

        // RFC 4180 quoting + neutralise spreadsheet formulas (=, +, -, @ at the start of a cell).
        private static string Csv(string? value) => CsvWriter.Escape(value);

        private static bool IsValidEmail(string email) =>
            MailAddress.TryCreate(email, out var addr) && addr.Address == email;

        private static string? Normalize(string? value, string? defaultValue, string[] allowed)
        {
            if (string.IsNullOrWhiteSpace(value))
                return defaultValue;

            return allowed.FirstOrDefault(a => a.Equals(value.Trim(), StringComparison.OrdinalIgnoreCase));
        }

        private static bool IsUniqueConstraintViolation(DbUpdateException ex) =>
            ex.InnerException is SqlException { Number: 2601 or 2627 };
    }
}
