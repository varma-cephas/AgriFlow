namespace backend.Services.Interfaces
{
    public interface ITotpMfaService
    {
        (string PlainBase32Secret, string EncryptedSecret, string OtpAuthUri) GenerateSetupPayload(string userEmail);
        bool VerifyCode(string encryptedSecret, string code);
        (List<string> PlainCodes, string HashedJson) GenerateRecoveryCodes(int count = 8);
        bool TryConsumeRecoveryCode(string? hashedJson, string submittedCode, out string? updatedHashedJson);
    }
}
