/* Apply to an existing AgriFlow database before deploying AGRI-18. */
IF COL_LENGTH(N'dbo.crop', N'YieldFactor') IS NULL
BEGIN
	ALTER TABLE dbo.crop
		ADD YieldFactor DECIMAL(10,2) NOT NULL
			CONSTRAINT DF_crop_yield DEFAULT (10)
			CONSTRAINT CK_crop_yield CHECK (YieldFactor > 0);
END;
