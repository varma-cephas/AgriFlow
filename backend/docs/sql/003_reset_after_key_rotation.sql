/* =====================================================================
   AgriFlow – 003: reset MFA after the encryption key rotation

   WHY
   The Data Protection key file (backend/App_Data/keys/key-469c4199-...xml)
   was committed to the public repository. That key encrypts every user's
   authenticator (TOTP) secret, so anyone with the repository could decrypt
   the secrets stored with it and generate valid sign-in codes. Every secret
   and recovery code created while that key was in use must be treated as
   compromised.

   National IDs were also hashed with the JWT signing key instead of a
   separate key. They are now hashed with NationalId:HmacKey, so hashes
   stored before this change no longer match new ones, and National IDs
   encrypted with the old key cannot be decrypted with a new key.
   Test farmers should be re-seeded (docs/sql/seed.sql) on a fresh database;
   real farmers would need to re-enter their National ID.

   WHAT IT DOES
   Turns MFA off for every account and deletes the stored secret and
   recovery codes. Passwords are not changed. At the next sign-in each user
   is asked to scan a new QR code (the normal first-time setup).

   Run once on each database after deploying the new keys. Safe to run again.
   ===================================================================== */

UPDATE app_user
SET IsMfaEnabled         = 0,
    TotpSecretEncrypted  = NULL,
    MfaRecoveryCodesHash = NULL;

SELECT COUNT(*) AS UsersReset FROM app_user WHERE IsMfaEnabled = 0;
