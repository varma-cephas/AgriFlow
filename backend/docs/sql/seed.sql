/* =====================================================================
   AgriFlow – seed data for local development and the automated tests

   RUN ORDER (on an empty database):
     1. backend/docs/agriFlow_schema.sql
     2. backend/docs/sql/002_mfa_columns.sql
     3. backend/docs/sql/003_reset_after_key_rotation.sql
     4. THIS FILE   (part 1: test users, part 2: test data)

   sqlcmd needs -I (QUOTED_IDENTIFIER ON) for the schema's filtered index:
     sqlcmd -S <server> -d <database> -I -i seed.sql

   Password for EVERY account: Test@1234 (BCrypt hash, same as the app).
   No account has an authenticator yet: the first sign-in asks the user
   to set one up (Admin and Agent are also asked to change the password).

   NATIONAL IDs: the app stores a National ID encrypted (Data Protection)
   with an HMAC-SHA256 lookup hash keyed by NationalId:HmacKey. Neither
   can be produced from plain SQL, so the seeded farmers use placeholder
   bytes (0x00) and a plain SHA-256 hash. Those test farmers show the
   MASKED ID only: their ID can't be decrypted, can't be found by
   National ID, and a duplicate-ID check won't match them.

   Run it ONCE. If the test users already exist the script stops without
   changing anything.
   ===================================================================== */

IF EXISTS (SELECT 1 FROM app_user WHERE Email = N'admin@agriflow.test')
BEGIN
    RAISERROR('Seed data is already loaded (admin@agriflow.test exists). Nothing was changed.', 16, 1);
    SET NOEXEC ON;
END
GO

/* =====================================================================
   PART 1 – TEST USERS
   admin@ · agent@ · buyer@ (verified business) · pendingbuyer@ ·
   farmer@ (verified) · pendingfarmer@ (unverified) · one farmer
   registered by the agent (no login)
   ===================================================================== */
SET XACT_ABORT ON;
BEGIN TRAN;

DECLARE @pw NVARCHAR(500) = N'$2a$11$P05s2finNvqbE36ni9N7PuA8Ysy0nl4ChoeOKkAp92MhxUE1mpeYa';
DECLARE @admin INT, @agent INT, @buyer1 INT, @buyer2 INT, @farmer1 INT, @farmer2 INT, @farmer3 INT;
DECLARE @biz1 INT, @biz2 INT;

/* ---------- 1. Admin ---------- */
INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role)
VALUES (N'Olivier Mugabo', N'admin@agriflow.test', N'078 555 0100', @pw, N'Admin');
SET @admin = SCOPE_IDENTITY();

/* ---------- 2. Agent ---------- */
INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role)
VALUES (N'Grace Mukamana', N'agent@agriflow.test', N'078 555 0200', @pw, N'Agent');
SET @agent = SCOPE_IDENTITY();

/* ---------- 3. Buyers ---------- */
-- Verified business (can order)
INSERT INTO buyer_business (Name, BusinessType, RdbCompanyCode, Address, City, Phone, VerificationStatus, VerifiedByUserId, VerifiedAt)
VALUES (N'FreshMart Supermarkets', N'Supermarket', N'108452367', N'Kimironko, Kigali', N'Kigali', N'078 555 0142', N'Verified', @admin, SYSUTCDATETIME());
SET @biz1 = SCOPE_IDENTITY();

INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role, BuyerBusinessId, JobTitle)
VALUES (N'Aline Uwase', N'buyer@agriflow.test', N'078 555 0142', @pw, N'Buyer', @biz1, N'Procurement officer');
SET @buyer1 = SCOPE_IDENTITY();

-- Pending business (waiting for verification – can only browse)
INSERT INTO buyer_business (Name, BusinessType, RdbCompanyCode, Address, City, Phone, VerificationStatus)
VALUES (N'Kigali Fresh Foods', N'Processor', N'109331870', N'Gikondo Industrial Zone, Kigali', N'Kigali', N'072 555 0177', N'Pending');
SET @biz2 = SCOPE_IDENTITY();

INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role, BuyerBusinessId, JobTitle)
VALUES (N'Vestine Ingabire', N'pendingbuyer@agriflow.test', N'072 555 0177', @pw, N'Buyer', @biz2, N'Owner');
SET @buyer2 = SCOPE_IDENTITY();

/* ---------- 4. Farmers ----------
   NOTE: real National IDs are encrypted by the app. These test rows use
   placeholder bytes, so they are fine for screens that show the MASKED ID,
   but don't use them to test decrypting the National ID.               */

-- Verified, independent farmer
INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role)
VALUES (N'Jean Bosco Habimana', N'farmer@agriflow.test', N'078 555 0198', @pw, N'Farmer');
SET @farmer1 = SCOPE_IDENTITY();

INSERT INTO farmer_profile (UserId, FarmName, NationalIdEncrypted, NationalIdHash, NationalIdMasked, LandUpi,
    Province, District, Sector, Cell, Village, MainCrops, FarmSizeHa, VerificationStatus, VerifiedByUserId, VerifiedAt)
