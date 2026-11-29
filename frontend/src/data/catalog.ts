import type { MenuItem } from './menu'
type Row = Record<string, unknown>
export interface Catalog { version: string; items: MenuItem[]; hero: string }
const number = (value: unknown) => {
  const n = Number(value)
  if (!Number.isFinite(n)) throw new Error('Invalid number')
  return n
}
const decimal = (value: unknown) => {
  if (typeof value !== 'string' || !/^-?\d+\.\d{1,3}$/.test(value)) throw new Error('Invalid decimal')
  return number(value)
}
const id = (value: unknown) => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) throw new Error('Invalid ID')
  return String(value)
}
const text = (value: unknown) => { if (typeof value !== 'string') throw new Error('Invalid text'); return value }
const flag = (value: unknown) => { if (value !== 0 && value !== 1) throw new Error('Invalid flag'); return value === 1 }
export function parseCatalog(input: unknown): Catalog {
  if (!input || typeof input !== 'object') throw new Error('Invalid catalog')
  const data = input as Record<string, unknown>
  if (data.formatVersion !== 1 || data.catalogKey !== 'public_catalog' || typeof data.catalogVersion !== 'string' || !/^\d+$/.test(data.catalogVersion)) throw new Error('Invalid version')
  const rows = (key: string): Row[] => {
    const value = data[key]
    if (!Array.isArray(value) || value.some(row => !row || typeof row !== 'object')) throw new Error('Invalid collection')
    return value
  }
  const ingredients = rows('ingredients'), recipes = rows('recipes'), rules = rows('modifications'), variants = rows('variants'), images = rows('images'), links = rows('productImages')
  const image = (imageId: unknown) => {
    const asset = images.find(row => row.imageId === imageId && row.isActive === 1)
    const path = asset?.assetPath
    return typeof path === 'string' && /^\/images\/[\w/.-]+$/.test(path) && !path.includes('..') ? path : '/images/placeholder.svg'
  }
  const items = rows('products').map(product => {
    const productId = id(product.menuItemId)
    const base: MenuItem = { id: productId, name: text(product.name), shortName: text(product.name), description: product.description === null ? '' : text(product.description), category: text(product.category), price: 0, prepSeconds: 0, tags: [], allergens: ['Information not provided'], photo: image(links.find(row => row.menuItemId === product.menuItemId && row.isPrimary === 1)?.imageId), catalogVersion: data.catalogVersion as string }
    try {
      const choices = variants.filter(row => row.menuItemId === product.menuItemId)
      if (!choices.length || choices.filter(row => row.isDefault === 1).length !== 1) throw new Error('Invalid default')
      const selectedRules = rules.filter(row => row.menuItemId === product.menuItemId && row.isAvailable === 1)
      if (new Set(selectedRules.map(row => row.ingredientId)).size !== selectedRules.length) throw new Error('Duplicate rule')
      const configured = choices.map(variant => {
        const variantId = id(variant.variantId), price = decimal(variant.price)
        if (price < 0) throw new Error('Invalid price')
        const recipe = recipes.filter(row => row.variantId === variant.variantId)
        if (!recipe.length || new Set(recipe.map(row => row.ingredientId)).size !== recipe.length) throw new Error('Invalid recipe')
        for (const row of recipe) {
          if (decimal(row.quantityRequired) < 0 || !ingredients.some(i => i.ingredientId === row.ingredientId && i.isActive === 1)) throw new Error('Invalid ingredient')
        }
        const item: MenuItem = { ...base, variantId, variantName: text(variant.name), price, prepSeconds: number(variant.basePrepSeconds), soldOut: !flag(variant.isAvailable), removables: [], extras: [] }
        for (const rule of selectedRules) {
          const ingredient = ingredients.find(row => row.ingredientId === rule.ingredientId && row.isActive === 1)
          if (!ingredient) throw new Error('Missing ingredient')
          const ingredientId = id(ingredient.ingredientId), name = text(ingredient.name)
          const baseline = recipe.find(row => row.ingredientId === rule.ingredientId)
          const quantity = baseline ? decimal(baseline.quantityRequired) : 0
          const min = decimal(rule.minFinalQty), max = decimal(rule.maxFinalQty)
          if (min < 0 || max < min || quantity < min || quantity > max) throw new Error('Invalid limits')
          if (flag(rule.canRemove) && quantity > 0 && min === 0) item.removables!.push({ id: ingredientId, name, quantity, amount: `${quantity} ${text(ingredient.usageUnit)}`, price: decimal(rule.removePricePerUnit), seconds: number(rule.removedPrepSecPerUnit) })
          if (decimal(rule.addPricePerUnit) < 0 || number(rule.addedPrepSecPerUnit) < 0 || number(rule.removedPrepSecPerUnit) < 0) throw new Error('Invalid adjustment')
          if (flag(rule.canAdd) && max - quantity >= 1) item.extras!.push({ id: ingredientId, name, short: name.toLowerCase(), price: decimal(rule.addPricePerUnit), seconds: number(rule.addedPrepSecPerUnit), max: Math.floor(max - quantity) })
        }
        return item
      })
      const defaultRow = choices.find(row => row.isDefault === 1)!
      const selected = configured.find(row => row.variantId === String(defaultRow.variantId) && !row.soldOut) ?? configured.find(row => !row.soldOut) ?? configured[0]
      const available = configured.filter(row => !row.soldOut)
      return { ...selected, price: Math.min(...(available.length ? available : configured).map(row => row.price)), soldOut: !available.length, defaultVariantId: selected.variantId, variants: configured, sizes: choices.length > 1 ? choices.map((row, i) => ({ id: String(row.variantId), name: text(row.name), price: configured[i].price, available: !configured[i].soldOut, prepSeconds: configured[i].prepSeconds })) : undefined }
    } catch {
      return { ...base, soldOut: true, configurationError: 'This item is temporarily unavailable.' }
    }
  })
  return { version: data.catalogVersion, items, hero: image(rows('uiImages').find(row => row.imageRole === 'home_hero')?.imageId) }
}
