import type { PoolConnection } from 'mysql2/promise'
import { rows, revisions, bump } from './manager-catalog.js'
import { ManagerConflict, ManagerInputError } from './manager-inventory.js'
import { allocateCheckoutId } from './checkout-id.js'

function need(ok: unknown, message: string): asserts ok {
  if (!ok) throw new ManagerInputError(message)
}
function field(x: unknown, n: number) {
  need(
    typeof x === 'string' && x.trim() && x.trim().length <= n,
    'Check required names and units.',
  )
  return x.trim()
}
export function opening(factor: unknown, count: unknown) {
  need(
    typeof factor === 'string' &&
      /^\d{1,8}(\.\d{1,4})?$/.test(factor) &&
      +factor > 0,
    'Enter a positive conversion.',
  )
  need(
    typeof count === 'string' && /^\d{1,9}(\.\d{1,3})?$/.test(count),
    'Enter a nonnegative opening quantity.',
  )
  const amount =
    Math.round(
      (Number(
        factor.replace('.', '').padEnd(factor.split('.')[0].length + 4, '0'),
      ) *
        Number(
          count.replace('.', '').padEnd(count.split('.')[0].length + 3, '0'),
        )) /
        10000,
    ) / 1000
  need(
    amount < 1e9 && (!+count || amount > 0),
    'Opening balance is outside inventory precision.',
  )
  return amount
}
export async function setup(
  db: PoolConnection,
  employee: number,
  input?: Record<string, unknown>,
) {
  await db.beginTransaction()
  try {
    const rev = await revisions(db, true)
    if (!input) {
      const items = await rows(
        db,
        'SELECT MenuItemID id,Name name,Status state FROM MENU_ITEM ORDER BY Name',
      )
      const ingredients = await rows(
        db,
        "SELECT IngredientID id,Name name,UsageUnit unit,PurchaseUnit buy,UsageUnitsPerPurchase factor,AllergenInfo allergy,IF(IsActive,'Active','Archived') state FROM INGREDIENT ORDER BY Name",
      )
      const links = await rows(
        db,
        'SELECT IngredientID ingredient,MenuItemID item FROM RECIPE_INGREDIENT JOIN MENU_ITEM_VARIANT USING(VariantID) UNION SELECT IngredientID,MenuItemID FROM MENU_ITEM_ALLOWED_MODIFICATION',
      )
      const options = await rows(
        db,
        "SELECT VariantID id,CONCAT(Name,' / ',VariantName) name FROM MENU_ITEM_VARIANT JOIN MENU_ITEM USING(MenuItemID) WHERE Status='Active' AND MENU_ITEM_VARIANT.DisplayOrder<>4294967295 ORDER BY Name,VariantName",
      )
      await db.commit()
      return { ...rev, items, ingredients, links, options }
    }
    if (
      input.version !== rev.version ||
      input.presentationVersion !== rev.presentationVersion
    )
      throw new ManagerConflict('Menu changed. Refresh before saving.')
    const { action, id } = input
    let created = 0
    if (action === 'create') {
      const name = field(input.name, 150),
        category = Number(input.category)
      const [c] = await rows(
        db,
        'SELECT CategoryName name FROM MENU_CATEGORY WHERE CategoryID=? AND IsActive=1',
        [category],
      )
      need(c, 'Choose an active category.')
      const [next] = await rows(
        db,
        'SELECT COALESCE(MAX(MenuItemID),0)+1 id,COALESCE(MAX(DisplayOrder),0)+1 pos FROM MENU_ITEM',
      )
      created = Number(next.id)
      await db.execute(
        "INSERT INTO MENU_ITEM(MenuItemID,Name,Description,Category,Status,DisplayOrder) VALUES (?,?,'',?,'Draft',?)",
        [created, name, c.name, next.pos],
      )
      await db.execute(
        'INSERT INTO MENU_ITEM_CATEGORY SELECT ?,?,COALESCE(MAX(DisplayOrder),0)+1,1 FROM MENU_ITEM_CATEGORY WHERE CategoryID=?',
        [created, category, category],
      )
      await db.execute(
        "INSERT INTO MENU_ITEM_VARIANT(VariantID,MenuItemID,VariantName,Price,BasePrepSeconds,IsDefault,IsAvailable,DisplayOrder) SELECT COALESCE(MAX(VariantID),0)+1,?,'Standard',0,0,1,0,1 FROM MENU_ITEM_VARIANT",
        [created],
      )
    } else if (action === 'conversion') {
      need(
        typeof id === 'number' && Number.isSafeInteger(id),
        'Choose an ingredient.',
      )
      opening(input.factor, '0')
      const buy = field(input.buy, 30),
        allergy = input.allergy ? field(input.allergy, 255) : null
      need(
        (
          await rows(
            db,
            'SELECT IngredientID FROM INGREDIENT WHERE IngredientID=? AND IsActive=1',
            [id],
          )
        ).length > 0,
        'Choose an active ingredient.',
      )
      await db.execute(
        'UPDATE INGREDIENT SET PurchaseUnit=?,UsageUnitsPerPurchase=?,AllergenInfo=? WHERE IngredientID=?',
        [buy, String(input.factor), allergy, id],
      )
    } else if (action === 'ingredient') {
      const name = field(input.name, 150),
        unit = field(input.unit, 30),
        buy = field(input.buy, 30),
        amount = opening(input.factor, input.count)
      const allergy = input.allergy ? field(input.allergy, 255) : null
      need(
        !(
          await rows(db, 'SELECT IngredientID FROM INGREDIENT WHERE Name=?', [
            name,
          ])
        ).length,
        'Ingredient already exists. Use or restore the existing record.',
      )
      created = Number(
        (
          await rows(
            db,
            'SELECT COALESCE(MAX(IngredientID),0)+1 id FROM INGREDIENT',
          )
        )[0].id,
      )
      await db.execute(
        'INSERT INTO INGREDIENT(IngredientID,Name,UsageUnit,PurchaseUnit,UsageUnitsPerPurchase,AllergenInfo,IsActive) VALUES (?,?,?,?,?,?,1)',
        [created, name, unit, buy, String(input.factor), allergy],
      )
      await db.execute(
        'INSERT INTO INVENTORY(IngredientID,QuantityOnHandUsageUnits,LastUpdatedAt) VALUES (?,?,UTC_TIMESTAMP())',
        [created, amount],
      )
      if (amount)
        await db.execute(
          "INSERT INTO INVENTORY_MOVEMENT(MovementID,IngredientID,EmployeeID,QuantityChangeUsageUnits,MovementType,OccurredAt,AdjustmentReason) VALUES (?,?,?,?,'Restock',UTC_TIMESTAMP(),'Opening stock')",
          [
            await allocateCheckoutId(db, 'INVENTORY_MOVEMENT'),
            created,
            employee,
            amount,
          ],
        )
      for (const [variant, qty] of Object.entries(input.links ?? {})) {
        if (qty === '') continue
        need(
          /^[1-9]\d*$/.test(variant) &&
            typeof qty === 'string' &&
            /^[1-9]\d{0,8}$/.test(qty),
          'Use positive whole recipe quantities.',
        )
        need(
          (
            await rows(
              db,
              "SELECT VariantID FROM MENU_ITEM_VARIANT JOIN MENU_ITEM USING(MenuItemID) WHERE VariantID=? AND Status='Active' AND MENU_ITEM_VARIANT.DisplayOrder<>4294967295",
              [variant],
            )
          ).length,
          'Recipe unavailable.',
        )
        await db.execute(
          'INSERT INTO RECIPE_INGREDIENT(RecipeIngredientID,VariantID,IngredientID,QuantityRequired) SELECT COALESCE(MAX(RecipeIngredientID),0)+1,?,?,? FROM RECIPE_INGREDIENT',
          [variant, created, qty],
        )
      }
    } else {
      need(
        typeof id === 'number' &&
          Number.isSafeInteger(id) &&
          (action === 'archive' || action === 'restore'),
        'Invalid setup action.',
      )
      const archive = action === 'archive'
      if (input.kind === 'item') {
        const [item] = await rows(
          db,
          'SELECT Status state FROM MENU_ITEM WHERE MenuItemID=?',
          [id],
        )
        need(
          item && archive !== (item.state === 'Archived'),
          'Item state changed.',
        )
        await db.execute('UPDATE MENU_ITEM SET Status=? WHERE MenuItemID=?', [
          archive ? 'Archived' : 'Draft',
          id,
        ])
      } else {
        need(input.kind === 'ingredient', 'Select a record.')
        need(
          (
            await rows(
              db,
              'SELECT IngredientID FROM INGREDIENT WHERE IngredientID=? AND IsActive=?',
              [id, +archive],
            )
          ).length,
          'Ingredient state changed.',
        )
        if (archive)
          need(
            !(
              await rows(
                db,
                "SELECT MenuItemID FROM MENU_ITEM WHERE Status<>'Archived' AND MenuItemID IN (SELECT MenuItemID FROM MENU_ITEM_VARIANT JOIN RECIPE_INGREDIENT USING(VariantID) WHERE IngredientID=? UNION SELECT MenuItemID FROM MENU_ITEM_ALLOWED_MODIFICATION WHERE IngredientID=?)",
                [id, id],
              )
            ).length,
            'Remove recipe and customization links first.',
          )
        await db.execute(
          'UPDATE INGREDIENT SET IsActive=? WHERE IngredientID=?',
          [+!archive, id],
        )
      }
    }
    await bump(db, true)
    const result = { created, ...(await revisions(db)) }
    await db.commit()
    return result
  } catch (e) {
    await db.rollback()
    throw e
  }
}
