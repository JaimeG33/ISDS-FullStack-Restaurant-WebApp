import type { PoolConnection } from 'mysql2/promise'
import { CheckoutValidationError, quoteCheckout, validateCheckoutInput } from './checkout-quote.js'
import { CheckoutConflictError, CheckoutDeclinedError, CheckoutNotFoundError, CheckoutProfileRequiredError, getGuestReceipt, recoverCheckout, submitSimulatedCheckout, validateCheckoutSubmission } from './checkout-service.js'

interface Request {
  method: string; path: string; origin?: string; requestId: string; body?: string;
  claims?: Record<string, unknown>; accessToken?: string
}
const origins = () => (process.env.ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean)

export function createCheckoutApi(
  readCatalog: () => Promise<Record<string, unknown>>,
  getConnection: () => Promise<PoolConnection>,
  logError: (details: Record<string, string>) => void = details => console.error(JSON.stringify(details)),
) {
  return async (request: Request) => {
    const headers: Record<string, string> = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin' }
    const allowed = origins()
    if (request.origin && allowed.includes(request.origin)) headers['access-control-allow-origin'] = request.origin
    const reply = (statusCode: number, body: unknown) => ({ statusCode, headers, body: JSON.stringify(body) })
    if (request.origin && !allowed.includes(request.origin)) return reply(403, { message: 'Origin is not allowed.' })
    const receiptMatch = /^\/api\/orders\/(\d+)$/.exec(request.path)
    const quoteRoute = request.path === '/api/checkout/quote' && request.method === 'POST'
    const guestSubmit = request.path === '/api/checkout' && request.method === 'POST'
    const accountSubmit = request.path === '/api/account/checkout' && request.method === 'POST'
    if (!quoteRoute && !guestSubmit && !accountSubmit && !(receiptMatch && request.method === 'GET')) return reply(404, { message: 'Route not found.' })
    if (accountSubmit && (typeof request.claims?.sub !== 'string' || !request.claims.sub)) return reply(401, { message: 'Sign in is required.' })
    let connection: PoolConnection | undefined
    try {
      if (receiptMatch) {
        connection = await getConnection()
        return reply(200, await getGuestReceipt(connection, Number(receiptMatch[1]), request.accessToken ?? ''))
      }
      if (!request.body || request.body.length > 100_000) return reply(400, { message: 'Checkout request is invalid.' })
      let value: unknown
      try { value = JSON.parse(request.body) } catch { return reply(400, { message: 'Checkout request is invalid.' }) }
      if (quoteRoute) {
        const cart = validateCheckoutInput(value)
        return reply(200, { ...quoteCheckout(await readCatalog(), cart), simulated: true })
      }
      const submission = validateCheckoutSubmission(value)
      submission.cart = validateCheckoutInput((value as Record<string, unknown>).cart)
      connection = await getConnection()
      const previous = await recoverCheckout(connection, submission)
      if (previous) return reply(200, previous)
      const quote = quoteCheckout(await readCatalog(), submission.cart)
      const expectedTotal = (value as Record<string, unknown>).acceptedTotal
      if (expectedTotal !== quote.total) return reply(409, { code: 'QUOTE_CHANGED', message: 'The order total changed. Review the updated quote.', quote })
      return reply(200, await submitSimulatedCheckout(connection, submission, quote, accountSubmit ? request.claims!.sub as string : undefined))
    } catch (error) {
      if (error instanceof CheckoutDeclinedError) return reply(402, { code: 'SIMULATED_DECLINE', message: error.message })
      if (error instanceof CheckoutProfileRequiredError) return reply(409, { code: 'PROFILE_REQUIRED', message: error.message })
      if (error instanceof CheckoutValidationError || error instanceof CheckoutConflictError) return reply(409, { code: 'CHECKOUT_REVIEW_REQUIRED', message: error.message })
      if (error instanceof CheckoutNotFoundError) return reply(404, { message: 'Order not found.' })
      logError({ event: 'checkout_failed', requestId: request.requestId, code: (error as { code?: string })?.code ?? 'CHECKOUT_UNAVAILABLE' })
      return reply(503, { message: 'Checkout is temporarily unavailable.', requestId: request.requestId })
    } finally { connection?.release() }
  }
}
