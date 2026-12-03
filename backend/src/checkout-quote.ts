/** Server-authoritative quote for the school project's simulated checkout. */
type Row = Record<string, unknown>
export interface CheckoutLineInput {
  menuItemId: number
  variantId: number
  quantity: number
  ingredientDeltas: Array<{ ingredientId: number; quantityDelta: string }>
}
export interface CheckoutInput { lines: CheckoutLineInput[] }
export interface QuotedModification {
  ingredientId: number; name: string; quantityDelta: string; priceAdjustment: string
}
export interface QuotedLine {
  menuItemId: number; variantId: number; quantity: number; name: string; variantName: string
  basePrice: string; unitFinalPrice: string; totalItemPrice: string; basePrepSeconds: number
  inventoryUsage?: Array<{ ingredientId: number; mills: number }>
  modifications: QuotedModification[]
}
export interface CheckoutQuote { catalogVersion: string; lines: QuotedLine[]; subtotal: string; tax: string; total: string; basePrepSeconds: number; busynessMultiplier: '1.250'; estimatedPrepSeconds: number }
export class CheckoutValidationError extends Error {}

function rows(catalog: Record<string, unknown>, key: string): Row[] {
  const value = catalog[key]
  if (!Array.isArray(value)) throw new Error(`Invalid catalog: ${key}`)
  return value as Row[]
}
function positiveId(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 }
function mills(value: unknown, signed = false): bigint {
  if (typeof value !== 'string' || !/^-?\d{1,7}\.\d{1,3}$/.test(value)) throw new CheckoutValidationError('A price or quantity is invalid.')
  const negative = value.startsWith('-')
  if (negative && !signed) throw new CheckoutValidationError('A price or quantity is invalid.')
  const [whole, fraction] = value.replace('-', '').split('.')
  const result = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'))
  return negative ? -result : result
}
function cents(value: unknown): bigint {
  const amount = mills(value, true)
  if (amount % 10n !== 0n) throw new CheckoutValidationError('A price has unsupported precision.')
  return amount / 10n
}
function decimal(value: bigint) { const absolute = value < 0n ? -value : value; return `${value < 0n ? '-' : ''}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}` }
function text(value: unknown): string { if (typeof value !== 'string' || !value.trim()) throw new CheckoutValidationError('Menu data is incomplete.'); return value }
function bool(value: unknown) { return value === 1 || value === true }

export function validateCheckoutInput(value: unknown): CheckoutInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CheckoutValidationError('Add an item before checkout.')
  const input = value as Record<string, unknown>
  if (!Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > 30) throw new CheckoutValidationError('Choose between 1 and 30 order lines.')
  const lines = input.lines.map(raw => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new CheckoutValidationError('An order line is invalid.')
    const line = raw as Record<string, unknown>
    if (!positiveId(line.menuItemId) || !positiveId(line.variantId) || !Number.isSafeInteger(line.quantity) || (line.quantity as number) < 1 || (line.quantity as number) > 20) throw new CheckoutValidationError('An item or quantity is invalid.')
    if (!Array.isArray(line.ingredientDeltas) || line.ingredientDeltas.length > 20) throw new CheckoutValidationError('Ingredient changes are invalid.')
    const seen = new Set<number>()
    const ingredientDeltas = line.ingredientDeltas.map(rawDelta => {
      if (!rawDelta || typeof rawDelta !== 'object') throw new CheckoutValidationError('Ingredient changes are invalid.')
      const delta = rawDelta as Record<string, unknown>
      if (!positiveId(delta.ingredientId) || seen.has(delta.ingredientId) || typeof delta.quantityDelta !== 'string' || !/^-?\d{1,3}\.\d{1,3}$/.test(delta.quantityDelta) || mills(delta.quantityDelta, true) === 0n || mills(delta.quantityDelta, true) % 10n !== 0n) throw new CheckoutValidationError('Ingredient changes must fit the order record precision.')
      seen.add(delta.ingredientId)
      const units = mills(delta.quantityDelta, true) / 10n
      const absolute = units < 0n ? -units : units
      return { ingredientId: delta.ingredientId, quantityDelta: `${units < 0n ? '-' : ''}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}` }
    })
    return { menuItemId: line.menuItemId, variantId: line.variantId, quantity: line.quantity as number, ingredientDeltas }
  })
  return { lines }
}

