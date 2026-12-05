import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { PoolConnection } from 'mysql2/promise'
import { opening, setup } from '../src/menu-setup.js'
import { managerRequest } from '../src/manager.js'
const revision = { version: '2', presentationVersion: '4' }
function fixture(blocked = false) {
  const calls: { sql: string; args: unknown[] }[] = []
  const record = (sql: string, args: unknown[] = []) =>
    calls.push({ sql, args })
  const db = {
    beginTransaction: () => record('begin'),
    commit: () => record('commit'),
    rollback: () => record('rollback'),
    query: (sql: string, args: unknown[]) => {
      if(sql.includes('LAST_INSERT_ID() AS'))return [[{NewID:42}]]
      record(sql,args)
      return [
        sql.includes('SELECT CatalogKey')
          ? [
              { CatalogKey: 'public_catalog', version: '2' },
              { CatalogKey: 'menu_presentation', version: '4' },
            ]
          : sql.includes('MAX(IngredientID)')
            ? [{ id: 32 }]
            : sql.includes('CategoryName')
              ? [{ name: 'Burgers' }]
              : sql.includes('MAX(MenuItemID)')
                ? [{ id: 45, pos: 7 }]
                : sql.includes('AND IsActive=?') ||
                    (blocked && sql.includes("Status<>'Archived'"))
                  ? [{ id: 1 }]
                  : [],
      ]
    },
    execute: (sql: string, args: unknown[]) => {
      record(sql, args)
      return [
        sql.includes('LAST_INSERT_ID() AS')
          ? [{ NewID: 42 }]
          : sql.includes('FROM EMPLOYEE')
            ? [{ role: 'Cook' }]
            : { affectedRows: 1 },
      ]
    },
  } as unknown as PoolConnection
  return { db, calls }
}
test('opening stock converts to ledger precision and rejects invalid amounts', () => {
  assert.equal(opening('40', '3'), 120)
  assert.equal(opening('0.1255', '1'), 0.126)
  for (const n of ['-1', '1e2', '0.0001', ''])
    assert.throws(() => opening('1', n))
})
test('creation saves a hidden draft with a standard configuration', async () => {
  const { db, calls } = fixture()
  await setup(db, 1, {
    ...revision,
    action: 'create',
    name: 'Special',
    category: 1,
  })
  assert.ok(calls.some((c) => c.sql.includes("'Draft'")))
  assert.ok(calls.some((c) => c.sql.includes("'Standard'")))
  assert.equal(calls.at(-1)?.sql, 'commit')
})
test('initial restock writes one employee movement or none for zero', async () => {
  for (const count of ['3', '0']) {
    const { db, calls } = fixture()
    await setup(db, 7, {
      ...revision,
      action: 'ingredient',
      name: 'Sauce',
      unit: 'portion',
      buy: 'jar',
      factor: '40',
      count,
    })
    const moves = calls.filter((c) =>
      c.sql.includes('INSERT INTO INVENTORY_MOVEMENT'),
    )
    assert.equal(moves.length, count === '0' ? 0 : 1)
    if (moves.length) assert.deepEqual(moves[0].args, [42, 32, 7, 120])
  }
})
test('stale writes and linked ingredient archives roll back', async () => {
  for (const version of ['1', '2']) {
    const { db, calls } = fixture(true)
    await assert.rejects(
      setup(db, 7, {
        ...revision,
        version,
        action: 'archive',
        kind: 'ingredient',
        id: 1,
      }),
      version === '1' ? /Menu changed/ : /links first/,
    )
    assert.equal(calls.at(-1)?.sql, 'rollback')
  }
})
test('cook cannot read or modify setup', async () => {
  for (const method of ['GET', 'POST'])
    assert.equal(
      (
        await managerRequest(
          fixture().db,
          'cook',
          method,
          '/api/manager/menu/setup',
          '{}',
        )
      )[0],
      403,
    )
})
