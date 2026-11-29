import type { MenuItem } from '../data/menu'
import { unitPrice, type CartLine } from './order'
export function cartIssue(line: CartLine, items: MenuItem[] | undefined): string | null {
  if (!items) return 'Wait for the menu before continuing.'
  const product = items.find(item => item.id === line.itemId)
  const variant = product?.variants?.find(item => item.variantId === line.size)
  if (!product || product.soldOut || !variant || variant.soldOut) return 'This selection is unavailable. Remove it or choose another item.'
  if (!Number.isSafeInteger(line.qty) || line.qty < 1 || line.qty > 20) return 'Choose between 1 and 20 items per line.'
  if (line.removed.some(id => !variant.removables?.some(row => row.id === id))) return 'An ingredient choice has changed. Edit this item.'
  for (const [id, quantity] of Object.entries(line.extras)) {
    const extra = variant.extras?.find(row => row.id === id)
    if (!Number.isSafeInteger(quantity) || quantity < 0 || (quantity > 0 && (!extra || quantity > extra.max || line.removed.includes(id)))) return 'An extra is no longer allowed. Edit this item.'
  }
  if (!line.snapshot) return 'This saved demo line cannot be checked against the menu. Remove or rebuild it.'
  if (line.catalogVersion !== product.catalogVersion) return 'The menu changed. Edit this item to review your choices.'
  if (unitPrice(line) !== unitPrice({ ...line, snapshot: variant })) return 'The price changed. Edit this item to review the new price.'
  return null
}
export function validSavedLine(value: unknown): value is CartLine {
  if (!value || typeof value !== 'object') return false
  const line = value as CartLine
  return typeof line.key === 'string' && /^\d+$/.test(line.itemId) && typeof line.size === 'string' && /^\d+$/.test(line.size) && Number.isSafeInteger(line.qty) && line.qty > 0 && line.qty <= 20 && Array.isArray(line.removed) && line.removed.every(x => typeof x === 'string') && !!line.extras && typeof line.extras === 'object' && !Array.isArray(line.extras) && Object.values(line.extras).every(x => Number.isSafeInteger(x) && x >= 0) && !!line.snapshot && typeof line.snapshot.name === 'string' && Number.isFinite(line.snapshot.price) && typeof line.snapshot.photo === 'string' && Array.isArray(line.snapshot.extras) && Array.isArray(line.snapshot.removables)
}