export function quoteCheckout(catalog: Record<string, unknown>, input: CheckoutInput): CheckoutQuote {
  const products = rows(catalog, 'products'), variants = rows(catalog, 'variants'), ingredients = rows(catalog, 'ingredients')
  const recipes = rows(catalog, 'recipes'), rules = rows(catalog, 'modifications')
  const catalogVersion = catalog.catalogVersion
  if (typeof catalogVersion !== 'string' || !/^\d+$/.test(catalogVersion)) throw new Error('Invalid catalog version')
  let subtotal = 0n, basePrepSeconds = 0
  const lines = input.lines.map(line => {
    const product = products.find(row => row.menuItemId === line.menuItemId && row.status === 'Active')
    const variant = variants.find(row => row.variantId === line.variantId && row.menuItemId === line.menuItemId && bool(row.isAvailable))
    if (!product || !variant) throw new CheckoutValidationError('An item is no longer available. Review your cart.')
    const baseRecipe = recipes.filter(row=>row.variantId===line.variantId)
    if (!baseRecipe.length || baseRecipe.some(r=>!ingredients.some(i=>i.ingredientId===r.ingredientId && bool(i.isActive)) || mills(r.quantityRequired)<=0n))
      throw new CheckoutValidationError('This recipe is unavailable.')
    for (const rule of rules.filter(r=>r.menuItemId===line.menuItemId && bool(r.isAvailable))) {
      const row = baseRecipe.find(r=>r.ingredientId===rule.ingredientId)
      const qty = row ? mills(row.quantityRequired) : 0n
      if (qty<mills(rule.minFinalQty) || qty>mills(rule.maxFinalQty))
        throw new CheckoutValidationError('This variation is unavailable.')
    }
    const basePrice = cents(variant.price)
    if (basePrice < 0n) throw new CheckoutValidationError('An item price is invalid.')
    let unitPrice = basePrice
    let prep = Number(variant.basePrepSeconds)
    if (!Number.isSafeInteger(prep) || prep < 0) throw new CheckoutValidationError('Preparation time is invalid.')
    const modifications = line.ingredientDeltas.map(delta => {
      const ingredient = ingredients.find(row => row.ingredientId === delta.ingredientId && bool(row.isActive))
      const rule = rules.find(row => row.menuItemId === line.menuItemId && row.ingredientId === delta.ingredientId && bool(row.isAvailable))
      const baseline = recipes.find(row => row.variantId === line.variantId && row.ingredientId === delta.ingredientId)
      if (!ingredient || !rule) throw new CheckoutValidationError('An ingredient change is no longer available.')
      const amount = mills(delta.quantityDelta, true)
      const final = (baseline ? mills(baseline.quantityRequired) : 0n) + amount
      if (final < mills(rule.minFinalQty) || final > mills(rule.maxFinalQty) || (amount > 0n && !bool(rule.canAdd)) || (amount < 0n && !bool(rule.canRemove))) throw new CheckoutValidationError('An ingredient change is no longer allowed.')
      if (amount < 0n && !baseline) throw new CheckoutValidationError('An ingredient cannot be removed from this item.')
      const pricePerUnit = cents(amount > 0n ? rule.addPricePerUnit : rule.removePricePerUnit)
      const priceAdjustment = (pricePerUnit * amount + (amount >= 0n ? 500n : -500n)) / 1000n
      const secondsPerUnit = Number(amount > 0n ? rule.addedPrepSecPerUnit : rule.removedPrepSecPerUnit)
      if (!Number.isSafeInteger(secondsPerUnit) || secondsPerUnit < 0) throw new CheckoutValidationError('Preparation time is invalid.')
      prep += Number(amount) / 1000 * secondsPerUnit
      unitPrice += priceAdjustment
      return { ingredientId: delta.ingredientId, name: text(ingredient.name), quantityDelta: delta.quantityDelta, priceAdjustment: decimal(priceAdjustment) }
    })
    const usage = new Map<number, bigint>()
    for (const recipe of baseRecipe) {
      if (!positiveId(recipe.ingredientId)) throw new CheckoutValidationError('A recipe ingredient is invalid.')
      usage.set(recipe.ingredientId, (usage.get(recipe.ingredientId) ?? 0n) + mills(recipe.quantityRequired))
    }
    for (const mod of modifications) {
      usage.set(mod.ingredientId, (usage.get(mod.ingredientId) ?? 0n) + mills(mod.quantityDelta, true))
    }
    const inventoryUsage = [...usage].flatMap(([ingredientId, quantity]) => {
      if (quantity < 0n) throw new CheckoutValidationError('A recipe quantity is invalid.')
      return quantity === 0n ? [] : [{ ingredientId, mills: Number(quantity * BigInt(line.quantity)) }]
    })
    if (unitPrice < 0n || unitPrice > 99999999n) throw new CheckoutValidationError('An item price is invalid.')
    const totalItemPrice = unitPrice * BigInt(line.quantity)
    subtotal += totalItemPrice
    basePrepSeconds += Math.round(prep * line.quantity)
    return { menuItemId: line.menuItemId, variantId: line.variantId, quantity: line.quantity, name: text(product.name), variantName: text(variant.name), basePrice: decimal(basePrice), unitFinalPrice: decimal(unitPrice), totalItemPrice: decimal(totalItemPrice), basePrepSeconds: Math.round(prep), modifications, inventoryUsage }
  })
  if (subtotal > 999999999n) throw new CheckoutValidationError('The order total is too large.')
  const tax = (subtotal * 9n + 50n) / 100n
  return { catalogVersion, lines, subtotal: decimal(subtotal), tax: decimal(tax), total: decimal(subtotal + tax), basePrepSeconds, busynessMultiplier: '1.250', estimatedPrepSeconds: Math.round(basePrepSeconds * 1.25) }
}
