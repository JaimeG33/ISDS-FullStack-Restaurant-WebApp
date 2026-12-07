import type { APIGatewayProxyHandlerV2 } from 'aws-lambda'
import { createCheckoutApi } from './checkout-api.js'
import { getCheckoutConnection, getKitchenConnection } from './checkout-database.js'
import { readFullCatalog } from './database.js'

const api = createCheckoutApi(readFullCatalog, getCheckoutConnection, undefined, getKitchenConnection)
export const handler: APIGatewayProxyHandlerV2 = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false
  // Only a direct Lambda invocation can supply this top-level field.
  // API Gateway keeps browser input in body, headers and query parameters.
  const { directoryRows } = event as typeof event & {
    directoryRows?: Awaited<ReturnType<import('./manager-accounts.js').Directory>>
  }
  return api({
    directory: directoryRows ? async () => directoryRows : undefined,
    method: event.requestContext.http.method,
    path: event.rawPath,
    query: event.rawQueryString,
    origin: event.headers.origin,
    requestId: context.awsRequestId,
    body: event.isBase64Encoded && event.body ? Buffer.from(event.body, 'base64').toString('utf8') : event.body,
    claims: (event.requestContext as typeof event.requestContext & { authorizer?: { jwt?: { claims?: Record<string, unknown> } } }).authorizer?.jwt?.claims,
    accessToken: event.headers['x-order-access'],
  })
}

export const cleanup=async()=>{
 const connection=await getCheckoutConnection()
 try{return await (await import('./menu-media.js')).cleanupMedia(connection)}
 finally{connection.release()}
}
