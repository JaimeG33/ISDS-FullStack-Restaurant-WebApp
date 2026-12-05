import {
  archivedOrder,
  checkRecipe,
} from '../../frontend/src/data/recipe-check.js'
import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { commitUploadAssets } from './menu-media.js'
import { parseCatalog } from '../../frontend/src/data/catalog.js'
import { catalogQueries,readCatalogRows } from './full-catalog.js'
import { ManagerConflict, ManagerInputError } from './manager-inventory.js'

async function ingredientsWithStock(connection: PoolConnection) {
  const [rows] = await connection.query<
    RowDataPacket[]
  >(`SELECT g.IngredientID ingredientId,g.Name name,g.UsageUnit usageUnit,g.IsActive isActive,
    CAST(COALESCE(i.QuantityOnHandUsageUnits,0) AS CHAR) balance FROM INGREDIENT g
    LEFT JOIN INVENTORY i ON i.IngredientID=g.IngredientID ORDER BY g.IngredientID`)
  return rows as (RowDataPacket & Parameters<typeof checkRecipe>[2][number])[]
}

type DB = PoolConnection
export async function rows(
  db: DB,
  sql: string,
  args: (number | string)[] = [],
) {
  return (await db.query<RowDataPacket[]>(sql, args))[0]
}
export async function revisions(db: DB, lock = false) {
  const r = await rows(
    db,
    "SELECT CatalogKey,CAST(Version AS CHAR) version FROM CATALOG_VERSION WHERE CatalogKey IN ('public_catalog','menu_presentation') ORDER BY CatalogKey" +
      (lock ? ' FOR UPDATE' : ''),
  )
  if (
    !r.some((x) => x.CatalogKey === 'public_catalog') ||
    !r.some((x) => x.CatalogKey === 'menu_presentation')
  )
    throw new Error('Missing menu revisions')
  return {
    version: r.find((x) => x.CatalogKey === 'public_catalog')!.version,
    presentationVersion: r.find((x) => x.CatalogKey === 'menu_presentation')
      ?.version,
  }
}
async function snapshot(db: DB, item?: number) {
  const data: Record<string, RowDataPacket[]> = {}
  for (const [key, base] of Object.entries(catalogQueries)) {
    if (['categories', 'memberships', 'uiImages'].includes(key)) continue
    let sql = base.replace(" WHERE Status = 'Active'", '')
    if (item) {
      const condition =
        key === 'recipes'
          ? 'VariantID IN (SELECT VariantID FROM MENU_ITEM_VARIANT WHERE MenuItemID=?)'
          : key === 'images'
            ? 'ImageID IN (SELECT ImageID FROM MENU_ITEM_IMAGE WHERE MenuItemID=?)'
            : key === 'ingredients'
              ? 'IngredientID IN (SELECT IngredientID FROM RECIPE_INGREDIENT JOIN MENU_ITEM_VARIANT USING(VariantID) WHERE MenuItemID=? UNION SELECT IngredientID FROM MENU_ITEM_ALLOWED_MODIFICATION WHERE MenuItemID=?)'
              : 'MenuItemID=?'
      sql = sql.replace(
        ' ORDER BY',
        (sql.includes(' WHERE ') ? ' AND ' : ' WHERE ') +
          condition +
          ' ORDER BY',
      )
    }
    data[key] = await readCatalogRows(sql,statement=>rows(db,statement,Array((sql.match(/[?]/g)||[]).length).fill(item)))
  }
  const categories = await rows(
    db,
    'SELECT CategoryID id,CategoryName name,IsActive active FROM MENU_CATEGORY ORDER BY DisplayOrder,CategoryID',
  )
  const memberships = await rows(
    db,
    'SELECT MenuItemID menuItemId,CategoryID categoryId,IsPrimary primaryFlag FROM MENU_ITEM_CATEGORY' +
      (item ? ' WHERE MenuItemID=?' : '') +
      ' ORDER BY DisplayOrder,MenuItemID',
    item ? [item] : [],
  )
  return { ...(await revisions(db)), categories, memberships, data }
}
export async function readMenu(db: DB, key: string) {
  if (key === 'ingredients')
    return { ingredients: await ingredientsWithStock(db) }
  if (key === 'images')
    return {
      images: await rows(db, catalogQueries.images + ' LIMIT 1000').then((r) =>
        r.filter((i) => i.isActive),
      ),
    }
  const item = Number(key.split('/')[1]) || undefined
  await db.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY')
  try {
    const { data, ...meta } = await snapshot(db, item)
    const stock = await rows(
      db,
      'SELECT DISTINCT VariantID id FROM RECIPE_INGREDIENT LEFT JOIN INVENTORY USING(IngredientID) WHERE COALESCE(QuantityOnHandUsageUnits,0)<QuantityRequired' +
        (item
          ? ' AND VariantID IN (SELECT VariantID FROM MENU_ITEM_VARIANT WHERE MenuItemID=?)'
          : ''),
      item ? [item] : [],
    )
    const cards = parseCatalog(
      {
        ...data,
        uiImages: [],
        formatVersion: 1,
        catalogKey: 'public_catalog',
        catalogVersion: meta.version,
      },
      stock.map((x) => x.id),
      process.env.MEDIA_ORIGIN,
    ).items.map((v, i) => ({
      id: Number(v.id),
      name: v.name,
      description: v.description,
      photo: v.photo,
      price: v.price,
      more: !!v.sizes,
      prepSeconds: v.prepSeconds,
      hidden: data.products[i].status !== 'Active',
      issue: v.configurationError
        ? 'Invalid recipe'
        : v.soldOut
          ? v.availabilityLabel
          : '',
    }))
    await db.commit()
    if (item) return { ...meta, cards, ...data }
    const visible = new Set(
      data.products
        .filter((p) => !['Draft', 'Archived'].includes(p.status))
        .map((p) => p.menuItemId),
    )
    return {
      ...meta,
      cards: cards.filter((c) => visible.has(c.id)),
      memberships: meta.memberships.filter((m) => visible.has(m.menuItemId)),
    }
  } catch (e) {
    await db.rollback()
    throw e
  }
}
export function permutation(
  ids: unknown,
  current: number[],
): asserts ids is number[] {
  requireValue(
    Array.isArray(ids) &&
      ids.length === current.length &&
      new Set(ids).size === ids.length &&
      ids.every((x) => current.includes(x)),
    'Refresh and submit every position once.',
  )
}
export async function bump(db: DB, checkout = false) {
  await db.query(
    'UPDATE CATALOG_VERSION SET Version=Version+1,UpdatedAt=UTC_TIMESTAMP(6) WHERE CatalogKey ' +
      (checkout
        ? "IN ('public_catalog','menu_presentation')"
        : "='menu_presentation'"),
  )
}
export async function arrange(
  db: DB,
  key: string,
  input: Record<string, unknown>,
) {
  await db.beginTransaction()
  try {
    const rev = await revisions(db, true)
    if (
      rev.version !== input.version ||
      rev.presentationVersion !== input.presentationVersion
    )
      throw new ManagerConflict(
        'Menu changed. Review your draft before reloading.',
      )
    if (key === 'order') {
      requireValue(
        !!input.orders && typeof input.orders === 'object',
        'Missing arrangements.',
      )
      for (const [scope, ids] of Object.entries(input.orders)) {
        const cats = scope === 'categories',
          all = scope === '0'
        requireValue(cats || all || id(Number(scope)), 'Invalid category.')
        const table = cats
            ? 'MENU_CATEGORY'
            : all
              ? 'MENU_ITEM'
              : 'MENU_ITEM_CATEGORY',
          col = cats ? 'CategoryID' : 'MenuItemID',
          where = cats || all ? '' : ' AND CategoryID=' + Number(scope)
        permutation(
          ids,
          (
            await rows(
              db,
              'SELECT ' +
                col +
                ' id FROM ' +
                table +
                ' WHERE TRUE' +
                where +
                (cats
                  ? ''
                  : " AND MenuItemID IN (SELECT MenuItemID FROM MENU_ITEM WHERE Status NOT IN ('Draft','Archived'))"),
            )
          ).map((x) => x.id),
        )
        for (const [i, value] of ids.entries())
          await db.execute(
            'UPDATE ' +
              table +
              ' SET DisplayOrder=? WHERE ' +
              col +
              '=?' +
              where,
            [i + 1, value],
          )
      }
    } else {
      const { action, categoryId, name } = input
      if (action === 'create' || action === 'rename')
        requireValue(
          label(name, 80) && String(name).trim().toLowerCase() !== 'all',
          'Choose a unique category name.',
        )
      if (action === 'create')
        await db.execute(
          'INSERT INTO MENU_CATEGORY(CategoryName,DisplayOrder) SELECT ?,COALESCE(MAX(DisplayOrder),0)+1 FROM MENU_CATEGORY',
          [String(name).trim()],
        )
      else {
        requireValue(id(categoryId), 'Select a category.')
        if (action === 'rename') {
          await db.execute(
            'UPDATE MENU_CATEGORY SET CategoryName=? WHERE CategoryID=?',
            [String(name).trim(), Number(categoryId)],
          )
          await db.execute(
            'UPDATE MENU_ITEM JOIN MENU_ITEM_CATEGORY USING(MenuItemID) SET Category=? WHERE CategoryID=? AND IsPrimary=1',
            [String(name).trim(), Number(categoryId)],
          )
        } else {
          requireValue(
            action === 'archive' || action === 'restore',
            'Invalid action.',
          )
          if (action === 'archive')
            requireValue(
              !(
                await rows(
                  db,
                  "SELECT 1 FROM MENU_ITEM JOIN MENU_ITEM_CATEGORY USING(MenuItemID) WHERE Status='Active' AND IsPrimary=1 AND CategoryID=?",
                  [Number(categoryId)],
                )
              ).length,
              'Reassign active products with this primary category first.',
            )
          await db.execute(
            'UPDATE MENU_CATEGORY SET IsActive=? WHERE CategoryID=?',
            [action === 'restore' ? 1 : 0, Number(categoryId)],
          )
        }
      }
    }
    await bump(db)
    const result = await revisions(db)
    await db.commit()
    return result
  } catch (e) {
    await db.rollback()
    if ((e as { code?: string }).code === 'ER_DUP_ENTRY')
      throw new ManagerInputError('That category already exists.')
    throw e
  }
}
function requireValue(valid: boolean, message: string): asserts valid {
  if (!valid) throw new ManagerInputError(message)
}
const id = (v: unknown) =>
  typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 4294967295
