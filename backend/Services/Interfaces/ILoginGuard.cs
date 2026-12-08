using backend.Data.Entities;

namespace backend.Services.Interfaces
{
    public interface ILoginGuard
    {
        // Adds a login_attempt row (LoginOutcome value)
        void Record(string email, int? userId, string outcome);

        // Records a wrong password or code and counts it; returns true when this attempt locked the account
        bool Fail(AppUser user, string outcome);

        // Records a completed sign-in and clears the failure count and any lock
        void Succeed(AppUser user);
    }
}
