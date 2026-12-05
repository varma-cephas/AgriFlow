/* =====================================================================
   AgriFlow – 002: add the app_user columns newer code expects

   Older databases were created before authenticator MFA, last-login
   tracking and job titles existed. This script adds each column ONLY if
   it is missing, with the same type and default as docs/agriFlow_schema.sql.
   Safe to run more than once, and does nothing on a database created
   from the current schema.
   ===================================================================== */

IF COL_LENGTH('dbo.app_user', 'JobTitle') IS NULL
    ALTER TABLE dbo.app_user ADD JobTitle NVARCHAR(100) NULL;

IF COL_LENGTH('dbo.app_user', 'IsMfaEnabled') IS NULL
    ALTER TABLE dbo.app_user ADD IsMfaEnabled BIT NOT NULL
        CONSTRAINT DF_user_mfa_enabled DEFAULT 0;

IF COL_LENGTH('dbo.app_user', 'TotpSecretEncrypted') IS NULL
    ALTER TABLE dbo.app_user ADD TotpSecretEncrypted NVARCHAR(500) NULL;

IF COL_LENGTH('dbo.app_user', 'MfaRecoveryCodesHash') IS NULL
    ALTER TABLE dbo.app_user ADD MfaRecoveryCodesHash NVARCHAR(1500) NULL;

IF COL_LENGTH('dbo.app_user', 'LastLoginAt') IS NULL
    ALTER TABLE dbo.app_user ADD LastLoginAt DATETIME2 NULL;
GO

SELECT c.name AS ColumnName, t.name AS Type, c.max_length AS MaxBytes, c.is_nullable AS Nullable
FROM sys.columns c
JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID('dbo.app_user')
  AND c.name IN ('JobTitle', 'IsMfaEnabled', 'TotpSecretEncrypted', 'MfaRecoveryCodesHash', 'LastLoginAt')
ORDER BY c.column_id;