VALUES (@farmer1, N'Green Hills Farm', 0x00, HASHBYTES('SHA2_256', '1198580123456031'), N'1 1985 8 ••••••• 31', N'3/03/10/04/1001',
    N'Eastern', N'Nyagatare', N'Rukomo', N'Gahurura', N'Ryabega', N'Maize, tomato, beans', 5.0, N'Verified', @admin, SYSUTCDATETIME());

-- Self-registered farmer waiting for verification
INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role)
VALUES (N'Jean Claude Nsengiyumva', N'pendingfarmer@agriflow.test', N'078 555 0611', @pw, N'Farmer');
SET @farmer2 = SCOPE_IDENTITY();

INSERT INTO farmer_profile (UserId, FarmName, NationalIdEncrypted, NationalIdHash, NationalIdMasked, LandUpi,
    Province, District, Sector, Cell, Village, MainCrops, FarmSizeHa, CooperativeName, CooperativeMemberNo, VerificationStatus)
VALUES (@farmer2, N'Ubumwe Farm', 0x00, HASHBYTES('SHA2_256', '1198580654321031'), N'1 1985 8 ••••••• 31', N'3/03/10/04/1187',
    N'Eastern', N'Nyagatare', N'Rukomo', N'Gahurura', N'Ryabega', N'Maize, beans', 3.5, N'Twitezimbere', N'0918', N'Unverified');

-- Farmer registered by the agent (no phone/login, verified automatically)
INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role)
VALUES (N'Innocent Hakizimana', NULL, NULL, NULL, N'Farmer');
SET @farmer3 = SCOPE_IDENTITY();

INSERT INTO farmer_profile (UserId, FarmName, NationalIdEncrypted, NationalIdHash, NationalIdMasked, LandUpi,
    Province, District, Sector, Cell, Village, MainCrops, FarmSizeHa, VerificationStatus, VerifiedByUserId, VerifiedAt, RegisteredByAgentId)
VALUES (@farmer3, N'Hakizimana Family Farm', 0x00, HASHBYTES('SHA2_256', '1199080111111022'), N'1 1990 8 ••••••• 22', N'3/03/10/05/2040',
    N'Eastern', N'Nyagatare', N'Rukomo', N'Nyakagarama', N'Rukomo', N'Beans, cabbage', 2.0, N'Verified', @agent, SYSUTCDATETIME(), @agent);

INSERT INTO agent_farmer_assignment (AgentId, FarmerId, AssignedByUserId, ConsentRecordedAt, ConsentPlace)
VALUES (@agent, @farmer3, NULL, SYSUTCDATETIME(), N'In person at Rukomo');

COMMIT;

/* ---------- Check ---------- */
SELECT u.Id, u.FullName, u.Email, u.Role, b.Name AS Business, b.VerificationStatus AS BusinessStatus,
       f.FarmName, f.VerificationStatus AS FarmStatus
FROM app_user u
LEFT JOIN buyer_business b ON b.Id = u.BuyerBusinessId
LEFT JOIN farmer_profile f ON f.UserId = u.Id
ORDER BY u.Role, u.Id;

GO

/* =====================================================================
   PART 2 – TEST DATA
   More users, seed stock, planting batches, listings, reports, orders in
   every status, invoices, disputes and audit log rows.
   All codes start with "T-" so they don't clash with other data.
   ===================================================================== */
SET XACT_ABORT ON;
BEGIN TRAN;

/* ---------- Existing test users (from agriflow_test_users.sql) ---------- */
DECLARE @pw NVARCHAR(500) = N'$2a$11$P05s2finNvqbE36ni9N7PuA8Ysy0nl4ChoeOKkAp92MhxUE1mpeYa';
DECLARE @admin  INT = (SELECT Id FROM app_user WHERE Email = N'admin@agriflow.test');
DECLARE @agent  INT = (SELECT Id FROM app_user WHERE Email = N'agent@agriflow.test');
DECLARE @buyer  INT = (SELECT Id FROM app_user WHERE Email = N'buyer@agriflow.test');
DECLARE @farmer INT = (SELECT Id FROM app_user WHERE Email = N'farmer@agriflow.test');          -- Jean Bosco, verified
DECLARE @pfarm  INT = (SELECT Id FROM app_user WHERE Email = N'pendingfarmer@agriflow.test');   -- Jean Claude, unverified
DECLARE @biz1   INT = (SELECT BuyerBusinessId FROM app_user WHERE Id = @buyer);                 -- FreshMart (verified)

IF @admin IS NULL OR @agent IS NULL OR @buyer IS NULL OR @farmer IS NULL OR @pfarm IS NULL OR @biz1 IS NULL
BEGIN
    RAISERROR('Run agriflow_test_users.sql first – test users are missing.', 16, 1);
    ROLLBACK; RETURN;
END

