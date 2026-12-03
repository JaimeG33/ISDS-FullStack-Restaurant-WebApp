import { archivedOrder, checkRecipe } from '../../frontend/src/data/recipe-check.js'
import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { catalogQueries } from './full-catalog.js'
import { ManagerConflict, ManagerInputError } from './manager-inventory.js'

async function ingredientsWithStock(connection:PoolConnection) {
  const [rows] = await connection.query<RowDataPacket[]>(`SELECT g.IngredientID ingredientId,g.Name name,g.UsageUnit usageUnit,g.IsActive isActive,
    CAST(COALESCE(i.QuantityOnHandUsageUnits,0) AS CHAR) balance FROM INGREDIENT g
    LEFT JOIN INVENTORY i ON i.IngredientID=g.IngredientID ORDER BY g.IngredientID`)
  return rows as (RowDataPacket & Parameters<typeof checkRecipe>[2][number])[]
}

export async function managerCatalog(connection: PoolConnection) {
  await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY')
  try {
    const [[version]] = await connection.query<RowDataPacket[]>("SELECT CAST(Version AS CHAR) AS version FROM CATALOG_VERSION WHERE CatalogKey='public_catalog'")
    const data: Record<string, unknown> = { version: version.version }
    for (const [key, sql] of Object.entries(catalogQueries)) {
      if (key === 'ingredients') { data.ingredients = await ingredientsWithStock(connection); continue }
      const [rows] = await connection.query(sql.replace(" WHERE Status = 'Active'", ''))
      data[key] = rows
    }
    await connection.commit()
    return data
  } catch (error) {
    await connection.rollback()
    throw error
  }
}

function requireValue(valid: boolean, message: string): asserts valid {
  if (!valid) throw new ManagerInputError(message)
}
const id = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 4294967295
const flag = (v: unknown) => v === true || v === 1
const integer = (v: unknown) => Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 86400
const money = (v: unknown) => /^\d{1,7}(\.\d{1,2})?$/.test(String(v))
const qty = (v: unknown) => /^\d{1,7}(\.\d{1,3})?$/.test(String(v))
const label = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max

