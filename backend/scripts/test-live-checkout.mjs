import { randomBytes, randomUUID } from 'node:crypto'

const base = 'https://z0l6941rtl.execute-api.us-east-2.amazonaws.com'
const token = randomBytes(32).toString('base64url')
const cart = { lines: [{ menuItemId: 101, variantId: 201, quantity: 1, ingredientDeltas: [{ ingredientId: 1002, quantityDelta: '1.000' }] }] }
const contact = { firstName: 'Step3', lastName: 'Acceptance', phone: '5552147788' }
async function json(path, method, body, headers = {}) {
  const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined })
  return { status: response.status, data: await response.json() }
}
function expect(condition, message) { if (!condition) throw new Error(message) }
const quote = await json('/api/checkout/quote', 'POST', cart)
expect(quote.status === 200 && quote.data.total === '9.25', 'Live quote mismatch')
const requestId = randomUUID()
const baseSubmission = { requestId, guestAccessToken: token, contact, cart, acceptedTotal: quote.data.total }
const decline = await json('/api/checkout', 'POST', { ...baseSubmission, simulation: 'SIM-DECLINE' })
expect(decline.status === 402 && decline.data.code === 'SIMULATED_DECLINE', 'Decline did not return expected result')
const approveBody = { ...baseSubmission, simulation: 'SIM-APPROVE' }
const approve = await json('/api/checkout', 'POST', approveBody)
expect(approve.status === 200 && approve.data.orderId > 0 && approve.data.repeated === false, `Approval failed: ${approve.status} ${approve.data.code ?? approve.data.message ?? ''}`)
const retry = await json('/api/checkout', 'POST', approveBody)
expect(retry.status === 200 && retry.data.orderId === approve.data.orderId && retry.data.repeated === true, 'Retry did not reuse order')
const receipt = await json(`/api/orders/${approve.data.orderId}`, 'GET', undefined, { 'x-order-access': token })
expect(receipt.status === 200 && receipt.data.orderId === approve.data.orderId && receipt.data.items.length === 1 && receipt.data.items[0].customizations.length === 1, 'Private receipt mismatch')
const denied = await json(`/api/orders/${approve.data.orderId}`, 'GET', undefined, { 'x-order-access': randomBytes(32).toString('base64url') })
expect(denied.status === 404, 'Wrong receipt token was not denied')
const changed = await json('/api/checkout', 'POST', { ...approveBody, requestId: randomUUID(), acceptedTotal: '0.01' })
expect(changed.status === 409 && changed.data.code === 'QUOTE_CHANGED', 'Changed total was not rejected')
console.log(JSON.stringify({ testOrderId: approve.data.orderId, decline: decline.status, approval: approve.status, retrySameOrder: retry.data.repeated, receipt: receipt.status, wrongToken: denied.status, tamperedTotal: changed.status, total: receipt.data.total, itemCount: receipt.data.items.length, customizationCount: receipt.data.items[0].customizations.length }, null, 2))