/* ---------- Crops (created by the schema script) ---------- */
DECLARE @cTomato INT = (SELECT Id FROM crop WHERE Name = N'Tomato');
DECLARE @cLettuce INT = (SELECT Id FROM crop WHERE Name = N'Lettuce');
DECLARE @cMaize INT = (SELECT Id FROM crop WHERE Name = N'Maize');
DECLARE @cCorn INT = (SELECT Id FROM crop WHERE Name = N'Sweet corn');
DECLARE @cCarrot INT = (SELECT Id FROM crop WHERE Name = N'Carrot');
DECLARE @cCabbage INT = (SELECT Id FROM crop WHERE Name = N'Cabbage');
DECLARE @cOkra INT = (SELECT Id FROM crop WHERE Name = N'Okra');
DECLARE @cOnion INT = (SELECT Id FROM crop WHERE Name = N'Red onion');
DECLARE @cPotato INT = (SELECT Id FROM crop WHERE Name = N'Irish potato');

/* =====================================================================
   1. MORE USERS  (Verification, Users & roles, Assignments)
   ===================================================================== */
DECLARE @agent2 INT, @biz3 INT, @biz4 INT, @u3 INT, @u4 INT, @f3 INT, @f4 INT, @f5 INT;

-- Second agent (no farmers yet)
INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role)
VALUES (N'Patrick Mugisha', N'agent2@agriflow.test', N'078 555 0210', @pw, N'Agent');
SET @agent2 = SCOPE_IDENTITY();

-- Another PENDING business (Verification – Businesses tab)
INSERT INTO buyer_business (Name, BusinessType, RdbCompanyCode, Address, City, Phone, VerificationStatus, CreatedAt)
VALUES (N'Kigali Grand Hotel', N'Hotel', N'107760412', N'KN 3 Ave, Kigali', N'Kigali', N'078 555 0301', N'Pending', DATEADD(DAY,-2,SYSUTCDATETIME()));
SET @biz3 = SCOPE_IDENTITY();
INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role, BuyerBusinessId, JobTitle)
VALUES (N'Kevin Rugamba', N'hotel@agriflow.test', N'078 555 0301', @pw, N'Buyer', @biz3, N'Purchasing manager');
SET @u3 = SCOPE_IDENTITY();

-- A REJECTED business (Rejected tab) – RDB code with letters fails the format check
INSERT INTO buyer_business (Name, BusinessType, RdbCompanyCode, Address, City, Phone, VerificationStatus, VerifiedByUserId, VerifiedAt, RejectionReason, CreatedAt)
VALUES (N'Musanze Mart', N'Supermarket', N'RDB-1234', N'Musanze town', N'Musanze', N'073 555 0144', N'Rejected', @admin, DATEADD(DAY,-5,SYSUTCDATETIME()),
        N'RDB company code is not valid. Please send the certificate.', DATEADD(DAY,-8,SYSUTCDATETIME()));
SET @biz4 = SCOPE_IDENTITY();
INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role, BuyerBusinessId, JobTitle)
VALUES (N'Pierre Habineza', N'rejectedbuyer@agriflow.test', N'073 555 0144', @pw, N'Buyer', @biz4, N'Owner');
SET @u4 = SCOPE_IDENTITY();

-- Verified independent farmer WITHOUT an agent (Assignments: "farmers without an agent")
INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role)
VALUES (N'Eric Bizimana', N'farmer3@agriflow.test', N'078 555 0402', @pw, N'Farmer');
SET @f3 = SCOPE_IDENTITY();
INSERT INTO farmer_profile (UserId, FarmName, NationalIdEncrypted, NationalIdHash, NationalIdMasked, LandUpi,
    Province, District, Sector, Cell, Village, MainCrops, FarmSizeHa, VerificationStatus, VerifiedByUserId, VerifiedAt)
VALUES (@f3, N'Bizimana Farm', 0x00, HASHBYTES('SHA2_256','T-1198780000000402'), N'1 1987 8 ••••••• 02', N'T-3/03/10/06/0402',
    N'Eastern', N'Nyagatare', N'Karangazi', N'Rwisirabo', N'Nyagashanga', N'Beans, maize', 4.0, N'Verified', @admin, DATEADD(DAY,-20,SYSUTCDATETIME()));

-- Self-registered farmer waiting for verification, with a VISIT REQUEST (Farms tab + visit)
INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role)
VALUES (N'Chantal Mukamurenzi', N'farmer4@agriflow.test', N'078 555 0442', @pw, N'Farmer');
SET @f4 = SCOPE_IDENTITY();
INSERT INTO farmer_profile (UserId, FarmName, NationalIdEncrypted, NationalIdHash, NationalIdMasked, LandUpi,
    Province, District, Sector, Cell, Village, MainCrops, FarmSizeHa, VerificationStatus, CreatedAt)
VALUES (@f4, N'Rugende Farm', 0x00, HASHBYTES('SHA2_256','T-1199270000000442'), N'1 1992 7 ••••••• 42', N'T-3/03/11/02/0442',
    N'Eastern', N'Nyagatare', N'Karangazi', N'Rwisirabo', N'Nyagashanga', N'Tomato, cabbage', 2.5, N'Unverified', DATEADD(DAY,-1,SYSUTCDATETIME()));

