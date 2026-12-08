/* =====================================================================
   AgriFlow – 011: farm ratings

   farm_rating: a buyer's 1–5 star rating (and optional comment) of a farm
   for one delivered order. A farm's average shows to buyers from 3 ratings.

   Created ONLY if missing, the same as in docs/agriFlow_schema.sql.
   Safe to run more than once.
   ===================================================================== */

IF OBJECT_ID('dbo.farm_rating', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.farm_rating (
        Id               INT IDENTITY(1,1) PRIMARY KEY,
        OrderId          INT           NOT NULL REFERENCES dbo.orders(Id),
        FarmerId         INT           NOT NULL REFERENCES dbo.farmer_profile(UserId),
        BuyerBusinessId  INT           NOT NULL REFERENCES dbo.buyer_business(Id),
        RatedByUserId    INT           NOT NULL REFERENCES dbo.app_user(Id),
        Stars            TINYINT       NOT NULL CONSTRAINT CK_fr_stars CHECK (Stars BETWEEN 1 AND 5),
        Comment          NVARCHAR(300) NULL,
        CreatedAt        DATETIME2     NOT NULL CONSTRAINT DF_fr_created DEFAULT SYSUTCDATETIME(),
        UpdatedAt        DATETIME2     NOT NULL CONSTRAINT DF_fr_updated DEFAULT SYSUTCDATETIME(),
        CommentHidden    BIT           NOT NULL CONSTRAINT DF_fr_hidden DEFAULT 0,
        ReportStatus     NVARCHAR(10)  NULL
                         CONSTRAINT CK_fr_report CHECK (ReportStatus IN ('Open','Kept','Hidden')),
        ReportReason     NVARCHAR(300) NULL,
        ReportedAt       DATETIME2     NULL,
        ReviewedByUserId INT           NULL REFERENCES dbo.app_user(Id),
        ReviewedAt       DATETIME2     NULL,
        ReviewNote       NVARCHAR(500) NULL
    );
    CREATE UNIQUE INDEX UX_fr_order_farm ON dbo.farm_rating(OrderId, FarmerId);
    CREATE INDEX IX_fr_farmer ON dbo.farm_rating(FarmerId);
END
GO