const flag = (v: unknown) => v === true || v === 1
const integer = (v: unknown) =>
  Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 86400
const money = (v: unknown) => /^\d{1,7}(\.\d{1,2})?$/.test(String(v))
const qty = (v: unknown) => /^(0|[1-9]\d{0,6})(\.0{1,3})?$/.test(String(v))
const label = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max

export async function saveProduct(
  connection: PoolConnection,
  body: Record<string, unknown>,
) {
  const { version, product, variants, rules, imageId } = body
  requireValue(
    typeof version === 'string' && /^\d+$/.test(version),
    'Catalog revision is required.',
  )
  requireValue(
    product !== null && typeof product === 'object',
    'Product details are required.',
  )
  const p = product as Record<string, unknown>
  requireValue(
    (p.menuItemId == null || id(p.menuItemId)) &&
      label(p.name, 150) &&
      label(p.category, 80) &&
      typeof p.description === 'string' &&
      p.description.length <= 10000 &&
      ['Active', 'Inactive', 'Draft'].includes(String(p.status)),
    'Enter valid product details.',
  )
  requireValue(imageId === null || id(imageId), 'Select an existing image.')
  requireValue(
    Array.isArray(variants) &&
      variants.length <= 30 &&
      Array.isArray(rules) &&
      rules.length <= 100,
    'Invalid variants or rules.',
  )
  const variantIds = new Set<number>()
  for (const v of variants) {
    requireValue(
      v &&
        (v.variantId == null ||
          (id(v.variantId) && !variantIds.has(v.variantId))) &&
        label(v.name, 50) &&
        money(v.price) &&
        integer(v.basePrepSeconds) &&
        Array.isArray(v.recipe) &&
        v.recipe.length <= 100,
      'Check variant names, prices, times and recipes.',
    )
    if (v.variantId != null) variantIds.add(v.variantId)
    const ingredients = new Set<number>()
    for (const row of v.recipe) {
      requireValue(
        row &&
          id(row.ingredientId) &&
          !ingredients.has(row.ingredientId) &&
          qty(row.quantityRequired) &&
          Number(row.quantityRequired) > 0,
        'Each recipe ingredient needs a positive quantity and may appear once.',
      )
      ingredients.add(row.ingredientId)
    }
    requireValue(
      p.status !== 'Active' || !flag(v.isAvailable) || ingredients.size > 0,
      'Available variants need a recipe.',
    )
  }
  const available = variants.filter((v) => !v.archived)
  requireValue(
    p.status !== 'Active' ||
      available.filter((v) => flag(v.isDefault)).length === 1,
    'An active product needs exactly one non-archived default variant.',
  )
  const ruleIngredients = new Set<number>()
  for (const rule of rules) {
    requireValue(
      rule &&
        id(rule.ingredientId) &&
        !ruleIngredients.has(rule.ingredientId) &&
        qty(rule.minFinalQty) &&
        qty(rule.maxFinalQty) &&
        Number(rule.minFinalQty) <= Number(rule.maxFinalQty) &&
        money(rule.addPricePerUnit) &&
        money(rule.removePricePerUnit) &&
        integer(rule.addedPrepSecPerUnit) &&
        integer(rule.removedPrepSecPerUnit),
      'Check modification ingredients, limits, prices and times.',
    )
    ruleIngredients.add(rule.ingredientId)
  }

  await connection.beginTransaction()
  try {
    const current = await revisions(connection, true)
    if (
      current.version !== version ||
      current.presentationVersion !== body.presentationVersion
    )
      throw new ManagerConflict(
        'Menu changed. Review your draft before reloading.',
      )
    const ingredients = await ingredientsWithStock(connection)
    for (const v of variants) {
      if (p.status === 'Draft' || v.archived || !flag(v.isAvailable)) continue
      const { errors } = checkRecipe(v.recipe, rules, ingredients)
      requireValue(!errors.length, v.name + ' - ' + errors.join(' '))
    }
    const db = connection,
      item = Number(p.menuItemId)
    requireValue(
      id(item) &&
        variants.every(
          (v) => (v.variantId == null || id(v.variantId)) && !v.archived,
        ),
      'Select an existing product and valid configurations.',
    )
    const { data, categories, memberships } = await snapshot(db, item)
    requireValue(
      variants.every(
        (v) =>
          [true, false, 0, 1].includes(v.isAvailable) &&
          [true, false, 0, 1].includes(v.isDefault),
      ),
      'Check option availability and default settings.',
    )
    const old = data.products[0]
    requireValue(
      !!old && old.status !== 'Archived',
      'Restore archived items first.',
    )
    requireValue(
      old.status === 'Draft' || p.status !== 'Draft',
      'Use archive to retire existing items.',
    )
    if (old.status === 'Draft' && p.status === 'Active') {
      requireValue(
        variants.some((v) => flag(v.isDefault) && flag(v.isAvailable)),
        'Enable sales on the default option.',
      )
      for (const v of variants) {
        requireValue(
          Number(v.price) > 0 && v.recipe.length > 0,
          'Every option needs a price and recipe.',
        )
        const { errors } = checkRecipe(v.recipe, rules, ingredients)
        requireValue(!errors.length, errors.join(' '))
      }
    }
    permutation(
      variants.filter((v) => v.variantId != null).map((v) => v.variantId),
      data.variants
        .filter((v) => v.displayOrder !== archivedOrder)
        .map((v) => v.variantId),
    )
    async function definitions(kind: 'sizes' | 'variations') {
      const table = kind === 'sizes' ? 'MENU_ITEM_SIZE' : 'MENU_ITEM_VARIATION',
        pk = kind === 'sizes' ? 'SizeID' : 'VariationID',
        column = kind === 'sizes' ? 'SizeName' : 'VariationName',
        field = kind === 'sizes' ? 'sizeId' : 'variationId'
      const supplied = body[kind]
      requireValue(
        Array.isArray(supplied) && supplied.length <= 30,
        'Check size and variation definitions.',
      )
      const seen = new Set<number>(),
        names = new Set<string>(),
        mapping = new Map<number, number>()
      for (const [i, d] of supplied.entries()) {
        requireValue(
          d &&
            Number.isInteger(d[field]) &&
            d[field] !== 0 &&
            !seen.has(d[field]) &&
            label(d.name, 50) &&
            !names.has(d.name.trim().toLowerCase()),
          'Use distinct size and variation names.',
        )
        seen.add(d[field])
        names.add(d.name.trim().toLowerCase())
        if (d[field] > 0) {
          requireValue(
            data[kind].some((r) => r[field] === d[field]),
            'An option belongs to a different product.',
          )
          await db.execute(
            'UPDATE ' +
              table +
              ' SET ' +
              column +
              '=?,DisplayOrder=? WHERE ' +
              pk +
              '=? AND MenuItemID=?',
            [d.name.trim(), i + 1, d[field], item],
          )
          mapping.set(d[field], d[field])
        } else {
          const [r] = await db.execute<
            import('mysql2/promise').ResultSetHeader
          >(
            'INSERT INTO ' +
              table +
              '(MenuItemID,' +
              column +
              ',DisplayOrder) VALUES (?,?,?)',
            [item, d.name.trim(), i + 1],
          )
          mapping.set(d[field], r.insertId)
        }
      }
      requireValue(
        data[kind].every((r) => seen.has(r[field])),
        'Existing size/type definitions must be retained.',
      )
      return {
        mapping,
        names: new Map(
          supplied.map((d) => [mapping.get(d[field]), d.name.trim()]),
        ),
      }
    }
    const sizes = await definitions('sizes'),
      types = await definitions('variations')
    const combinations = new Set<string>()
    for (const v of variants) {
      const oldSize = v.sizeId,
        oldType = v.variationId
      requireValue(
        (oldSize == null || sizes.mapping.has(oldSize)) &&
          (oldType == null || types.mapping.has(oldType)),
        'Choose a size and variation belonging to this product.',
      )
      v.sizeId = oldSize == null ? null : sizes.mapping.get(oldSize)
      v.variationId = oldType == null ? null : types.mapping.get(oldType)
      requireValue(
        (v.calories == null ||
          (Number.isInteger(v.calories) &&
            v.calories >= 0 &&
            v.calories <= 4294967295)) &&
          (v.optionDescription == null ||
            (typeof v.optionDescription === 'string' &&
              v.optionDescription.length <= 10000)),
        'Enter whole calories and an optional description.',
      )
      v.name =
        [sizes.names.get(v.sizeId), types.names.get(v.variationId)]
          .filter(Boolean)
          .join(' / ') || 'Standard'
      requireValue(
        v.name.length <= 50,
        'Combined size and variation label must fit 50 characters.',
      )
      const key = (v.sizeId ?? 0) + '/' + (v.variationId ?? 0)
      requireValue(
        !combinations.has(key),
        'This size and variation combination already exists.',
      )
      combinations.add(key)
      if (v.variantId == null && old.status !== 'Draft')
        requireValue(
          !flag(v.isAvailable) && !flag(v.isDefault),
          'New configurations must first be saved with sales disabled.',
        )
    }
    const archived = data.variants.filter(
      (v) => v.displayOrder === archivedOrder,
    )
    for (const v of archived)
      requireValue(
        !combinations.has((v.sizeId ?? 0) + '/' + (v.variationId ?? 0)),
        'An archived configuration already uses that combination.',
      )
    const assigned = body.categoryIds,
      primary = body.primary
    requireValue(
      Array.isArray(assigned) &&
        new Set(assigned).size === assigned.length &&
        assigned.every((i) => categories.some((c) => c.id === i)) &&
        assigned.includes(primary),
      'Select a primary category.',
    )
    const category = categories.find((c) => c.id === primary)!
    requireValue(
      p.status !== 'Active' || category.active,
      'Choose an active primary category.',
    )
    let sensitive =
      old.name !== p.name ||
      old.status !== p.status ||
      ['sizes', 'variations'].some((kind) => {
        const field = kind === 'sizes' ? 'sizeId' : 'variationId'
        const supplied = body[kind] as Record<string, unknown>[]
        return (
          supplied.length !== data[kind].length ||
          supplied.some(
            (d) =>
              !data[kind].some(
                (old) => old[field] === d[field] && old.name === d.name,
              ),
          )
        )
      })
    async function nextVariantId() {
      const r = await rows(
        db,
        'SELECT COALESCE(MAX(VariantID),0)+1 nextId FROM MENU_ITEM_VARIANT',
      )
      return Number(r[0].nextId)
    }
    await db.execute(
      'UPDATE MENU_ITEM SET Name=?,Description=?,Status=?,Category=? WHERE MenuItemID=?',
      [p.name, p.description, p.status, category.name, item],
    )
    for (const m of memberships)
      if (!assigned.includes(m.categoryId))
        await db.execute(
          'DELETE FROM MENU_ITEM_CATEGORY WHERE MenuItemID=? AND CategoryID=?',
          [item, m.categoryId],
        )
    for (const c of assigned) {
      if (!memberships.some((m) => m.categoryId === c))
        await db.execute(
          'INSERT INTO MENU_ITEM_CATEGORY(MenuItemID,CategoryID,DisplayOrder,IsPrimary) SELECT ?,?,COALESCE(MAX(DisplayOrder),0)+1,0 FROM MENU_ITEM_CATEGORY WHERE CategoryID=?',
          [item, c, c],
        )
      await db.execute(
        'UPDATE MENU_ITEM_CATEGORY SET IsPrimary=? WHERE MenuItemID=? AND CategoryID=?',
        [+(c === primary), item, c],
      )
    }
    async function sync(
      recipe: boolean,
      parent: number,
      previous: RowDataPacket[],
      next: Record<string, unknown>[],
    ) {
      const table = recipe
          ? 'RECIPE_INGREDIENT'
          : 'MENU_ITEM_ALLOWED_MODIFICATION',
        pk = recipe ? 'RecipeIngredientID' : 'RuleID',
        fk = recipe ? 'VariantID' : 'MenuItemID'
      const fields = recipe
        ? ['quantityRequired']
        : [
            'canAdd',
            'canRemove',
            'minFinalQty',
            'maxFinalQty',
            'addPricePerUnit',
            'removePricePerUnit',
            'addedPrepSecPerUnit',
            'removedPrepSecPerUnit',
            'isAvailable',
          ]
      for (const r of previous)
        if (!next.some((n) => n.ingredientId === r.ingredientId)) {
          const removal =
            (recipe ? 'recipe' : 'rule') + '/' + parent + '/' + r.ingredientId
          requireValue(
            Array.isArray(body.removals) && body.removals.includes(removal),
            'Confirm ingredient removals explicitly.',
          )
          sensitive = true
          await db.execute(
            'DELETE FROM ' + table + ' WHERE ' + fk + '=? AND IngredientID=?',
            [parent, r.ingredientId],
          )
        }
      for (const n of next) {
        const r = previous.find((x) => x.ingredientId === n.ingredientId)
        if (r && fields.every((f) => Number(r[f]) === Number(n[f]))) continue
        requireValue(
          ingredients.some(
            (i) => i.ingredientId === n.ingredientId && i.isActive,
          ),
          'Choose active ingredients.',
        )
        for (const f of fields.filter((f) =>
          ['canAdd', 'canRemove', 'isAvailable'].includes(f),
        ))
          requireValue(
            [0, 1, true, false].includes(n[f] as number),
            'Invalid option.',
          )
        sensitive = true
        const values = fields.map((f) => Number(n[f]))
        if (r)
          await db.execute(
            'UPDATE ' +
              table +
              ' SET ' +
              fields.map((f) => f + '=?').join(',') +
              ' WHERE ' +
              fk +
              '=? AND IngredientID=?',
            [...values, parent, Number(n.ingredientId)],
          )
        else
          await db.execute(
            'INSERT INTO ' +
              table +
              ' (' +
              [pk, fk, 'IngredientID', ...fields].join(',') +
              ') SELECT COALESCE(MAX(' +
              pk +
              '),0)+1,?,?,' +
              fields.map(() => '?').join(',') +
              ' FROM ' +
              table,
            [parent, Number(n.ingredientId), ...values],
          )
      }
    }
    for (const [i, v] of variants.entries()) {
      let r = data.variants.find((x) => x.variantId === v.variantId)
      if (!r) {
        sensitive = true
        v.variantId = await nextVariantId()
        await db.execute(
          'INSERT INTO MENU_ITEM_VARIANT(VariantID,MenuItemID,VariantName,Price,BasePrepSeconds,IsDefault,IsAvailable,DisplayOrder,SizeID,VariationID,Calories,Description) VALUES (?,?,?,?,?,0,0,?,?,?,?,?)',
          [
            v.variantId,
            item,
            v.name,
            v.price,
            v.basePrepSeconds,
            i + 1,
            v.sizeId,
            v.variationId,
            v.calories ?? null,
            v.optionDescription ?? null,
          ],
        )
        r = {
          name: v.name,
          price: v.price,
          basePrepSeconds: v.basePrepSeconds,
          isDefault: 0,
          isAvailable: 0,
          sizeId: v.sizeId,
          variationId: v.variationId,
        } as RowDataPacket
      }
      if (
        r.name !== v.name ||
        r.sizeId !== v.sizeId ||
        r.variationId !== v.variationId ||
        Number(r.price) !== Number(v.price) ||
        r.basePrepSeconds !== v.basePrepSeconds ||
        flag(r.isDefault) !== flag(v.isDefault) ||
        flag(r.isAvailable) !== flag(v.isAvailable)
      )
        sensitive = true
      await db.execute(
        'UPDATE MENU_ITEM_VARIANT SET VariantName=?,Price=?,BasePrepSeconds=?,IsDefault=?,IsAvailable=?,DisplayOrder=?,SizeID=?,VariationID=?,Calories=?,Description=? WHERE VariantID=? AND MenuItemID=?',
        [
          v.name,
          v.price,
          v.basePrepSeconds,
          +flag(v.isDefault),
          +flag(v.isAvailable),
          i + 1,
          v.sizeId,
          v.variationId,
          v.calories ?? null,
          v.optionDescription ?? null,
          v.variantId,
          item,
        ],
      )
      await sync(
        true,
        v.variantId,
        data.recipes.filter((x) => x.variantId === v.variantId),
        v.recipe,
      )
    }
    await sync(false, item, data.modifications, rules)
    const pool = body.imageIds
    requireValue(
      Array.isArray(pool) &&
        pool.length <= 30 &&
        new Set(pool).size === pool.length &&
        pool.every(id),
      'Choose up to 30 distinct images.',
    )
    requireValue(
      pool.length ? pool.includes(imageId) : imageId === null,
      'Select a primary image from this product pool.',
    )
    const employeeId = Number(body.actorEmployeeId)
    await commitUploadAssets(db, employeeId, item, pool)
    for (const img of pool)
      requireValue(
        (
          await rows(
            db,
            'SELECT ImageID FROM IMAGE_ASSET WHERE ImageID=? AND IsActive=1',
            [img],
          )
        ).length > 0,
        'An image is not available.',
      )
    for (const v of variants) {
      const prior =
        data.variants.find((row) => row.variantId === v.variantId)
          ?.configurationImageId ?? null
      const image =
        v.configurationImageId === undefined ? prior : v.configurationImageId
      requireValue(
        image === null || (id(image) && pool.includes(image)),
        'Choose an assigned configuration photo or clear the override before removing its photo.',
      )
      if (image !== prior)
        await db.execute(
          'UPDATE MENU_ITEM_VARIANT SET ConfigurationImageID=? WHERE MenuItemID=? AND VariantID=?',
          [image, item, v.variantId],
        )
    }
    for (const oldImage of data.productImages)
      if (!pool.includes(oldImage.imageId))
        await db.execute(
          'DELETE FROM MENU_ITEM_IMAGE WHERE MenuItemID=? AND ImageID=?',
          [item, oldImage.imageId],
        )
    await db.execute(
      'UPDATE MENU_ITEM_IMAGE SET IsPrimary=0 WHERE MenuItemID=?',
      [item],
    )
    for (const [i, img] of pool.entries())
      await db.execute(
        'INSERT INTO MENU_ITEM_IMAGE(MenuItemID,ImageID,IsPrimary,DisplayOrder) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE IsPrimary=VALUES(IsPrimary),DisplayOrder=VALUES(DisplayOrder)',
        [item, img, +(img === imageId), i + 1],
      )
    if (old.status === 'Draft' && p.status === 'Active' && body.positions) {
      for (const [scope, position] of Object.entries(body.positions)) {
        const category = Number(scope)
        requireValue(
          (scope === '0' || assigned.includes(category)) &&
            typeof position === 'number' &&
            Number.isSafeInteger(position) &&
            position > 0,
          'Check menu positions.',
        )
        const table = category ? 'MENU_ITEM_CATEGORY' : 'MENU_ITEM',
          where = category ? ' AND CategoryID=' + category : ''
        const ids = (
          await rows(
            db,
            'SELECT MenuItemID id FROM ' +
              table +
              " WHERE MenuItemID IN (SELECT MenuItemID FROM MENU_ITEM WHERE Status IN ('Active','Inactive'))" +
              where +
              ' ORDER BY DisplayOrder,MenuItemID',
          )
        )
          .map((r) => r.id)
          .filter((id) => id !== item)
        ids.splice(position - 1, 0, item)
        for (const [index, id] of ids.entries())
          await db.execute(
            'UPDATE ' +
              table +
              ' SET DisplayOrder=? WHERE MenuItemID=?' +
              where,
            [index + 1, id],
          )
      }
    }
    await bump(db, sensitive)
    const result = await revisions(db)
    await db.commit()
    return { productId: item, ...result }
  } catch (e) {
    await connection.rollback()
    throw e
  }
}
