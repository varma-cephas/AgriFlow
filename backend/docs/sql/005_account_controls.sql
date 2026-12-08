/* =====================================================================
   AgriFlow – 005: verification rejection limit

   buyer_business.RejectionCount / farmer_profile.RejectionCount:
   how many times verification was rejected. The 3rd rejection
   deactivates the account.

   Each column is added ONLY if it is missing, with the same type and
   default as docs/agriFlow_schema.sql. Safe to run more than once.
   ===================================================================== */

IF COL_LENGTH('dbo.buyer_business', 'RejectionCount') IS NULL
    ALTER TABLE dbo.buyer_business ADD RejectionCount INT NOT NULL
        CONSTRAINT DF_bb_rejections DEFAULT 0;

IF COL_LENGTH('dbo.farmer_profile', 'RejectionCount') IS NULL
    ALTER TABLE dbo.farmer_profile ADD RejectionCount INT NOT NULL
        CONSTRAINT DF_fp_rejections DEFAULT 0;
GO

-- Rows rejected before this script count as one rejection
UPDATE dbo.buyer_business SET RejectionCount = 1
WHERE VerificationStatus = 'Rejected' AND RejectionCount = 0;

UPDATE dbo.farmer_profile SET RejectionCount = 1
WHERE VerificationStatus = 'Rejected' AND RejectionCount = 0;
GO
