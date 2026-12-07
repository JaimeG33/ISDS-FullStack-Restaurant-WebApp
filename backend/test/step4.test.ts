import assert from 'node:assert/strict'
import test from 'node:test'
import type { PoolConnection } from 'mysql2/promise'
import { consumeStock } from '../src/checkout-stock.js'
import { kitchenRequest } from '../src/kitchen.js'

test('stock updates aggregate ingredient demand and write per-line movements', async () => {
  const calls: unknown[][] = []
  const connection = { execute: async (_: string, args: unknown[]) => {
    calls.push(args)
    return [{ affectedRows: 1 }]
  } } as unknown as PoolConnection
  let id = 0
  assert.equal(await consumeStock(connection, [
    { itemId: 10, ingredients: [{ ingredientId: 3, mills: 1250 }] },
    { itemId: 11, ingredients: [{ ingredientId: 3, mills: 500 }, { ingredientId: 1, mills: 2000 }] },
  ], async () => ++id), null)
  assert.deepEqual(calls, [
    ['2.000', 1, '2.000'], ['1.750', 3, '1.750'],
    [1, 3, 10, '-1.250'], [2, 3, 11, '-0.500'], [3, 1, 11, '-2.000'],
  ])
})

test('repeating a confirmed staff action performs no writes', async () => {
  let calls = 0
  let rolledBack = false
  const connection = {
    execute: async () => {
      calls++
      return calls === 1 ? [[{ EmployeeID: 2, role: 'Cook' }]] : [[{ Stat: 'Ready' }]]
    },
    beginTransaction: async () => {},
    rollback: async () => { rolledBack = true },
  } as unknown as PoolConnection
  const response = await kitchenRequest(connection, 'employee-subject', 'POST', '/api/staff/orders/3/transition',
    JSON.stringify({ expected: 'Preparing', next: 'Ready' }))
  assert.deepEqual(response, [200, { status: 'Ready' }])
  assert.equal(calls, 2)
  assert.equal(rolledBack, true)
})

test('holding a preparing order records a pause without changing its status', async () => {
  const statements: string[] = []
  const connection = {
    execute: async (sql: string) => {
      statements.push(sql)
      if (sql.includes('FROM EMPLOYEE')) return [[{ EmployeeID: 2, role: 'Manager' }]]
      if (sql.includes('FOR UPDATE')) return [[{ Stat: 'Preparing', HeldRemainingMs: null }]]
      return [{ affectedRows: 1 }]
    },
    beginTransaction: async () => {},
    commit: async () => {},
  } as unknown as PoolConnection
  const response = await kitchenRequest(connection, 'employee-subject', 'POST', '/api/staff/orders/3/transition',
    JSON.stringify({ expected: 'Preparing', action: 'hold' }))
  assert.deepEqual(response, [200, { status: 'Preparing', held: true }])
  assert.match(statements[2], /SET HeldRemainingMs = .*TIMESTAMPDIFF/)
  assert.match(statements[2], /StageDueAt = NULL/)
  assert.equal(statements.length, 3)
})

test('cancelling after preparation starts changes the status without returning ingredients', async () => {
  const statements: string[] = []
  const connection = {
    execute: async (sql: string) => {
      statements.push(sql)
      if (sql.includes('FROM EMPLOYEE')) return [[{ EmployeeID: 2, role: 'Cook' }]]
      if (sql.includes('FOR UPDATE')) return [[{ Stat: 'Preparing', HeldRemainingMs: 5000 }]]
      return [{ affectedRows: 1 }]
    },
    beginTransaction: async () => {},
    commit: async () => {},
  } as unknown as PoolConnection
  const response = await kitchenRequest(connection, 'employee-subject', 'POST', '/api/staff/orders/3/transition',
    JSON.stringify({ expected: 'Preparing', action: 'cancel' }))
  assert.deepEqual(response, [200, { status: 'Cancelled' }])
  assert.ok(statements.every(sql => !sql.includes('INVENTORY')))
  assert.match(statements[3], /INSERT INTO KITCHEN_ORDER_TRANSITION/)
})

test('staff queue returns real booleans for both running and held timers', async () => {
  const connection = {
    execute: async (sql: string) => sql.includes('FROM EMPLOYEE')
      ? [[{ EmployeeID: 2, role: 'Cook' }]]
      : [[]],
    query: async () => [[
      { id: 1, status: 'Received', heldRemainingMs: null },
      { id: 2, status: 'Preparing', heldRemainingMs: 0 },
    ]],
  } as unknown as PoolConnection
  const [status, body] = await kitchenRequest(connection, 'employee-subject', 'GET', '/api/staff/orders')
  assert.equal(status, 200)
  assert.ok('orders' in body)
  assert.deepEqual(body.orders.map(order => [order.id, order.held]), [[1, false], [2, true]])
})

test('staff can complete pickup without touching stock and repeated pickup is safe', async () => {
  const statements: string[] = []
  let status = 'Ready'
  const connection = {
    execute: async (sql: string, args: unknown[]) => {
      statements.push(sql)
      if (sql.includes('FROM EMPLOYEE')) return [[{ EmployeeID: 2, role: 'Cook' }]]
      if (sql.includes('FOR UPDATE')) return [[{ Stat: status, HeldRemainingMs: null }]]
      if (sql.startsWith('UPDATE')) status = String(args[0])
      return [{ affectedRows: 1 }]
    },
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
  } as unknown as PoolConnection
  const body = JSON.stringify({ expected: 'Ready', action: 'advance', next: 'Picked up' })
  assert.deepEqual(await kitchenRequest(connection, 'cook', 'POST', '/api/staff/orders/3/transition', body), [200, {status:'Picked up'}])
  assert.ok(statements.every(sql => !sql.includes('INVENTORY')))
  assert.match(statements[3], /INSERT INTO KITCHEN_ORDER_TRANSITION/)
  statements.length = 0
  assert.deepEqual(await kitchenRequest(connection, 'cook', 'POST', '/api/staff/orders/3/transition', body), [200, {status:'Picked up'}])
  assert.equal(statements.length, 2)
})
