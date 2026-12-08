/* =====================================================================
   AgriFlow – 010: privacy (consent and erasure requests)

   app_user.PrivacyPolicyVersion / PrivacyAcceptedAt: which privacy notice
   the user accepted and when. Existing users have none and are asked
   once after their next sign-in.

   privacy_request: requests to erase personal data, handled by an admin.

   Everything is created ONLY if missing, the same as in
   docs/agriFlow_schema.sql. Safe to run more than once.
   ===================================================================== */

IF COL_LENGTH('dbo.app_user', 'PrivacyPolicyVersion') IS NULL
    ALTER TABLE dbo.app_user ADD PrivacyPolicyVersion NVARCHAR(20) NULL;

IF COL_LENGTH('dbo.app_user', 'PrivacyAcceptedAt') IS NULL
    ALTER TABLE dbo.app_user ADD PrivacyAcceptedAt DATETIME2 NULL;
GO

IF OBJECT_ID('dbo.privacy_request', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.privacy_request (
        Id               INT IDENTITY(1,1) PRIMARY KEY,
        UserId           INT           NOT NULL REFERENCES dbo.app_user(Id),
        Type             NVARCHAR(20)  NOT NULL CONSTRAINT DF_pr_type DEFAULT 'Erasure',
        Status           NVARCHAR(20)  NOT NULL CONSTRAINT DF_pr_status DEFAULT 'Pending'
                         CONSTRAINT CK_pr_status CHECK (Status IN ('Pending','Completed','Rejected')),
        Reason           NVARCHAR(500) NULL,
        RequestedAt      DATETIME2     NOT NULL CONSTRAINT DF_pr_requested DEFAULT SYSUTCDATETIME(),
        ReviewedByUserId INT           NULL REFERENCES dbo.app_user(Id),
        ReviewedAt       DATETIME2     NULL,
        ReviewNote       NVARCHAR(500) NULL
    );
    CREATE UNIQUE INDEX UX_pr_pending ON dbo.privacy_request(UserId) WHERE Status = 'Pending';
END
GO
