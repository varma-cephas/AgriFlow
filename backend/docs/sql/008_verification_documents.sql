/* =====================================================================
   AgriFlow – 008: verification documents

   Land title / ID photo (farms) and RDB certificate (businesses).
   Creates the verification_document table ONLY if it is missing, the
   same as in docs/agriFlow_schema.sql. Safe to run more than once.
   ===================================================================== */

IF OBJECT_ID('dbo.verification_document', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.verification_document (
        Id                INT IDENTITY(1,1) PRIMARY KEY,
        FarmerUserId      INT            NULL REFERENCES dbo.farmer_profile(UserId),
        BuyerBusinessId   INT            NULL REFERENCES dbo.buyer_business(Id),
        Type              NVARCHAR(20)   NOT NULL
                          CONSTRAINT CK_vd_type CHECK (Type IN ('LandTitle','NationalId','RdbCertificate')),
        StorageKey        NVARCHAR(200)  NOT NULL CONSTRAINT UX_vd_key UNIQUE,
        FileName          NVARCHAR(150)  NOT NULL,
        ContentType       NVARCHAR(50)   NOT NULL,
        SizeBytes         INT            NOT NULL,
        UploadedByUserId  INT            NOT NULL REFERENCES dbo.app_user(Id),
        UploadedAt        DATETIME2      NOT NULL CONSTRAINT DF_vd_uploaded DEFAULT SYSUTCDATETIME(),
        CONSTRAINT CK_vd_owner CHECK ((FarmerUserId IS NULL AND BuyerBusinessId IS NOT NULL) OR (FarmerUserId IS NOT NULL AND BuyerBusinessId IS NULL))
    );
    CREATE UNIQUE INDEX UX_vd_farm_type ON dbo.verification_document(FarmerUserId, Type) WHERE FarmerUserId IS NOT NULL;
    CREATE UNIQUE INDEX UX_vd_business_type ON dbo.verification_document(BuyerBusinessId, Type) WHERE BuyerBusinessId IS NOT NULL;
END
GO