INSERT INTO farm_visit_request (FarmerId, AgentId, RequestedByUserId, VisitBy, Note, Status)
VALUES (@f4, @agent, @admin, CAST(DATEADD(DAY,3,SYSUTCDATETIME()) AS DATE), N'Please confirm the parcel matches the UPI.', N'Requested');

-- A REJECTED farm (Rejected tab)
INSERT INTO app_user (FullName, Email, Phone, PasswordHash, Role)
VALUES (N'Theoneste Bizimungu', N'farmer5@agriflow.test', N'078 555 0505', @pw, N'Farmer');
SET @f5 = SCOPE_IDENTITY();
INSERT INTO farmer_profile (UserId, FarmName, NationalIdEncrypted, NationalIdHash, NationalIdMasked, LandUpi,
    Province, District, Sector, Cell, Village, MainCrops, FarmSizeHa, VerificationStatus, VerifiedByUserId, VerifiedAt, RejectionReason)
VALUES (@f5, N'Kivu Hills Farm', 0x00, HASHBYTES('SHA2_256','T-1198580000000505'), N'1 1985 8 ••••••• 05', N'T-4/01/02/03/0505',
    N'Western', N'Rubavu', N'Gisenyi', N'Umuganda', N'Bugoyi', N'Irish potato', 1.5, N'Rejected', @admin, DATEADD(DAY,-3,SYSUTCDATETIME()),
    N'Land UPI belongs to a different district.');

/* =====================================================================
   2. SEED STOCK + PLANTING BATCHES + LISTINGS  (Jean Bosco's farm)
   ===================================================================== */
DECLARE @s1 INT,@s2 INT,@s3 INT,@s4 INT,@s5 INT,@s6 INT,@s7 INT,@s8 INT,@s9 INT;
INSERT INTO seed_stock (FarmerId,CropId,Variety,Supplier,Quantity,Unit) VALUES (@farmer,@cCarrot,N'T-Nantes',N'Hinga Inputs',30,N'kg');  SET @s1=SCOPE_IDENTITY();
INSERT INTO seed_stock (FarmerId,CropId,Variety,Supplier,Quantity,Unit) VALUES (@farmer,@cTomato,N'T-Roma',N'Agro-Input Ltd',8,N'kg');   SET @s2=SCOPE_IDENTITY();
INSERT INTO seed_stock (FarmerId,CropId,Variety,Supplier,Quantity,Unit) VALUES (@farmer,@cLettuce,N'T-Green',N'Hinga Inputs',5,N'kg');   SET @s3=SCOPE_IDENTITY();
INSERT INTO seed_stock (FarmerId,CropId,Variety,Supplier,Quantity,Unit) VALUES (@farmer,@cCabbage,N'T-Copenhagen',N'Imbuto Supply',18,N'kg'); SET @s4=SCOPE_IDENTITY();
INSERT INTO seed_stock (FarmerId,CropId,Variety,Supplier,Quantity,Unit) VALUES (@farmer,@cOkra,N'T-Clemson',N'Imbuto Supply',24,N'kg');  SET @s5=SCOPE_IDENTITY();
INSERT INTO seed_stock (FarmerId,CropId,Variety,Supplier,Quantity,Unit) VALUES (@farmer,@cCorn,N'T-Golden',N'Agro-Input Ltd',42,N'kg');  SET @s6=SCOPE_IDENTITY();
INSERT INTO seed_stock (FarmerId,CropId,Variety,Supplier,Quantity,Unit) VALUES (@farmer,@cOnion,N'T-Red Creole',N'Hinga Inputs',12,N'kg'); SET @s7=SCOPE_IDENTITY();
INSERT INTO seed_stock (FarmerId,CropId,Variety,Supplier,Quantity,Unit) VALUES (@farmer,@cPotato,N'T-Kinigi',N'RAB',200,N'kg');          SET @s8=SCOPE_IDENTITY();
INSERT INTO seed_stock (FarmerId,CropId,Variety,Supplier,Quantity,Unit) VALUES (@pfarm,@cMaize,N'T-Hybrid',N'Agro-Input Ltd',25,N'kg');  SET @s9=SCOPE_IDENTITY();

