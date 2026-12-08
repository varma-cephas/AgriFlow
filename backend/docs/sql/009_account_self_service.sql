/* =====================================================================
   AgriFlow – 009: account self-service

   app_user.SessionVersion: goes up when a user changes their password or
   signs out their other devices; sign-in tokens with an older value stop
   working. Added ONLY if missing, with the same type and default as
   docs/agriFlow_schema.sql. Safe to run more than once.
   ===================================================================== */

IF COL_LENGTH('dbo.app_user', 'SessionVersion') IS NULL
    ALTER TABLE dbo.app_user ADD SessionVersion INT NOT NULL
        CONSTRAINT DF_user_session DEFAULT 0;
GO
