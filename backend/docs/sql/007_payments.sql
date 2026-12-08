/* =====================================================================
   AgriFlow – 007: payment records

   Buyers report a payment (method, reference, date); an admin confirms
   or rejects it. Creates the payment table ONLY if it is missing, the
   same as in docs/agriFlow_schema.sql. Safe to run more than once.
   ===================================================================== */

IF OBJECT_ID('dbo.payment', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.payment (
        Id                INT IDENTITY(1,1) PRIMARY KEY,
        InvoiceId         INT            NOT NULL REFERENCES dbo.invoice(Id),
        Amount            DECIMAL(14,2)  NOT NULL CONSTRAINT CK_p_amount CHECK (Amount > 0),
        Method            NVARCHAR(20)   NOT NULL
                          CONSTRAINT CK_p_method CHECK (Method IN ('MobileMoney','BankTransfer','Cash')),
        Reference         NVARCHAR(60)   NOT NULL,
        PaidOn            DATE           NOT NULL,
        Status            NVARCHAR(10)   NOT NULL CONSTRAINT DF_p_status DEFAULT 'Pending'
                          CONSTRAINT CK_p_status CHECK (Status IN ('Pending','Confirmed','Rejected')),
        SubmittedByUserId INT            NOT NULL REFERENCES dbo.app_user(Id),
        SubmittedAt       DATETIME2      NOT NULL CONSTRAINT DF_p_submitted DEFAULT SYSUTCDATETIME(),
        ReviewedByUserId  INT            NULL REFERENCES dbo.app_user(Id),
        ReviewedAt        DATETIME2      NULL,
        RejectReason      NVARCHAR(300)  NULL,
        ReceiptNumber     NVARCHAR(20)   NULL
    );
    CREATE UNIQUE INDEX UX_p_receipt ON dbo.payment(ReceiptNumber) WHERE ReceiptNumber IS NOT NULL;
    CREATE UNIQUE INDEX UX_p_reference ON dbo.payment(Method, Reference) WHERE Status <> 'Rejected';
    CREATE UNIQUE INDEX UX_p_pending ON dbo.payment(InvoiceId) WHERE Status = 'Pending';
    CREATE INDEX IX_p_status ON dbo.payment(Status, SubmittedAt DESC);
END
GO