DECLARE @b1 INT,@b2 INT,@b3 INT,@b4 INT,@b5 INT,@b6 INT,@b7 INT,@b8 INT,@b9 INT;
-- Harvested batches
INSERT INTO planting_batch (BatchCode,FarmerId,SeedStockId,QuantityPlanted,PlantingDate,PredictedHarvestDate,FieldName,AreaHa,Status,ActualYield,YieldUnit,HarvestDate,RecordedByUserId)
VALUES (N'T-B-01',@farmer,@s1,6,'2026-08-05','2026-10-14',N'North field',0.5,N'Harvested',58,N'crates','2026-11-14',@farmer); SET @b1=SCOPE_IDENTITY();
INSERT INTO planting_batch (BatchCode,FarmerId,SeedStockId,QuantityPlanted,PlantingDate,PredictedHarvestDate,FieldName,AreaHa,Status,ActualYield,YieldUnit,HarvestDate,RecordedByUserId)
VALUES (N'T-B-02',@farmer,@s2,4,'2026-08-10','2026-11-08',N'North field',0.5,N'Harvested',120,N'crates','2026-11-10',@farmer); SET @b2=SCOPE_IDENTITY();
INSERT INTO planting_batch (BatchCode,FarmerId,SeedStockId,QuantityPlanted,PlantingDate,PredictedHarvestDate,FieldName,AreaHa,Status,ActualYield,YieldUnit,HarvestDate,RecordedByUserId)
VALUES (N'T-B-03',@farmer,@s3,2,'2026-09-05','2026-11-04',N'East field',0.3,N'Harvested',120,N'crates','2026-11-06',@agent); SET @b3=SCOPE_IDENTITY();
INSERT INTO planting_batch (BatchCode,FarmerId,SeedStockId,QuantityPlanted,PlantingDate,PredictedHarvestDate,FieldName,AreaHa,Status,ActualYield,YieldUnit,HarvestDate,RecordedByUserId)
VALUES (N'T-B-04',@farmer,@s4,3,'2026-08-20','2026-10-29',N'East field',0.4,N'Harvested',200,N'bags','2026-10-30',@farmer); SET @b4=SCOPE_IDENTITY();
INSERT INTO planting_batch (BatchCode,FarmerId,SeedStockId,QuantityPlanted,PlantingDate,PredictedHarvestDate,FieldName,AreaHa,Status,ActualYield,YieldUnit,HarvestDate,RecordedByUserId)
VALUES (N'T-B-05',@farmer,@s5,2,'2026-08-01','2026-09-30',N'South field',0.2,N'Harvested',30,N'crates','2026-10-02',@farmer); SET @b5=SCOPE_IDENTITY();
INSERT INTO planting_batch (BatchCode,FarmerId,SeedStockId,QuantityPlanted,PlantingDate,PredictedHarvestDate,FieldName,AreaHa,Status,ActualYield,YieldUnit,HarvestDate,RecordedByUserId)
VALUES (N'T-B-07',@farmer,@s7,4,'2026-07-01','2026-10-19',N'South field',0.5,N'Harvested',400,N'bags','2026-10-20',@farmer); SET @b7=SCOPE_IDENTITY();
INSERT INTO planting_batch (BatchCode,FarmerId,SeedStockId,QuantityPlanted,PlantingDate,PredictedHarvestDate,FieldName,AreaHa,Status,ActualYield,YieldUnit,HarvestDate,RecordedByUserId)
VALUES (N'T-B-08',@farmer,@s8,100,'2026-07-10','2026-10-18',N'Hill field',1.0,N'Harvested',60,N'bags','2026-10-19',@farmer); SET @b8=SCOPE_IDENTITY();
-- Active (growing) batches
INSERT INTO planting_batch (BatchCode,FarmerId,SeedStockId,QuantityPlanted,PlantingDate,PredictedHarvestDate,FieldName,AreaHa,Status,RecordedByUserId)
VALUES (N'T-B-06',@farmer,@s6,20,'2026-09-13','2026-12-12',N'South field',1.0,N'Active',@farmer); SET @b6=SCOPE_IDENTITY();
INSERT INTO planting_batch (BatchCode,FarmerId,SeedStockId,QuantityPlanted,PlantingDate,PredictedHarvestDate,FieldName,AreaHa,Status,RecordedByUserId)
VALUES (N'T-B-09',@pfarm,@s9,10,'2026-11-01','2027-01-30',N'Main field',1.0,N'Active',@pfarm); SET @b9=SCOPE_IDENTITY();

