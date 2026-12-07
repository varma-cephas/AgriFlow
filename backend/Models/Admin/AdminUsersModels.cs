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
        string? SuspendedReason = null   // only set while the account is deactivated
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

    public record UserAccountActionResponse(
        AdminUserItemDto User,
        string Message
    );

    // ---------- Service result ----------

    public enum AdminUsersOutcome { Success, BadRequest, NotFound, Conflict }

    public record AdminUsersResult<T>(AdminUsersOutcome Outcome, string Message, T? Data = default);
}
