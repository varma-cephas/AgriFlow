/* =====================================================================
   AgriFlow – 012: account security and threat monitoring

   app_user.MustChangePassword: the next sign-in must replace the password
     (new staff accounts and admin password resets).
   app_user.FailedLoginCount / LockedUntil: 5 wrong passwords or codes in a
     row lock sign-in for 15 minutes.
   audit_log.Severity / IpAddress: Info, Warning or Critical, and where the
     request came from.
   login_attempt: every sign-in attempt, used for the security alerts.

   Everything is added ONLY if it is missing, with the same types and
   defaults as docs/agriFlow_schema.sql. Safe to run more than once.
   ===================================================================== */

SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF COL_LENGTH('dbo.app_user', 'MustChangePassword') IS NULL
BEGIN
    ALTER TABLE dbo.app_user ADD MustChangePassword BIT NOT NULL
        CONSTRAINT DF_u_must_change DEFAULT 0;

    -- Staff who haven't finished their first sign-in still have the temporary password
    EXEC('UPDATE dbo.app_user SET MustChangePassword = 1 WHERE Role IN (''Agent'', ''Admin'') AND IsMfaEnabled = 0;');
END

IF COL_LENGTH('dbo.app_user', 'FailedLoginCount') IS NULL
    ALTER TABLE dbo.app_user ADD FailedLoginCount INT NOT NULL
        CONSTRAINT DF_u_failed_logins DEFAULT 0;

IF COL_LENGTH('dbo.app_user', 'LockedUntil') IS NULL
    ALTER TABLE dbo.app_user ADD LockedUntil DATETIME2 NULL;
GO

IF COL_LENGTH('dbo.audit_log', 'Severity') IS NULL
BEGIN
    ALTER TABLE dbo.audit_log ADD Severity NVARCHAR(10) NOT NULL
        CONSTRAINT DF_a_severity DEFAULT 'Info'
        CONSTRAINT CK_a_severity CHECK (Severity IN ('Info','Warning','Critical'));

    -- Earlier rows: same levels as AuditSeverity in the API
    EXEC('
        UPDATE dbo.audit_log SET Severity = ''Critical''
        WHERE Action IN (''ChangeUserRole'', ''AdminResetPassword'', ''AdminResetAuthenticator'')
           OR (Action = ''CreateUser'' AND Summary LIKE ''Created Admin %'');

        UPDATE dbo.audit_log SET Severity = ''Warning''
        WHERE Severity = ''Info''
          AND (Result = ''Blocked''
               OR Action IN (''DeactivateUser'', ''BanAfterRejections'', ''UsedMfaRecoveryCode'',
                             ''CompletedDataErasure'', ''AccountLocked'', ''ExportedUsers'', ''AccessDenied''));
    ');
END

IF COL_LENGTH('dbo.audit_log', 'IpAddress') IS NULL
    ALTER TABLE dbo.audit_log ADD IpAddress NVARCHAR(45) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_a_severity')
    CREATE INDEX IX_a_severity ON dbo.audit_log(Severity, At DESC);
GO

IF OBJECT_ID('dbo.login_attempt', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.login_attempt (
        Id         BIGINT IDENTITY(1,1) PRIMARY KEY,
        At         DATETIME2     NOT NULL CONSTRAINT DF_la_at DEFAULT SYSUTCDATETIME(),
        Email      NVARCHAR(256) NOT NULL,       -- as typed (lower case), also for unknown accounts
        UserId     INT           NULL REFERENCES dbo.app_user(Id),
        IpAddress  NVARCHAR(45)  NULL,
        Outcome    NVARCHAR(20)  NOT NULL
                   CONSTRAINT CK_la_outcome CHECK (Outcome IN
                       ('Success','WrongPassword','UnknownAccount','Locked','Suspended','WrongCode'))
    );
    CREATE INDEX IX_la_at ON dbo.login_attempt(At DESC);
    CREATE INDEX IX_la_email ON dbo.login_attempt(Email, At DESC);
    CREATE INDEX IX_la_ip ON dbo.login_attempt(IpAddress, At DESC);
END
GO