DECLARE @lCarrot INT,@lTomato INT,@lLettuce INT,@lCabbage INT,@lOkra INT,@lCorn INT,@lOnion INT,@lPotato INT,@lMaize INT;
INSERT INTO listing (ListingCode,BatchId,FarmerId,CropId,Grade,Unit,UnitSizeKg,PricePerUnit,MinOrderQty,EstimatedQty,ReservedQty,AvailableQty,Status,Description)
VALUES (N'T-L-01',@b1,@farmer,@cCarrot,'A',N'crate',25,15000,10,58,0,38,N'Available',N'Washed Nantes carrots in 25 kg crates.'); SET @lCarrot=SCOPE_IDENTITY();
INSERT INTO listing (ListingCode,BatchId,FarmerId,CropId,Grade,Unit,UnitSizeKg,PricePerUnit,MinOrderQty,EstimatedQty,ReservedQty,AvailableQty,Status)
VALUES (N'T-L-02',@b2,@farmer,@cTomato,'A',N'crate',25,12000,20,120,0,40,N'Available'); SET @lTomato=SCOPE_IDENTITY();
INSERT INTO listing (ListingCode,BatchId,FarmerId,CropId,Grade,Unit,UnitSizeKg,PricePerUnit,MinOrderQty,EstimatedQty,ReservedQty,AvailableQty,Status)
VALUES (N'T-L-03',@b3,@farmer,@cLettuce,'A',N'crate',10,9000,10,120,0,40,N'Available'); SET @lLettuce=SCOPE_IDENTITY();
INSERT INTO listing (ListingCode,BatchId,FarmerId,CropId,Grade,Unit,UnitSizeKg,PricePerUnit,MinOrderQty,EstimatedQty,ReservedQty,AvailableQty,Status)
VALUES (N'T-L-04',@b4,@farmer,@cCabbage,'B',N'bag',50,12000,10,200,0,100,N'Available'); SET @lCabbage=SCOPE_IDENTITY();
INSERT INTO listing (ListingCode,BatchId,FarmerId,CropId,Grade,Unit,UnitSizeKg,PricePerUnit,MinOrderQty,EstimatedQty,ReservedQty,AvailableQty,Status)
VALUES (N'T-L-05',@b5,@farmer,@cOkra,'A',N'crate',20,14000,5,30,0,0,N'SoldOut'); SET @lOkra=SCOPE_IDENTITY();
INSERT INTO listing (ListingCode,BatchId,FarmerId,CropId,Grade,Unit,UnitSizeKg,PricePerUnit,MinOrderQty,EstimatedQty,ReservedQty,AvailableQty,Status)
VALUES (N'T-L-06',@b6,@farmer,@cCorn,'A',N'tonne',1000,640000,0.5,6.0,1.0,0,N'Upcoming'); SET @lCorn=SCOPE_IDENTITY();
-- Suspicious listing that buyers REPORTED (Moderation – Reported tab)
INSERT INTO listing (ListingCode,BatchId,FarmerId,CropId,Grade,Unit,UnitSizeKg,PricePerUnit,MinOrderQty,EstimatedQty,ReservedQty,AvailableQty,Status)
VALUES (N'T-L-07',@b7,@farmer,@cOnion,'B',N'bag',100,90000,10,400,0,400,N'Available'); SET @lOnion=SCOPE_IDENTITY();
-- Listing HIDDEN by an admin (Moderation – Hidden tab)
INSERT INTO listing (ListingCode,BatchId,FarmerId,CropId,Grade,Unit,UnitSizeKg,PricePerUnit,MinOrderQty,EstimatedQty,ReservedQty,AvailableQty,Status,HiddenBy,HiddenReason)
VALUES (N'T-L-08',@b8,@farmer,@cPotato,'B',N'bag',100,45000,5,60,0,60,N'Hidden',N'Admin',N'Grade A claimed but delivered potatoes were grade B.'); SET @lPotato=SCOPE_IDENTITY();
-- Listing from the UNVERIFIED farm (must NOT show on the marketplace)
INSERT INTO listing (ListingCode,BatchId,FarmerId,CropId,Grade,Unit,UnitSizeKg,PricePerUnit,MinOrderQty,EstimatedQty,ReservedQty,AvailableQty,Status)
VALUES (N'T-L-09',@b9,@pfarm,@cMaize,'A',N'bag',100,50000,5,40,0,0,N'Upcoming'); SET @lMaize=SCOPE_IDENTITY();

/* =====================================================================
   3. LISTING REPORTS  (Moderation)
   ===================================================================== */
INSERT INTO listing_report (ListingId, ReportedByUserId, Reason, Status, CreatedAt)
VALUES (@lOnion, @buyer, N'Quantity looks unrealistic for this farm size (400 bags).', N'Open', DATEADD(DAY,-1,SYSUTCDATETIME())),
       (@lOnion, @u3,    N'Price far above market for grade B onions.',            N'Open', DATEADD(HOUR,-5,SYSUTCDATETIME())),
       (@lPotato, @buyer, N'Wrong grade on delivery.',                              N'Hidden', DATEADD(DAY,-6,SYSUTCDATETIME()));
UPDATE listing_report SET ReviewedByUserId = @admin, ReviewedAt = DATEADD(DAY,-5,SYSUTCDATETIME()), ReviewNote = N'Confirmed with the buyer.'
WHERE ListingId = @lPotato;

/* =====================================================================
   4. ORDERS IN EVERY STATUS  (FreshMart = buyer@agriflow.test)
   ===================================================================== */
DECLARE @o INT, @oi INT;
DECLARE @addr NVARCHAR(250) = N'FreshMart · Kimironko, Kigali';

-- T-AF-1001  PLACED – can be CANCELLED by the buyer (AGRI-25)
INSERT INTO orders (OrderNumber,BuyerBusinessId,PlacedByUserId,DeliveryAddress,DeliveryDate,Status,TotalAmount,CreatedAt)
VALUES (N'T-AF-1001',@biz1,@buyer,@addr,CAST(DATEADD(DAY,5,SYSUTCDATETIME()) AS DATE),N'Placed',300000,SYSUTCDATETIME()); SET @o=SCOPE_IDENTITY();
INSERT INTO order_item (OrderId,ListingId,QtyRequested,UnitPrice,Status) VALUES (@o,@lCarrot,20,15000,N'Placed');

