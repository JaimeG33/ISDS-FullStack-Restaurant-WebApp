import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda'
import { registrations } from './directory.js'

const lambda = new LambdaClient({ maxAttempts: 1 })
type Event = APIGatewayProxyEventV2WithJWTAuthorizer
type Reply = { statusCode: number; headers: Record<string,string>; body: string }

async function invoke(event: Event, directoryRows?: Awaited<ReturnType<typeof registrations>>): Promise<Reply> {
  const result = await lambda.send(new InvokeCommand({
    FunctionName: process.env.CHECKOUT_FUNCTION,
    Payload: Buffer.from(JSON.stringify({ ...event, directoryRows })),
  }))
  if (result.FunctionError || !result.Payload) throw new Error('Checkout invocation failed')
  return JSON.parse(Buffer.from(result.Payload).toString())
}

export const handler = (event: Event) => handleAccounts(event)

export async function handleAccounts(event: Event, send = invoke, lookup = registrations): Promise<Reply> {
  const headers = { 'cache-control': 'no-store', 'content-type': 'application/json' }
  const fail = (statusCode: number, message: string) => ({ statusCode, headers, body: JSON.stringify({ message }) })
  const method = event.requestContext.http.method
  if (event.rawPath !== '/api/manager/accounts' || !['GET','POST'].includes(method)) return fail(404, 'Route not found.')
  if (!event.requestContext.authorizer?.jwt?.claims?.sub) return fail(401, 'Sign in is required.')
  try {
    // Check manager access before reading Cognito. Checkout checks again on the actual request.
    const session = await send({ ...event, rawPath: '/api/manager/session', body: undefined,
      requestContext: { ...event.requestContext, http: { ...event.requestContext.http, method: 'GET' } } })
    if (session.statusCode !== 200) return session
    let id: string | undefined
    if (method === 'POST') {
      const body = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString() : event.body
      try { id = JSON.parse(body ?? '').id } catch { return fail(400, 'Invalid account.') }
      if (typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id)) return fail(400, 'Invalid account.')
    }
    return await send(event, await lookup(id))
  } catch {
    return fail(503, 'Accounts are temporarily unavailable. Refresh and try again.')
  }
}

