import type { PoolConnection, RowDataPacket } from 'mysql2/promise'

// Identifiers are copied from the captured live catalog DDL. No writes or private tables.
export const catalogQueries = {
  products: "SELECT MenuItemID AS menuItemId, Name AS name, Description AS description, Category AS category, DisplayOrder AS displayOrder, Status AS status FROM MENU_ITEM WHERE Status = 'Active' ORDER BY DisplayOrder,MenuItemID",
  categories:'SELECT CategoryID id,CategoryName name FROM MENU_CATEGORY WHERE IsActive=1 ORDER BY DisplayOrder,CategoryID',
  memberships:'SELECT MenuItemID menuItemId,CategoryID categoryId,DisplayOrder displayOrder FROM MENU_ITEM_CATEGORY ORDER BY DisplayOrder,MenuItemID',
  variants: 'SELECT VariantID AS variantId, ConfigurationImageID AS configurationImageId, MenuItemID AS menuItemId, VariantName AS name, CAST(Price AS CHAR) AS price, SizeID AS sizeId, VariationID AS variationId, Calories AS calories, Description AS optionDescription, BasePrepSeconds AS basePrepSeconds, IsDefault AS isDefault, IsAvailable AS isAvailable, DisplayOrder AS displayOrder FROM MENU_ITEM_VARIANT ORDER BY MenuItemID, DisplayOrder, VariantID',
  sizes:'SELECT SizeID sizeId,MenuItemID menuItemId,SizeName name,DisplayOrder displayOrder FROM MENU_ITEM_SIZE ORDER BY MenuItemID,DisplayOrder,SizeID',
  variations:'SELECT VariationID variationId,MenuItemID menuItemId,VariationName name,DisplayOrder displayOrder FROM MENU_ITEM_VARIATION ORDER BY MenuItemID,DisplayOrder,VariationID',
  ingredients: 'SELECT IngredientID AS ingredientId, Name AS name, UsageUnit AS usageUnit, AllergenInfo AS allergenInfo, IsActive AS isActive FROM INGREDIENT ORDER BY IngredientID',
  recipes: 'SELECT RecipeIngredientID AS recipeIngredientId, VariantID AS variantId, IngredientID AS ingredientId, CAST(QuantityRequired AS CHAR) AS quantityRequired FROM RECIPE_INGREDIENT ORDER BY VariantID, IngredientID, RecipeIngredientID',
  modifications: 'SELECT RuleID AS ruleId, MenuItemID AS menuItemId, IngredientID AS ingredientId, CanAdd AS canAdd, CanRemove AS canRemove, CAST(MinFinalQty AS CHAR) AS minFinalQty, CAST(MaxFinalQty AS CHAR) AS maxFinalQty, CAST(AddPricePerUnit AS CHAR) AS addPricePerUnit, CAST(RemovePricePerUnit AS CHAR) AS removePricePerUnit, AddedPrepSecPerUnit AS addedPrepSecPerUnit, RemovedPrepSecPerUnit AS removedPrepSecPerUnit, IsAvailable AS isAvailable FROM MENU_ITEM_ALLOWED_MODIFICATION ORDER BY MenuItemID, IngredientID, RuleID',
  images: 'SELECT ThumbnailKey AS thumbnailKey, ImageID AS imageId, AssetPath AS assetPath, AltText AS altText, IsActive AS isActive FROM IMAGE_ASSET WHERE IsActive=1 ORDER BY ImageID',
  productImages: 'SELECT MenuItemID AS menuItemId, ImageID AS imageId, IsPrimary AS isPrimary, DisplayOrder AS displayOrder FROM MENU_ITEM_IMAGE ORDER BY MenuItemID, DisplayOrder, ImageID',
  uiImages: 'SELECT ImageRole AS imageRole, ImageID AS imageId FROM UI_IMAGE_ASSIGNMENT ORDER BY ImageRole',
} as const

// During rollout the owner may apply the optional photo column after the application.
export async function readCatalogRows(sql:string,read:(statement:string)=>Promise<RowDataPacket[]>){
  const field='ConfigurationImageID AS configurationImageId, '
  try{return await read(sql)}catch(error){
    if(!sql.includes(field)||(error as {code?:string}).code!=='ER_BAD_FIELD_ERROR'||!String(error).includes('ConfigurationImageID'))throw error
    return read(sql.replace(field,''))
  }
}

export async function queryFullCatalog(connection: PoolConnection) {
  await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
  await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY')
  try {
    const [versions] = await connection.query<RowDataPacket[]>({
      sql: "SELECT (SELECT CAST(Version AS CHAR) FROM CATALOG_VERSION WHERE CatalogKey='menu_presentation') presentationVersion, CAST(Version AS CHAR) AS version FROM CATALOG_VERSION WHERE CatalogKey = ?",
      values: ['public_catalog'], timeout: 5000,
    })
    if (versions.length !== 1 || !/^\d+$/.test(versions[0].version)) throw new Error('Invalid catalog version')
    const data = {} as Record<keyof typeof catalogQueries, RowDataPacket[]>
    for (const key of Object.keys(catalogQueries) as (keyof typeof catalogQueries)[]) {
      data[key] = await readCatalogRows(catalogQueries[key],async sql=>(await connection.query<RowDataPacket[]>({sql,timeout:5000}))[0])
    }
    // Only expose associations belonging to public products and their variants.
    const products = new Set(data.products.map(row => row.menuItemId))
    data.sizes = data.sizes.filter(row=>products.has(row.menuItemId))
    data.variations = data.variations.filter(row=>products.has(row.menuItemId))
    data.variants = data.variants.filter(row => products.has(row.menuItemId))
    const variants = new Set(data.variants.map(row => row.variantId))
    data.recipes = data.recipes.filter(row => variants.has(row.variantId))
    data.modifications = data.modifications.filter(row => products.has(row.menuItemId))
    data.productImages = data.productImages.filter(row => products.has(row.menuItemId))
    data.memberships=data.memberships.filter(m=>products.has(m.menuItemId)&&data.categories.some(c=>c.id===m.categoryId))
    data.categories=data.categories.filter(c=>data.memberships.some(m=>m.categoryId===c.id))
    await connection.commit()
    return { presentationVersion:versions[0].presentationVersion, formatVersion: 1, catalogKey: 'public_catalog', catalogVersion: String(versions[0].version), ...data }
  } catch (error) {
    await connection.rollback().catch(() => undefined)
    throw error
  }
}