-- T-AF-1002  CONFIRMED (partly: 50 of 60)
INSERT INTO orders (OrderNumber,BuyerBusinessId,PlacedByUserId,DeliveryAddress,DeliveryDate,Status,TotalAmount,CreatedAt)
VALUES (N'T-AF-1002',@biz1,@buyer,@addr,CAST(DATEADD(DAY,3,SYSUTCDATETIME()) AS DATE),N'Confirmed',600000,DATEADD(DAY,-2,SYSUTCDATETIME())); SET @o=SCOPE_IDENTITY();
INSERT INTO order_item (OrderId,ListingId,QtyRequested,QtyConfirmed,UnitPrice,Status,ConfirmedAt)
VALUES (@o,@lTomato,60,50,12000,N'Confirmed',DATEADD(DAY,-1,SYSUTCDATETIME()));

-- T-AF-1003  DISPATCHED – ready for the DELIVERY CHECK (AGRI-34)
INSERT INTO orders (OrderNumber,BuyerBusinessId,PlacedByUserId,DeliveryAddress,DeliveryDate,Status,TotalAmount,CreatedAt)
VALUES (N'T-AF-1003',@biz1,@buyer,@addr,CAST(SYSUTCDATETIME() AS DATE),N'Dispatched',270000,DATEADD(DAY,-10,SYSUTCDATETIME())); SET @o=SCOPE_IDENTITY();
INSERT INTO order_item (OrderId,ListingId,QtyRequested,QtyConfirmed,QtyDispatched,UnitPrice,Status,VehicleInfo,ConfirmedAt,DispatchedAt)
VALUES (@o,@lLettuce,30,30,30,9000,N'Dispatched',N'RAD 452 B · Eric Nshuti',DATEADD(DAY,-9,SYSUTCDATETIME()),DATEADD(HOUR,-6,SYSUTCDATETIME()));

-- T-AF-1004  DELIVERED with 2 REJECTED + UNPAID invoice + OPEN DISPUTE (AGRI-35, AGRI-37)
INSERT INTO orders (OrderNumber,BuyerBusinessId,PlacedByUserId,DeliveryAddress,DeliveryDate,Status,TotalAmount,CreatedAt)
VALUES (N'T-AF-1004',@biz1,@buyer,@addr,CAST(DATEADD(DAY,-4,SYSUTCDATETIME()) AS DATE),N'Invoiced',456000,DATEADD(DAY,-12,SYSUTCDATETIME())); SET @o=SCOPE_IDENTITY();
INSERT INTO order_item (OrderId,ListingId,QtyRequested,QtyConfirmed,QtyDispatched,QtyAccepted,QtyRejected,RejectReason,UnitPrice,Status,ConfirmedAt,DispatchedAt,DeliveredAt)
VALUES (@o,@lCabbage,40,40,40,38,2,N'Rotten',12000,N'Delivered',DATEADD(DAY,-11,SYSUTCDATETIME()),DATEADD(DAY,-5,SYSUTCDATETIME()),DATEADD(DAY,-4,SYSUTCDATETIME())); SET @oi=SCOPE_IDENTITY();
INSERT INTO invoice (InvoiceNumber,OrderId,Amount,Status,IssuedAt,DueDate)
VALUES (N'T-INV-1004',@o,456000,N'Unpaid',DATEADD(DAY,-4,SYSUTCDATETIME()),CAST(DATEADD(DAY,3,SYSUTCDATETIME()) AS DATE));
INSERT INTO dispute (OrderItemId,RaisedByUserId,BuyerStatement,FarmerStatement,Status,CreatedAt)
VALUES (@oi,@farmer,N'Two bags at the bottom of the truck were soft and smelled.',
        N'All 40 bags were checked at loading. The truck waited 5 hours in the sun at the gate.',N'Open',DATEADD(DAY,-2,SYSUTCDATETIME()));

-- T-AF-1005  DELIVERED + invoice PAID
INSERT INTO orders (OrderNumber,BuyerBusinessId,PlacedByUserId,DeliveryAddress,DeliveryDate,Status,TotalAmount,CreatedAt)
VALUES (N'T-AF-1005',@biz1,@buyer,@addr,'2026-10-10',N'Paid',420000,'2026-10-04'); SET @o=SCOPE_IDENTITY();
INSERT INTO order_item (OrderId,ListingId,QtyRequested,QtyConfirmed,QtyDispatched,QtyAccepted,QtyRejected,UnitPrice,Status,ConfirmedAt,DispatchedAt,DeliveredAt)
VALUES (@o,@lOkra,30,30,30,30,0,14000,N'Delivered','2026-10-05','2026-10-09','2026-10-10');
INSERT INTO invoice (InvoiceNumber,OrderId,Amount,Status,IssuedAt,DueDate,PaidAt,PaymentMethod,PaymentReference)
VALUES (N'T-INV-1005',@o,420000,N'Paid','2026-10-10','2026-10-24','2026-10-20',N'Mobile money (simulated)',N'SIM-0001');

