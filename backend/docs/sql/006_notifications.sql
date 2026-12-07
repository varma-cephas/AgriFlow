/* =====================================================================
   AgriFlow – 006: in-app notifications

   Creates the notification table ONLY if it is missing, the same as in
   docs/agriFlow_schema.sql. Safe to run more than once.
   ===================================================================== */

IF OBJECT_ID('dbo.notification', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.notification (
        Id         BIGINT IDENTITY(1,1) PRIMARY KEY,
        UserId     INT           NOT NULL REFERENCES dbo.app_user(Id),
        Type       NVARCHAR(40)  NOT NULL,
        Title      NVARCHAR(150) NOT NULL,
        Body       NVARCHAR(500) NULL,
        Link       NVARCHAR(200) NULL,
        IsRead     BIT           NOT NULL CONSTRAINT DF_n_read DEFAULT 0,
        CreatedAt  DATETIME2     NOT NULL CONSTRAINT DF_n_created DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX IX_n_user ON dbo.notification(UserId, IsRead, CreatedAt DESC);
END
GO
