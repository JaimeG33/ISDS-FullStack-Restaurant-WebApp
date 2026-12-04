import { availability } from './availability.js'
import { demoStaffRole, setDemoStaffRole } from './demo-staff-role.js'
import { managerRequest } from './manager.js'
import { kitchenRequest } from './kitchen.js'
import type { PoolConnection } from 'mysql2/promise'
import { CheckoutValidationError, quoteCheckout, validateCheckoutInput } from './checkout-quote.js'
import { CheckoutConflictError, CheckoutDeclinedError, CheckoutNotFoundError, CheckoutProfileRequiredError, getActiveAccountOrders, getGuestReceipt, recoverCheckout, submitSimulatedCheckout, validateCheckoutSubmission } from './checkout-service.js'

interface Request {
  method: string; path: string; query?: string; origin?: string; requestId: string; body?: string;
  claims?: Record<string, unknown>; accessToken?: string
}
const origins = () => (process.env.ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean)

export function createCheckoutApi(
  readCatalog: () => Promise<Record<string, unknown>>,
  getConnection: () => Promise<PoolConnection>,
  logError: (details: Record<string, string>) => void = details => console.error(JSON.stringify(details)),
  getKitchenConnection?: () => Promise<PoolConnection>,
) {
  return async (request: Request) => {
    const headers: Record<string, string> = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin' }
    const allowed = origins()
    if (request.origin && allowed.includes(request.origin)) headers['access-control-allow-origin'] = request.origin
    const reply = (statusCode: number, body: unknown) => ({ statusCode, headers, body: JSON.stringify(body) })
    if (request.origin && !allowed.includes(request.origin)) return reply(403, { message: 'Origin is not allowed.' })
    const receiptMatch = /^\/api\/orders\/(\d+)(\/pickup)?$/.exec(request.path)
    const accountReceipt = /^\/api\/account\/orders\/(\d+)(\/pickup)?$/.exec(request.path)
    const orderMatch = receiptMatch || accountReceipt
    const pickup = Boolean(orderMatch?.[2])
    const privateReceipt = orderMatch && request.method === (pickup ? 'POST' : 'GET') && orderMatch
    const activeAccountOrders = request.method === 'GET' && request.path === '/api/account/orders/active'
    const quoteRoute = request.path === '/api/checkout/quote' && request.method === 'POST'
    const guestSubmit = request.path === '/api/checkout' && request.method === 'POST'
    const accountSubmit = request.path === '/api/account/checkout' && request.method === 'POST'
    const roleRoute = request.path === '/api/account/staff-role' && process.env.ENABLE_DEMO_STAFF_ENROLLMENT === 'true'
    const managerRoute = request.path.startsWith('/api/manager/')
    const staffRoute = request.path.startsWith('/api/staff/') && getKitchenConnection
    const stockRoute = request.path === '/api/catalog/version' && request.method === 'GET'
    if (!stockRoute && !roleRoute && !managerRoute && !staffRoute && !activeAccountOrders && !quoteRoute && !guestSubmit && !accountSubmit && !privateReceipt) return reply(404, { message: 'Route not found.' })
    if ((accountSubmit || accountReceipt || activeAccountOrders) && (typeof request.claims?.sub !== 'string' || !request.claims.sub)) return reply(401, { message: 'Sign in is required.' })
    let connection: PoolConnection | undefined
    try {
      if (stockRoute) {
        connection = await getConnection()
        return reply(200, {formatVersion:1, catalogKey:'public_catalog', ...await availability(connection)})
      }
      if (roleRoute) {
        const subject = request.claims?.sub
        if (typeof subject !== 'string' || !subject) return reply(401, { message: 'Sign in is required.' })
        if (request.method === 'GET') {
          connection = await getConnection()
          return reply(200, { role: await demoStaffRole(connection, subject) })
        }
        if (request.method !== 'POST') return reply(405, { message: 'Method not allowed.' })
        let role: unknown
        try { role = JSON.parse(request.body ?? '')?.role } catch { /* Invalid role request. */ }
        if (role !== 'Cook' && role !== 'Manager') return reply(400, { message: 'Choose Cook or Manager.' })
        connection = await getConnection()
        return reply(200, { role: await setDemoStaffRole(connection, subject, role) })
      }
      if (managerRoute) {
        const subject = request.claims?.sub
        if (typeof subject !== 'string' || !subject) return reply(401, { message: 'Sign in is required.' })
        if ((request.body?.length ?? 0) > 100_000) return reply(400, { message: 'Request too large.' })
        connection = await getConnection()
        const [status, result] = await managerRequest(connection, subject, request.method, request.path, request.body, request.query)
        return reply(status, result)
      }
      if (staffRoute) {
        const subject = request.claims?.sub
        if (typeof subject !== 'string' || !subject) return reply(401, { message: 'Sign in is required.' })
        connection = await staffRoute()
        const [status, result] = await kitchenRequest(connection, subject, request.method, request.path, request.body)
        return reply(status, result)
      }
      if (activeAccountOrders) {
        connection = await getConnection()
        return reply(200, { orders: await getActiveAccountOrders(connection, request.claims!.sub as string) })
      }
      if (privateReceipt) {
        connection = await getConnection()
        return reply(200, await getGuestReceipt(connection, Number(privateReceipt[1]), request.accessToken ?? '', accountReceipt ? request.claims!.sub as string : undefined, pickup))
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
