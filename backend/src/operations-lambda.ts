import type { APIGatewayProxyHandlerV2WithJWTAuthorizer } from 'aws-lambda'
import { createOperationsApi } from './operations-api.js'

const api = createOperationsApi()

export const handler: APIGatewayProxyHandlerV2WithJWTAuthorizer = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false
  return api({
    method: event.requestContext.http.method,
    path: event.rawPath,
    origin: event.headers.origin,
    requestId: context.awsRequestId,
    claims: event.requestContext.authorizer?.jwt?.claims as Record<string, unknown> | undefined,
    body: event.body ?? undefined,
  })
}
