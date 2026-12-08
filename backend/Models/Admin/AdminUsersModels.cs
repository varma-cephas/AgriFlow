namespace backend.Models.Admin
{
    // ---------- Requests ----------

    public class CreateAdminUserRequest
    {
        public string? FullName { get; set; }
        public string? Role { get; set; }      // Agent or Admin only
        public string? Email { get; set; }
        public string? Phone { get; set; }
        public string? District { get; set; }  // required for agents
    }

    public class ChangeUserRoleRequest
    {
        public string? Role { get; set; }      // Agent or Admin only
        public string? District { get; set; }  // required when the new role is Agent
    }

    public class DeactivateUserRequest
    {
        public string? Reason { get; set; }    // required, shown to the user when they try to sign in
    }

    // Edit a user. Email, National ID and land UPI can't be changed here.
    public class UpdateAdminUserRequest
    {
        public string? FullName { get; set; }
        public string? Phone { get; set; }
        public string? District { get; set; }          // agents only, required for them
        public UpdateFarmDetails? Farm { get; set; }    // farmers only
        public UpdateBusinessDetails? Business { get; set; }  // buyers only
    }

    public class UpdateFarmDetails
    {
        public string? FarmName { get; set; }
        public string? Province { get; set; }
        public string? District { get; set; }
        public string? Sector { get; set; }
        public string? Cell { get; set; }
        public string? Village { get; set; }
        public string? MainCrops { get; set; }
        public decimal? FarmSizeHa { get; set; }
        public string? CooperativeName { get; set; }
        public string? CooperativeMemberNo { get; set; }
    }

    public class UpdateBusinessDetails
    {
        public string? Name { get; set; }
        public string? BusinessType { get; set; }
        public string? RdbCompanyCode { get; set; }
        public string? Address { get; set; }
        public string? City { get; set; }
        public string? Phone { get; set; }
    }

    // ---------- Responses ----------

    public record AdminUserItemDto(
        int Id,
        string FullName,
        string? Email,
        string? Phone,
        string Role,
        string? Organisation,
        string? District,          // agents: from JobTitle; farmers: farm district; buyers: business city
        int? AssignedFarmers,      // agents only
        string Status,             // Active | Pending | Rejected | Suspended
        DateTime CreatedAt,
        DateTime? LastLoginAt,
        string? SuspendedReason = null,  // only set while the account is deactivated
        bool MfaEnabled = false,
        DateTime? LockedUntil = null     // only set while sign-in is locked
    );

    public record UserRoleCountsDto(int All, int Farmer, int Buyer, int Agent, int Admin);

    public record UserKpisDto(
        int TotalAccounts,
        int Agents,
        int NewThisMonth,
        int Admins,
        int AgentDistricts,        // distinct districts across agents
        int NewFarmersThisMonth,
        int NewBuyersThisMonth
    );

    public record AdminUserListResponse(
        int Page,
        int PageSize,
        int TotalItems,
        int TotalPages,
        UserRoleCountsDto Counts,
        UserKpisDto Kpis,
        List<AdminUserItemDto> Items
    );

    public record CreatedAdminUserResponse(
        AdminUserItemDto User,
        string TemporaryPassword,  // shown once – never stored in plain text
        string Message
    );

    public record ChangeUserRoleResponse(
        AdminUserItemDto User,
        string PreviousRole,
        string Message
    );

    // Everything the Edit pop-up shows. Email, National ID and land UPI are read-only.
    public record AdminUserDetailDto(
        int Id,
        string FullName,
        string? Email,
        string? Phone,
        string Role,
        string? District,          // agents only
        FarmDetailsDto? Farm,
        BusinessDetailsDto? Business
    );

    public record FarmDetailsDto(
        string FarmName,
        string NationalIdMasked,
        string LandUpi,
        string Province,
        string District,
        string Sector,
        string Cell,
        string Village,
        string MainCrops,
        decimal? FarmSizeHa,
        string? CooperativeName,
        string? CooperativeMemberNo
    );

    public record BusinessDetailsDto(
        string Name,
        string BusinessType,
        string RdbCompanyCode,
        string Address,
        string City,
        string? Phone
    );

    public record UserAccountActionResponse(
        AdminUserItemDto User,
        string Message
    );

    // ---------- Sign-in help and security panel ----------

    public record AdminPasswordResetResponse(
        AdminUserItemDto User,
        string TemporaryPassword,  // shown once – never stored in plain text
        string Message
    );

    public record SignInAttemptDto(long Id, DateTime At, string Email, string? IpAddress, string Outcome);

    public record UserActivityDto(
        long Id, DateTime At, string ActorName, string Action, string? Summary, string Result, string Severity, string? IpAddress);

    public record AdminUserSecurityDto(
        int UserId,
        bool CanSignIn,             // false for agent-managed farmers
        bool MfaEnabled,
        bool MustChangePassword,
        DateTime? LockedUntil,
        int FailedLoginCount,       // wrong passwords / codes in a row right now
        DateTime? LastLoginAt,
        int FailedLast30Days,
        IReadOnlyList<SignInAttemptDto> RecentSignIns,
        IReadOnlyList<UserActivityDto> RecentActivity
    );

    // ---------- Service result ----------

    public enum AdminUsersOutcome { Success, BadRequest, NotFound, Conflict }

    public record AdminUsersResult<T>(AdminUsersOutcome Outcome, string Message, T? Data = default);
}
