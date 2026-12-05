namespace backend.Models.Auth
{
    /// <summary>Result of a registration attempt. Controllers map it to 2xx / 409 / 400.</summary>
    public enum RegistrationOutcome
    {
        Success,
        Conflict,   // duplicate email, National ID, land UPI or RDB code
        Invalid     // any other validation failure
    }
}
