import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise'

// One consistent statement. Never return private inventory counts to shoppers.
export async function availability(db: Pool | PoolConnection) {
  const [rows] = await db.query<RowDataPacket[]>(`
    SELECT (SELECT CAST(Version AS CHAR) FROM CATALOG_VERSION WHERE CatalogKey='menu_presentation') presentationVersion, CAST(c.Version AS CHAR) AS version, missing.VariantID AS id
    FROM CATALOG_VERSION c LEFT JOIN (
      SELECT DISTINCT v.VariantID FROM MENU_ITEM_VARIANT v
      JOIN MENU_ITEM m ON m.MenuItemID=v.MenuItemID AND m.Status='Active'
      JOIN RECIPE_INGREDIENT r ON r.VariantID=v.VariantID
      LEFT JOIN INVENTORY i ON i.IngredientID=r.IngredientID
      WHERE v.IsAvailable=1 AND COALESCE(i.QuantityOnHandUsageUnits,0)<r.QuantityRequired
    ) missing ON TRUE WHERE c.CatalogKey='public_catalog'`)
  if (!rows[0]) throw new Error('Missing catalog revision')
  return {presentationVersion:String(rows[0].presentationVersion),catalogVersion:String(rows[0].version), outOfStock:rows.flatMap(r=>r.id==null?[]:[Number(r.id)])}
}
