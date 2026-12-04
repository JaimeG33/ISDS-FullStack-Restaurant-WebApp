import assert from 'node:assert/strict'
import test from 'node:test'
import type { PoolConnection } from 'mysql2/promise'
import { adjustInventory, inventory } from '../src/manager-inventory.js'

function stockFixture() {
  let balance = 100000
  const movements: Array<{ MovementID: number; EmployeeID: number; IngredientID: number; MovementType: string; AdjustmentReason: string; QuantityChangeUsageUnits: string; requestId: string }> = []
  let rolledBack = false
  const db = {
    beginTransaction: async () => {}, commit: async () => {}, rollback: async () => { rolledBack = true },
    query: async (sql: string, args: unknown[]) => {
      if (sql.includes('AS NewID')) return [[{ NewID: movements.length + 1 }]]
      const m = movements.find(row => row.MovementID === args[0])
      return [[{ movementId: m?.MovementID, ingredientId: Number(args[1]), name: 'Milkshake base', usageUnit: 'cup', purchaseUnit: 'carton', conversion: '8.0000', balance: (balance / 1000).toFixed(3), quantity: m?.QuantityChangeUsageUnits, type: m?.MovementType }]]
    },
    execute: async (sql: string, args: unknown[]) => {
      if (sql.includes('AS delta')) {
        const delta = Number(args[0]) * (args[1] === 'Restock' ? 8 : 1) - (args[2] === 'Correction' ? Number(args[3]) : 0)
        return [[{ delta: delta.toFixed(3) }]]
      }
      if (sql.includes('WHERE RequestID')) return [movements.filter(m => m.requestId === args[0])]
      if (sql.includes('AS balance')) return [[{ balance: (balance / 1000).toFixed(3) }]]
      if (sql.startsWith('UPDATE INVENTORY SET')) balance += Math.round(Number(args[0]) * 1000)
      if (sql.includes('INSERT INTO INVENTORY_MOVEMENT')) movements.push({ MovementID: Number(args[0]), IngredientID: Number(args[1]), EmployeeID: Number(args[2]), QuantityChangeUsageUnits: String(args[3]), MovementType: String(args[4]), AdjustmentReason: String(args[5]), requestId: String(args[6]) })
      return [{ affectedRows: 1 }]
    },
  } as unknown as PoolConnection
  return { db, movements, balance: () => balance / 1000, rolledBack: () => rolledBack, consume: () => { balance -= 1000 } }
}
const body = { ingredientId: 1017, requestId: '00000000-0000-4000-8000-000000000001', type: 'Correction', quantity: '30', expectedBalance: '100.000', reason: 'Physical count' }

test('correction sets the counted balance and records only the difference', async () => {
  const f = stockFixture()
  const result = await adjustInventory(f.db, 1, body)
  assert.equal(result.ingredient.balance, '30.000')
  assert.equal(result.movement.quantity, '-70.000')
  assert.equal(f.balance(), 30)
  assert.equal(f.movements[0].QuantityChangeUsageUnits, '-70.000')
  f.consume()
  const retry = await adjustInventory(f.db, 1, body)
  assert.equal(retry.ingredient.balance, '29.000')
  assert.equal(retry.movement.quantity, '-70.000')
  assert.equal(f.balance(), 29, 'a retry must not reset stock consumed after the correction')
  assert.equal(f.movements.length, 1)
  await assert.rejects(adjustInventory(f.db, 1, { ...body, quantity: '40' }), /different adjustment/)
})

test('correction can set zero, increase stock, or confirm an unchanged count', async () => {
  for (const target of ['0', '150', '100', '30.125']) {
    const f = stockFixture()
    await adjustInventory(f.db, 1, { ...body, quantity: target })
    assert.equal(f.balance(), Number(target))
    assert.equal(Number(f.movements[0].QuantityChangeUsageUnits), Number(target) - 100)
  }
})

test('stale correction conflicts before changing stock', async () => {
  const f = stockFixture()
  f.consume()
  await assert.rejects(adjustInventory(f.db, 1, body), /Stock changed/)
  assert.equal(f.balance(), 99)
  assert.equal(f.movements.length, 0)
  assert.ok(f.rolledBack())
})

test('restock still converts purchase units and invalid corrections perform no writes', async () => {
  const f = stockFixture()
  await adjustInventory(f.db, 1, { ...body, type: 'Restock', quantity: '10' })
  assert.equal(f.balance(), 180)
  for (const invalid of [{ quantity: '-1' }, { expectedBalance: undefined }, { reason: '' }]) {
    await assert.rejects(adjustInventory({} as PoolConnection, 1, { ...body, ...invalid }), /valid quantity/)
  }
})

test('movement listing paginates full history with stable sort and method filter', async () => {
  const calls: Array<{ sql: string; args: unknown[] }> = []
  const db = { query: async (sql: string, args: unknown[] = []) => {
    calls.push({ sql, args })
    return sql.includes('COUNT(*)') ? [[{ total: 65 }]] : [[]]
  } } as unknown as PoolConnection
  const result = await inventory(db, 'page=2&pageSize=25&sort=name&direction=asc&method=employee')
  assert.ok('pagination' in result)
  assert.deepEqual(result.pagination, { page: 2, pageSize: 25, total: 65 })
  assert.match(calls[2].sql, /ORDER BY i.Name asc, m.MovementID asc LIMIT \? OFFSET \?/)
  assert.deepEqual(calls[2].args, ['employee', 25, 25])
  for (const invalid of ['pageSize=500', 'sort=Name;DROP', 'direction=sideways', 'method=other', 'page=-1'])
    await assert.rejects(inventory({} as PoolConnection, invalid), /listing options/)
})


test('section reads avoid unrelated inventory queries', async () => {
  for (const section of ['balances', 'movements']) {
    const statements: string[] = []
    const db = { query: async (sql: string) => {
      statements.push(sql)
      return sql.includes('COUNT(*)') ? [[{ total: 10 }]] : [[]]
    } } as unknown as PoolConnection
    const result = await inventory(db, 'section=' + section)
    if (section === 'balances') {
      assert.equal(statements.length, 1)
      assert.ok(statements.every(sql => !sql.includes('INVENTORY_MOVEMENT')))
      assert.equal('movements' in result, false)
    } else {
      assert.equal(statements.length, 2)
      assert.ok(statements.every(sql => sql.includes('INVENTORY_MOVEMENT')))
      assert.equal('ingredients' in result, false)
    }
  }
  await assert.rejects(inventory({} as PoolConnection, 'section=everything'), /section/)
})
