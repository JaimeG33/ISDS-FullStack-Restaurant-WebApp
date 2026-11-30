import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createOperationsApi } from '../src/operations-api.js'

test('account endpoint rejects a browser-supplied identity without API Gateway JWT claims', async () => {
  const api = createOperationsApi(() => { throw new Error('The database must not be reached for unauthenticated requests.') })
  const response = await api({
    method: 'GET',
    path: '/api/account/me',
    requestId: 'request-1',
    body: JSON.stringify({ sub: 'forged-subject', CustomerID: 31, AuthSubjectID: 'forged-subject' }),
  })

  assert.equal(response.statusCode, 401)
  assert.match(response.body, /Sign in is required/)
})
