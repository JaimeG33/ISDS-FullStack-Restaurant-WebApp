import type { CatalogResult } from './catalog.js'
import { DatabaseDiagnosticError, diagnosticCode } from './diagnostics.js'

interface ApiRequest {
  method: string
  path: string
  origin?: string
  requestId: string
}

export interface ApiResponse {
  statusCode: number
  headers: Record<string, string>
  body: string
}

export function createApi(
  readCatalog: () => Promise<CatalogResult>,
  allowedOrigins: string[],
  logError: (details: Record<string, string>) => void = (details) => console.error(JSON.stringify(details)),
  readFullCatalog?: () => Promise<object>,
  readCatalogVersion?: () => Promise<string | {catalogVersion:string;outOfStock:number[]}>,
) {
  return async (request: ApiRequest): Promise<ApiResponse> => {
    const headers: Record<string, string> = {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      vary: 'Origin',
    }
    if (request.origin && allowedOrigins.includes(request.origin)) {
      headers['access-control-allow-origin'] = request.origin
      headers['access-control-allow-methods'] = 'GET, OPTIONS'
    }
    const reply = (statusCode: number, body: unknown): ApiResponse => ({
      statusCode, headers, body: JSON.stringify(body),
    })
    if (request.origin && !allowedOrigins.includes(request.origin)) {
      return reply(403, { message: 'Origin is not allowed.' })
    }
    if (!['/api/health', '/api/catalog/connection-test', '/api/catalog', '/api/catalog/version'].includes(request.path)) {
      return reply(404, { message: 'Route not found.' })
    }
    if (request.method === 'OPTIONS') return { statusCode: 204, headers, body: '' }
    if (request.method !== 'GET') {
      headers.allow = 'GET, OPTIONS'
      return reply(405, { message: 'Method not allowed.' })
    }
    if (request.path === '/api/health') return reply(200, { status: 'ok' })
    try {
      if (request.path === '/api/catalog/version') {
        if (!readCatalogVersion) throw new Error('Catalog version reader is not configured')
        const revision = await readCatalogVersion()
        return reply(200, { formatVersion: 1, catalogKey: 'public_catalog', ...(typeof revision === 'string' ? {catalogVersion:revision} : revision) })
      }
      if (request.path === '/api/catalog') {
        if (!readFullCatalog) throw new Error('Catalog reader is not configured')
        return reply(200, { ...await readFullCatalog(), requestId: request.requestId })
      }
      return reply(200, { ...await readCatalog(), requestId: request.requestId })
    } catch (error) {
      logError({
        event: 'catalog_connection_failed',
        requestId: request.requestId,
        code: error instanceof DatabaseDiagnosticError ? error.code : diagnosticCode(error),
        ...(error instanceof DatabaseDiagnosticError ? {
          stage: error.stage,
          ...(error.field ? { field: error.field } : {}),
        } : {}),
      })
      return reply(503, { status: 'unavailable', message: 'Catalog connection is unavailable.', requestId: request.requestId })
    }
  }
}

export function allowedOrigins() {
  return (process.env.ALLOWED_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean)
}
