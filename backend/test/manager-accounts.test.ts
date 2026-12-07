import assert from 'node:assert/strict'
import test from 'node:test'
import type { PoolConnection } from 'mysql2/promise'
import { createCheckoutApi } from '../src/checkout-api.js'
import { grantAccess, listAccounts } from '../src/manager-accounts.js'

const user = { id: 'registered', email: 'registered@example.org', status: 'Active' }
const directory = async () => [user]

test('retired enrollment stays closed and both account operations require a manager', async () => {
  process.env.ENABLE_DEMO_STAFF_ENROLLMENT = 'true'
  const connection = {
    execute: async (_sql: string, [subject]: string[]) => [subject === 'cook' ? [{role:'Cook'}] : []],
    release() {},
  } as unknown as PoolConnection
  const api = createCheckoutApi(async () => ({}), async () => connection)
  for (const method of ['GET','POST']) {
    const request = { method, path:'/api/manager/accounts', requestId:'test', body:'{"role":"Manager"}' }
    assert.equal((await api(request)).statusCode, 401)
    for (const sub of ['customer','cook']) {
      assert.equal((await api({...request, claims:{sub}})).statusCode, 403)
      assert.equal((await api({...request, claims:{sub}, path:'/api/account/staff-role'})).statusCode, 404)
    }
  }
})

test('directory includes registrations without profiles and excludes guests and order data', async () => {
  const connection = {
    query: async (sql: string) => {
      assert.doesNotMatch(sql, /order/i)
      return [sql.includes('CUSTOMER') ? [{ AuthSubjectID:null, FName:'Guest' }] : []]
    },
  } as unknown as PoolConnection
  assert.deepEqual(await listAccounts(connection, directory), { accounts:[{ ...user, name:'', role:'Customer' }] })
})

test('grants bind the selected registration, preserve employee IDs and reject stale or unsafe changes', async () => {
  const writes: unknown[] = []
  let position = ''
  let commits = 0
  let rollbacks = 0
  const connection = {
    beginTransaction() {}, commit() { commits++ }, rollback() { rollbacks++ },
    query: async (sql: string) => [[sql.includes('MAX') ? {nextId:7} : {CatalogKey:'public_catalog'}]],
    execute: async (sql: string, values: unknown[]) => {
      if (sql.startsWith('SELECT Position')) return [[{Position:'Manager'}]]
      if (sql.startsWith('SELECT EmployeeID')) return [position ? [{EmployeeID:7, Position:position}] : []]
      if (sql.includes('FROM CUSTOMER')) return [[]]
      writes.push(values)
      return [[]]
    },
  } as unknown as PoolConnection
  const input = {...user, role:'Cook'}
  await assert.rejects(grantAccess(connection, user.id, input, directory))
  await assert.rejects(grantAccess(connection, 'actor', {...input,role:'Admin'}, directory))
  await assert.rejects(grantAccess(connection, 'actor', input, async () => []))
  await assert.rejects(grantAccess(connection, 'actor', input, async () => [{...user,status:'Disabled'}]))
  await assert.rejects(grantAccess(connection, 'actor', {...input,email:'changed'}, directory))
  await grantAccess(connection, 'actor', input, directory)
  position = 'Cook'
  await grantAccess(connection, 'actor', {...input,role:'Manager'}, directory)
  position = 'Manager'
  await assert.rejects(grantAccess(connection, 'actor', input, directory))
  assert.deepEqual(writes, [[7,'Staff','7','7@d.test','Cook',user.id], ['Manager',7]])
  assert.equal(commits,2)
  assert.equal(rollbacks,1)
})
