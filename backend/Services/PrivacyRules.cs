namespace backend.Services
{
    public static class PrivacyRules
    {
        /// <summary>
        /// Version of the privacy notice users accept. Change it (and the notice page) when the notice
        /// changes in a way users must agree to again; everyone is then asked once more after sign-in.
        /// </summary>
        public const string CurrentVersion = "2026-12";
    }
}
