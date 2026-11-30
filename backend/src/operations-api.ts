import { getOrderHistory, getProfile, ProfileMissingError, saveProfile, validateProfile } from './account-service.js'
import { getOperationsConnection } from './operations-database.js'
import type { PoolConnection } from 'mysql2/promise'

interface OperationsRequest {
  method: string
  path: string
  origin?: string
  requestId: string
  claims?: Record<string, unknown>
  body?: string
}

const allowedOrigins = () => (process.env.ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean)

export function createOperationsApi(
  logError: (details: Record<string, string>) => void = details => console.error(JSON.stringify(details)),
) {
  return async (request: OperationsRequest) => {
    const headers: Record<string, string> = {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      vary: 'Origin',
    }
    const origins = allowedOrigins()
    if (request.origin && origins.includes(request.origin)) {
      headers['access-control-allow-origin'] = request.origin
      headers['access-control-allow-methods'] = 'GET, PUT, OPTIONS'
      headers['access-control-allow-headers'] = 'Authorization, Content-Type'
    }
    const reply = (statusCode: number, body: unknown) => ({ statusCode, headers, body: JSON.stringify(body) })
    if (request.origin && !origins.includes(request.origin)) return reply(403, { message: 'Origin is not allowed.' })
    if (request.method === 'OPTIONS') return { statusCode: 204, headers, body: '' }
    if (!['/api/account/me', '/api/account/me/orders'].includes(request.path)) return reply(404, { message: 'Route not found.' })
    if (request.method !== 'GET' && !(request.method === 'PUT' && request.path === '/api/account/me')) {
      headers.allow = request.path.endsWith('/orders') ? 'GET, OPTIONS' : 'GET, PUT, OPTIONS'
      return reply(405, { message: 'Method not allowed.' })
    }

    // API Gateway's JWT authorizer verifies issuer, signature, audience and expiry before invocation.
    // The browser cannot supply this claims object as request data.
    const subject = request.claims?.sub
    if (typeof subject !== 'string' || !subject || subject.length > 128) return reply(401, { message: 'Sign in is required.' })

    let connection: PoolConnection | undefined
    try {
      connection = await getOperationsConnection()
      if (request.path === '/api/account/me' && request.method === 'GET') {
        const profile = await getProfile(connection, subject)
        return profile ? reply(200, profile) : reply(404, { code: 'PROFILE_REQUIRED', message: 'Complete your profile to continue.' })
      }
      if (request.path === '/api/account/me' && request.method === 'PUT') {
        let body: unknown
        try { body = JSON.parse(request.body ?? '') } catch { return reply(400, { message: 'Invalid JSON request body.' }) }
        const profile = validateProfile(body)
        if (!profile) return reply(400, { message: 'Enter a valid first name, last name, and phone number.' })
        return reply(200, await saveProfile(connection, subject, profile))
      }
      if (request.path === '/api/account/me/orders') {
        try { return reply(200, { orders: await getOrderHistory(connection, subject) }) }
        catch (error) {
          if (error instanceof ProfileMissingError) return reply(404, { code: 'PROFILE_REQUIRED', message: 'Complete your profile to view order history.' })
          throw error
        }
      }
      return reply(404, { message: 'Route not found.' })
    } catch (error) {
      logError({ event: 'account_operation_failed', requestId: request.requestId, code: (error as { code?: string })?.code ?? 'ACCOUNT_UNAVAILABLE' })
      return reply(503, { message: 'Account information is temporarily unavailable.', requestId: request.requestId })
    } finally {
      connection?.release()
    }
  }
}
