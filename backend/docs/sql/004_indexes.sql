/* =====================================================================
   004 – indexes for the farmer pages, dashboards and order details
   Safe to run more than once: each index is only created if it's missing.
   The same indexes are in agriFlow_schema.sql for new databases.

   order_item(ListingId, Status) is not added: IX_oi_listing
   (ListingId, Status, ReservedAt) already covers it.
   ===================================================================== */

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_l_farmer' AND object_id = OBJECT_ID(N'dbo.listing'))
    CREATE INDEX IX_l_farmer ON listing(FarmerId, Status);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_pb_farmer' AND object_id = OBJECT_ID(N'dbo.planting_batch'))
    CREATE INDEX IX_pb_farmer ON planting_batch(FarmerId, Status);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_oi_order' AND object_id = OBJECT_ID(N'dbo.order_item'))
    CREATE INDEX IX_oi_order ON order_item(OrderId);
GO

/* ---------- Check ---------- */
SELECT OBJECT_NAME(i.object_id) AS TableName, i.name AS IndexName
FROM sys.indexes i
WHERE i.name IN (N'IX_l_farmer', N'IX_pb_farmer', N'IX_oi_order', N'IX_oi_listing')
ORDER BY TableName, IndexName;