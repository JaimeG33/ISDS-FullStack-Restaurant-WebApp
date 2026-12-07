import assert from 'node:assert/strict'
import test from 'node:test'
import { handleAccounts } from '../src/accounts-lambda.js'

const event = {
  rawPath: '/api/manager/accounts',
  requestContext: { http: {method:'POST'}, authorizer:{jwt:{claims:{sub:'actor'}}} },
  body: JSON.stringify({id:'target', role:'Cook', directoryRows:[{id:'forged'}]}),
} as unknown as Parameters<typeof handleAccounts>[0]
const reply = (statusCode:number) => ({statusCode,headers:{},body:'{}'})

test('directory never queries Cognito for a rejected manager session', async () => {
  let reads = 0
  const result = await handleAccounts(event, async () => reply(403), async () => { reads++; return [] })
  assert.equal(result.statusCode,403)
  assert.equal(reads,0)
})

test('grant checks the session first and passes only server lookup results to checkout', async () => {
  const paths:string[] = []
  const rows = [{id:'target',email:'test@example.org',status:'Active'}]
  const result = await handleAccounts(event, async (request, users) => {
    paths.push(request.rawPath)
    if (paths.length === 1) {
      assert.equal(request.requestContext.http.method,'GET')
      assert.equal(users,undefined)
    } else assert.deepEqual(users,rows)
    return reply(200)
  }, async id => { assert.equal(id,'target'); return rows })
  assert.equal(result.statusCode,200)
  assert.deepEqual(paths,['/api/manager/session','/api/manager/accounts'])
})
