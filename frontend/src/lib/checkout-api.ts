import { apiFetch } from './api-fetch'
import type { CartLine } from './order'

export interface ServerQuote { catalogVersion: string; subtotal: string; tax: string; total: string; estimatedPrepSeconds: number; simulated: true }
export interface GuestReceipt { orderId: number; firstName: string; lastName: string; status: string; held: boolean; stageDueAt: string | null; subtotal: string; tax: string; total: string; orderDate: string; estimatedReadyAt: string | null; items: Array<{ orderItemId: number; name: string; variant: string; quantity: number; unitFinalPrice: string; totalItemPrice: string; customizations: Array<{ name: string; quantityDelta: string; priceAdjustment: string }> }>; simulated: true }
const base = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/$/, '')
export const simulatedCheckoutEnabled = import.meta.env.VITE_ENABLE_SIMULATED_CHECKOUT === 'true'

export function checkoutCart(lines: CartLine[]) {
  return { lines: lines.map(line => ({
    menuItemId: Number(line.itemId), variantId: Number(line.size), quantity: line.qty,
    ingredientDeltas: Object.entries(line.ingredientDeltas ?? {}).map(([ingredientId, quantityDelta]) => ({ ingredientId: Number(ingredientId), quantityDelta })),
  })) }
}
export async function quoteCart(lines: CartLine[], signal?: AbortSignal): Promise<ServerQuote> {
  if (!base) throw new Error('Checkout API is not configured.')
  const response = await apiFetch(`${base}/api/checkout/quote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(checkoutCart(lines)), cache: 'no-store', credentials: 'omit', signal })
  if (!response.ok) throw new Error('Could not verify your cart. Please try again.')
  return response.json() as Promise<ServerQuote>
}
export function newGuestAccessToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export async function submitGuestCheckout(body: object) {
  if (!base) throw new Error('Checkout API is not configured.')
  const response = await apiFetch(`${base}/api/checkout`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', credentials: 'omit' })
  return { status: response.status, data: await response.json() as Record<string, unknown> }
}
export async function getGuestReceipt(orderId: number, token: string, signal?: AbortSignal): Promise<GuestReceipt> {
  if (!base) throw new Error('Checkout API is not configured.')
  const response = await apiFetch(`${base}/api/orders/${orderId}`, { signal, headers: { 'x-order-access': token }, cache: 'no-store', credentials: 'omit' })
  if (!response.ok) throw new Error('This receipt is unavailable. Check your private order link.')
  return response.json() as Promise<GuestReceipt>
}

export async function confirmGuestPickup(orderId: number, token: string) {
  if (!base) throw new Error('Checkout API is not configured.')
  const response = await apiFetch(`${base}/api/orders/${orderId}/pickup`, {
    method: 'POST', headers: { 'x-order-access': token }, cache: 'no-store', credentials: 'omit',
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null)
    throw new Error(result?.message ?? 'Could not confirm pickup. Please try again.')
  }
}