export async function saveProduct(connection: PoolConnection, body: Record<string, unknown>) {
  const { version, product, variants, rules, imageId } = body
  requireValue(typeof version === 'string' && /^\d+$/.test(version), 'Catalog revision is required.')
  requireValue(product !== null && typeof product === 'object', 'Product details are required.')
  const p = product as Record<string, unknown>
  requireValue((p.menuItemId == null || id(p.menuItemId)) && label(p.name,150) && label(p.category,80) &&
    typeof p.description === 'string' && p.description.length <= 10000 &&
    ['Active','Inactive'].includes(String(p.status)), 'Enter valid product details.')
  requireValue(imageId == null || id(imageId), 'Select an existing image.')
  requireValue(Array.isArray(variants) && variants.length <= 30 && Array.isArray(rules) && rules.length <= 100, 'Invalid variants or rules.')
  const variantIds = new Set<number>()
  for (const v of variants) {
    requireValue(v && (v.variantId == null || id(v.variantId) && !variantIds.has(v.variantId)) &&
      label(v.name,50) && money(v.price) && integer(v.basePrepSeconds) &&
      Array.isArray(v.recipe) && v.recipe.length <= 100, 'Check variant names, prices, times and recipes.')
    if (v.variantId != null) variantIds.add(v.variantId)
    const ingredients = new Set<number>()
    for (const row of v.recipe) {
      requireValue(row && id(row.ingredientId) && !ingredients.has(row.ingredientId) &&
        qty(row.quantityRequired) && Number(row.quantityRequired) > 0, 'Each recipe ingredient needs a positive quantity and may appear once.')
      ingredients.add(row.ingredientId)
    }
    requireValue(p.status !== 'Active' || !flag(v.isAvailable) || ingredients.size > 0, 'Available variants need a recipe.')
  }
  const available = variants.filter(v => !v.archived)
  requireValue(p.status !== 'Active' || available.filter(v => flag(v.isDefault)).length === 1,
    'An active product needs exactly one non-archived default variant.')
  const ruleIngredients = new Set<number>()
  for (const rule of rules) {
    requireValue(rule && id(rule.ingredientId) && !ruleIngredients.has(rule.ingredientId) &&
      qty(rule.minFinalQty) && qty(rule.maxFinalQty) && Number(rule.minFinalQty) <= Number(rule.maxFinalQty) &&
      money(rule.addPricePerUnit) && money(rule.removePricePerUnit) &&
      integer(rule.addedPrepSecPerUnit) && integer(rule.removedPrepSecPerUnit), 'Check modification ingredients, limits, prices and times.')
    ruleIngredients.add(rule.ingredientId)
  }

  await connection.beginTransaction()
  try {
    const [[current]] = await connection.query<RowDataPacket[]>("SELECT CAST(Version AS CHAR) AS version FROM CATALOG_VERSION WHERE CatalogKey='public_catalog' FOR UPDATE")
    if (current?.version !== version) throw new ManagerConflict('The catalog changed. Reload it and review your edits before saving.')
    const ingredients = await ingredientsWithStock(connection)
    for (const v of variants) {
      if (v.archived || !flag(v.isAvailable)) continue
      const {errors} = checkRecipe(v.recipe, rules, ingredients)
      requireValue(!errors.length, v.name+' - '+errors.join(' '))
    }
    // The catalog version row serializes manager writes and coordinates with checkout.
    async function next(table: 'MENU_ITEM' | 'MENU_ITEM_VARIANT' | 'RECIPE_INGREDIENT' | 'MENU_ITEM_ALLOWED_MODIFICATION', column: string) {
      const [[row]] = await connection.query<RowDataPacket[]>(`SELECT COALESCE(MAX(${column}),0) + 1 AS nextId FROM ${table}`)
      return Number(row.nextId)
    }
    const productId = id(p.menuItemId) ? Number(p.menuItemId) : await next('MENU_ITEM','MenuItemID')
    if (p.menuItemId == null) {
      await connection.execute('INSERT INTO MENU_ITEM (MenuItemID,Name,Description,Category,Status) VALUES (?,?,?,?,?)', [productId,String(p.name),String(p.description),String(p.category),String(p.status)])
    } else {
      const [[existing]] = await connection.execute<RowDataPacket[]>('SELECT MenuItemID FROM MENU_ITEM WHERE MenuItemID=?',[productId])
      requireValue(!!existing, 'The product no longer exists.')
      await connection.execute('UPDATE MENU_ITEM SET Name=?,Description=?,Category=?,Status=? WHERE MenuItemID=?', [String(p.name),String(p.description),String(p.category),String(p.status),productId])
    }

    const [existingVariants] = await connection.execute<RowDataPacket[]>('SELECT VariantID FROM MENU_ITEM_VARIANT WHERE MenuItemID=?',[productId])
    requireValue([...variantIds].every(value => existingVariants.some(row => row.VariantID === value)), 'A variant does not belong to this product.')
    for (const row of existingVariants.filter(row => !variantIds.has(row.VariantID))) {
      await connection.execute('UPDATE MENU_ITEM_VARIANT SET IsAvailable=0,IsDefault=0,DisplayOrder=? WHERE VariantID=?',[archivedOrder,row.VariantID])
    }
    let recipeId = await next('RECIPE_INGREDIENT','RecipeIngredientID')
    for (const [index,v] of variants.entries()) {
      const variantId = v.variantId ?? await next('MENU_ITEM_VARIANT','VariantID')
      const values = [v.name,v.price,v.basePrepSeconds,!v.archived && flag(v.isDefault),!v.archived && flag(v.isAvailable),v.archived ? archivedOrder : index]
      if (v.variantId == null) {
        await connection.execute('INSERT INTO MENU_ITEM_VARIANT (VariantID,MenuItemID,VariantName,Price,BasePrepSeconds,IsDefault,IsAvailable,DisplayOrder) VALUES (?,?,?,?,?,?,?,?)',[variantId,productId,...values])
      } else {
        await connection.execute('UPDATE MENU_ITEM_VARIANT SET VariantName=?,Price=?,BasePrepSeconds=?,IsDefault=?,IsAvailable=?,DisplayOrder=? WHERE VariantID=?',[...values,variantId])
      }
      await connection.execute('DELETE FROM RECIPE_INGREDIENT WHERE VariantID=?',[variantId])
      for (const row of v.recipe) await connection.execute('INSERT INTO RECIPE_INGREDIENT (RecipeIngredientID,VariantID,IngredientID,QuantityRequired) VALUES (?,?,?,?)',[recipeId++,variantId,row.ingredientId,row.quantityRequired])
    }
    let ruleId = await next('MENU_ITEM_ALLOWED_MODIFICATION','RuleID')
    await connection.execute('DELETE FROM MENU_ITEM_ALLOWED_MODIFICATION WHERE MenuItemID=?',[productId])
    for (const rule of rules) await connection.execute(`
      INSERT INTO MENU_ITEM_ALLOWED_MODIFICATION (RuleID,MenuItemID,IngredientID,CanAdd,CanRemove,MinFinalQty,MaxFinalQty,
        AddPricePerUnit,RemovePricePerUnit,AddedPrepSecPerUnit,RemovedPrepSecPerUnit,IsAvailable) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    `,[ruleId++,productId,rule.ingredientId,flag(rule.canAdd),flag(rule.canRemove),rule.minFinalQty,rule.maxFinalQty,
      rule.addPricePerUnit,rule.removePricePerUnit,rule.addedPrepSecPerUnit,rule.removedPrepSecPerUnit,flag(rule.isAvailable)])
    await connection.execute('UPDATE MENU_ITEM_IMAGE SET IsPrimary=0 WHERE MenuItemID=?',[productId])
    if (imageId != null) await connection.execute('INSERT INTO MENU_ITEM_IMAGE (MenuItemID,ImageID,IsPrimary,DisplayOrder) VALUES (?,?,1,0) ON DUPLICATE KEY UPDATE IsPrimary=1',[productId,Number(imageId)])
    await connection.query("UPDATE CATALOG_VERSION SET Version=Version+1,UpdatedAt=UTC_TIMESTAMP(6) WHERE CatalogKey='public_catalog'")
    await connection.commit()
    return { productId }
  } catch (error) {
    await connection.rollback()
    throw error
  }
}
