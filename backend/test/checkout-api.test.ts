import assert from 'node:assert/strict'
import test from 'node:test'
import { createCheckoutApi } from '../src/checkout-api.js'
import type { PoolConnection } from 'mysql2/promise'

const catalog = {
  catalogVersion: '1', products: [{ menuItemId: 101, name: 'Classic', status: 'Active' }],
  variants: [{ variantId: 201, menuItemId: 101, name: 'Standard', price: '6.49', basePrepSeconds: 180, isAvailable: 1 }],
  ingredients: [], recipes: [], modifications: [],
}
const cart = { lines: [{ menuItemId: 101, variantId: 201, quantity: 1, ingredientDeltas: [] }] }

test('public quote uses catalog and never opens writer connection', async () => {
  process.env.ALLOWED_ORIGINS = 'http://localhost:5173'
  const api = createCheckoutApi(async () => catalog, async () => { throw new Error('writer must not open') })
  const response = await api({ method: 'POST', path: '/api/checkout/quote', origin: 'http://localhost:5173', requestId: 'test', body: JSON.stringify({ ...cart, total: '0.01' }) })
  assert.equal(response.statusCode, 200)
  assert.equal(JSON.parse(response.body).total, '7.07')
})

test('private account route rejects missing JWT before reading database', async () => {
  const api = createCheckoutApi(async () => catalog, async () => { throw new Error('writer must not open') })
  const response = await api({ method: 'POST', path: '/api/account/checkout', requestId: 'test', body: '{}' })
  assert.equal(response.statusCode, 401)
})

test('invalid guest token cannot retrieve an order', async () => {
  const connection = { release() {} } as unknown as PoolConnection
  const api = createCheckoutApi(async () => catalog, async () => connection)
  const response = await api({ method: 'GET', path: '/api/orders/123', requestId: 'test', accessToken: 'invalid' })
  assert.equal(response.statusCode, 404)
})
