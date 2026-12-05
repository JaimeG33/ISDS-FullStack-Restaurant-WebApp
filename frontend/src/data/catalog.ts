import { archivedOrder } from './recipe-check.js'
import type { MenuItem } from './menu.js'
type Row = Record<string, unknown>
export interface Catalog { presentationVersion?:string; categories:{id:number;name:string}[]; memberships:{menuItemId:number;categoryId:number}[]; version: string; items: MenuItem[]; hero: string }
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
export function parseCatalog(input: unknown, shortages:number[] = [], mediaOrigin?:string): Catalog {
  if (!input || typeof input !== 'object') throw new Error('Invalid catalog')
  const data = input as Record<string, unknown>
  if (data.formatVersion !== 1 || data.catalogKey !== 'public_catalog' || typeof data.catalogVersion !== 'string' || !/^\d+$/.test(data.catalogVersion)) throw new Error('Invalid version')
  const rows = (key: string): Row[] => {
    const value = data[key]
    if (!Array.isArray(value) || value.some(row => !row || typeof row !== 'object')) throw new Error('Invalid collection')
    return value
  }
  const ingredients = rows('ingredients'), recipes = rows('recipes'), rules = rows('modifications'), variants = rows('variants'), images = rows('images'), links = rows('productImages')
  const image = (imageId: unknown,thumbnail=false) => {
    const asset = images.find(row => row.imageId === imageId && row.isActive === 1)
    const path = asset?.assetPath
    const local=typeof path==='string'&&/^\/images\/[\w/.-]+$/.test(path)&&!path.includes('..')
    const origin=mediaOrigin
    let remote=false
    try{const url=new URL(String(path));remote=!!origin&&url.origin===new URL(origin).origin&&url.protocol==='https:'&&url.pathname.startsWith('/published/')}catch{/* use placeholder */}
    if(remote&&thumbnail&&typeof asset?.thumbnailKey==='string'&&/^published\/[a-zA-Z0-9/-]+\.webp$/.test(asset.thumbnailKey))return origin+'/'+asset.thumbnailKey
    return local||remote?String(path):'/images/placeholder.svg'
  }
  const items = rows('products').map(product => {
    const productId = id(product.menuItemId)
    const gallery=links.filter(l=>l.menuItemId===product.menuItemId).map(l=>({src:image(l.imageId),thumb:image(l.imageId,true),alt:String(images.find(a=>a.imageId===l.imageId)?.altText||product.name)}))
    const base: MenuItem = { id: productId, name: text(product.name), shortName: text(product.name), description: product.description === null ? '' : text(product.description), category: text(product.category), price: 0, prepSeconds: 0, tags: [], allergens: ['Information not provided'], fullPhoto:image(links.find(row => row.menuItemId === product.menuItemId && row.isPrimary === 1)?.imageId),
      photo: image(links.find(row => row.menuItemId === product.menuItemId && row.isPrimary === 1)?.imageId,true), catalogVersion: data.catalogVersion as string }
    try {
      const choices = variants.filter(row => row.menuItemId === product.menuItemId && row.displayOrder !== archivedOrder)
      if (!choices.length) throw new Error('Invalid default')
      const selectedRules = rules.filter(row => row.menuItemId === product.menuItemId && row.isAvailable === 1)
      if (new Set(selectedRules.map(row => row.ingredientId)).size !== selectedRules.length) throw new Error('Duplicate rule')
      const configured = choices.flatMap(variant => {
        try {
          const variantId = id(variant.variantId), price = decimal(variant.price)
          if (price < 0) throw new Error('Invalid price')
          const recipe = recipes.filter(row => row.variantId === variant.variantId)
          if (!recipe.length || new Set(recipe.map(row => row.ingredientId)).size !== recipe.length) throw new Error('Invalid recipe')
          for (const row of recipe) {
            if (decimal(row.quantityRequired) <= 0 || !ingredients.some(i => i.ingredientId === row.ingredientId && i.isActive === 1)) throw new Error('Invalid ingredient')
          }
          const override=links.find(l=>l.menuItemId===product.menuItemId&&l.imageId===variant.configurationImageId)
          const item: MenuItem = { ...base, ...(override?{fullPhoto:image(override.imageId),photo:image(override.imageId,true)}:{}),sizeId:variant.sizeId as number|null, variationId:variant.variationId as number|null,variantId, variantName: text(variant.name), price, prepSeconds: number(variant.basePrepSeconds), soldOut: !flag(variant.isAvailable) || shortages.includes(Number(variantId)), availabilityLabel: flag(variant.isAvailable) ? 'Out of stock' : 'Temporarily unavailable', removables: [], extras: [] }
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
          return [item]
        } catch {
          // A broken recipe must not take valid sibling sizes off the menu.
          return []
        }
      })
      if (!configured.length) throw new Error('No valid options')
      const preferred = choices.find(row=>row.isDefault===1)?.variantId
      const available = configured.filter(row=>!row.soldOut)
      const pool = available.length ? available : configured
      const selected = pool.find(row=>row.variantId===String(preferred)) ?? pool[0]
      return { ...selected,gallery,photo:base.photo,fullPhoto:base.fullPhoto, price: Math.min(...pool.map(row=>row.price)), soldOut: !available.length,
        availabilityLabel: pool.some(v=>v.availabilityLabel==='Out of stock') ? 'Out of stock' : 'Temporarily unavailable',
        defaultVariantId: selected.variantId, variants: configured,
        sizeChoices:((data.sizes??[]) as Row[]).filter(s=>s.menuItemId===product.menuItemId).map(s=>({id:s.sizeId as number,name:s.name as string})),
        variationChoices:((data.variations??[]) as Row[]).filter(s=>s.menuItemId===product.menuItemId).map(s=>({id:s.variationId as number,name:s.name as string})),
        sizes: configured.length>1 ? configured.map(v=>({id:v.variantId!, name:v.variantName!,price:v.price,available:!v.soldOut,prepSeconds:v.prepSeconds})) : undefined }
    } catch {
      return { ...base, soldOut: true, configurationError: 'This item is temporarily unavailable.' }
    }
  })
  return { presentationVersion:data.presentationVersion as string, categories:(data.categories??[]) as Catalog["categories"], memberships:(data.memberships??[]) as Catalog["memberships"],version: data.catalogVersion, items, hero: image(rows('uiImages').find(row => row.imageRole === 'home_hero')?.imageId) }
}