-- T-AF-1006  DELIVERED + invoice OVERDUE (unpaid, due date passed)
INSERT INTO orders (OrderNumber,BuyerBusinessId,PlacedByUserId,DeliveryAddress,DeliveryDate,Status,TotalAmount,CreatedAt)
VALUES (N'T-AF-1006',@biz1,@buyer,@addr,'2026-10-28',N'Invoiced',240000,'2026-10-20'); SET @o=SCOPE_IDENTITY();
INSERT INTO order_item (OrderId,ListingId,QtyRequested,QtyConfirmed,QtyDispatched,QtyAccepted,QtyRejected,UnitPrice,Status,ConfirmedAt,DispatchedAt,DeliveredAt)
VALUES (@o,@lCabbage,20,20,20,20,0,12000,N'Delivered','2026-10-21','2026-10-27','2026-10-28');
INSERT INTO invoice (InvoiceNumber,OrderId,Amount,Status,IssuedAt,DueDate)
VALUES (N'T-INV-1006',@o,240000,N'Unpaid','2026-10-28','2026-11-11');

-- T-AF-1007  RESERVED on the upcoming sweet corn (1.0 t)
INSERT INTO orders (OrderNumber,BuyerBusinessId,PlacedByUserId,DeliveryAddress,Status,TotalAmount,CreatedAt)
VALUES (N'T-AF-1007',@biz1,@buyer,@addr,N'Reserved',640000,DATEADD(DAY,-20,SYSUTCDATETIME())); SET @o=SCOPE_IDENTITY();
INSERT INTO order_item (OrderId,ListingId,QtyRequested,UnitPrice,Status,ReservedAt)
VALUES (@o,@lCorn,1.0,640000,N'Reserved',DATEADD(DAY,-20,SYSUTCDATETIME()));

-- T-AF-1008  CANCELLED by the buyer
INSERT INTO orders (OrderNumber,BuyerBusinessId,PlacedByUserId,DeliveryAddress,Status,TotalAmount,CancelledByUserId,CancelReason,CreatedAt)
VALUES (N'T-AF-1008',@biz1,@buyer,@addr,N'Cancelled',180000,@buyer,N'Ordered from another supplier',DATEADD(DAY,-15,SYSUTCDATETIME())); SET @o=SCOPE_IDENTITY();
INSERT INTO order_item (OrderId,ListingId,QtyRequested,UnitPrice,Status,CancelType)
VALUES (@o,@lTomato,15,12000,N'Cancelled',N'Buyer');

/* =====================================================================
   5. AUDIT LOG  (Audit log + Admin dashboard "recent activity")
   ===================================================================== */
INSERT INTO audit_log (At, ActorUserId, OnBehalfOfFarmerId, Entity, EntityId, Action, Summary, Result) VALUES
 (DATEADD(MINUTE,-30,SYSUTCDATETIME()), @agent, @farmer, N'SeedStock', CAST(@s2 AS NVARCHAR(40)), N'Updated seed stock', N'Tomato · Roma: 12 kg → 8 kg', N'Success'),
 (DATEADD(MINUTE,-25,SYSUTCDATETIME()), @buyer, NULL, N'Order', N'T-AF-1001', N'Placed order', N'T-AF-1001 · 20 crates · RWF 300,000', N'Success'),
 (DATEADD(MINUTE,-20,SYSUTCDATETIME()), @agent2, @farmer, N'Farmer', CAST(@farmer AS NVARCHAR(40)), N'Opened farmer workspace', N'Farmer not assigned to this agent', N'Blocked'),
 (DATEADD(MINUTE,-10,SYSUTCDATETIME()), @admin, NULL, N'BuyerBusiness', CAST(@biz4 AS NVARCHAR(40)), N'Rejected business', N'Musanze Mart · invalid RDB code', N'Success');

COMMIT;

/* =====================================================================
   QUICK CHECK – what was created
   ===================================================================== */
SELECT 'Businesses' AS What, VerificationStatus AS Status, COUNT(*) AS Count FROM buyer_business GROUP BY VerificationStatus
UNION ALL SELECT 'Farms', VerificationStatus, COUNT(*) FROM farmer_profile GROUP BY VerificationStatus
UNION ALL SELECT 'Listings', Status, COUNT(*) FROM listing GROUP BY Status
UNION ALL SELECT 'Order items', Status, COUNT(*) FROM order_item GROUP BY Status
UNION ALL SELECT 'Invoices', Status, COUNT(*) FROM invoice GROUP BY Status
UNION ALL SELECT 'Reports', Status, COUNT(*) FROM listing_report GROUP BY Status
UNION ALL SELECT 'Disputes', Status, COUNT(*) FROM dispute GROUP BY Status
UNION ALL SELECT 'Visit requests', Status, COUNT(*) FROM farm_visit_request GROUP BY Status;

GO
SET NOEXEC OFF;
GO
