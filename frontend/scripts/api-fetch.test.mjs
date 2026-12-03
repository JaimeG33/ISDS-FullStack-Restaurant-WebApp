import test from 'node:test'
import assert from 'node:assert/strict'
import { apiFetch } from '../src/lib/api-fetch.ts'

test('temporary read failures recover, with at most two retries', async t => {
  const statuses = [429,503,200,502,502,502]
  t.mock.method(globalThis,'fetch',async ()=>new Response(null,{status:statuses.shift()}))
  assert.equal((await apiFetch('/api/staff/orders')).status,200)
  assert.equal((await apiFetch('/api/manager/sales',{method:'POST'})).status,502)
  assert.equal(statuses.length,0)
})

test('writes, denied reads and long Retry-After responses are returned immediately', async t => {
  const mock=t.mock.method(globalThis,'fetch',async ()=>new Response(null,{status:429}))
  for(const path of ['checkout','manager/inventory','staff/orders/1/transition'])
    await apiFetch('/api/'+path,{method:'POST'})
  await apiFetch('/api/account/me',{method:'PUT'})
  mock.mock.mockImplementation(async ()=>new Response(null,{status:403}))
  await apiFetch('/api/staff/orders')
  mock.mock.mockImplementation(async ()=>new Response(null,{status:429,headers:{'Retry-After':'60'}}))
  await apiFetch('/api/staff/orders')
  assert.equal(mock.mock.callCount(),6)
})

test('a cancelled read never retries a network failure', async t => {
  const controller=new AbortController()
  const mock=t.mock.method(globalThis,'fetch',async ()=>{throw new TypeError('offline')})
  const pending=apiFetch('/api/staff/orders',{signal:controller.signal})
  setTimeout(()=>controller.abort(),10)
  await assert.rejects(pending,{name:'AbortError'})
  assert.equal(mock.mock.callCount(),1)
})
