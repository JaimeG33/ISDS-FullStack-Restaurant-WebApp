import { readFile } from 'node:fs/promises'
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'
import { createPool, type Pool, type RowDataPacket } from 'mysql2/promise'
import { catalogResponse, connectionTestSql, type CatalogRow } from './catalog.js'
import { DatabaseDiagnosticError, databaseStep } from './diagnostics.js'
import { queryFullCatalog } from './full-catalog.js'

const credentialTtlMs = 5 * 60 * 1000
const secrets = new SecretsManagerClient({
  maxAttempts: 2,
  requestHandler: { connectionTimeout: 2000, requestTimeout: 3000 },
})
let pool: Pool | undefined
let expiresAt = 0
let pending: Promise<unknown> = Promise.resolve()

function required(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DatabaseDiagnosticError('configuration', 'INVALID_DATABASE_CONFIGURATION', field)
  }
  return value
}

async function getPool() {
  if (pool && Date.now() < expiresAt) return pool
  await pool?.end()
  pool = undefined

  let config: Record<string, unknown> = {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT ?? '3306',
    dbname: process.env.DB_NAME ?? 'TheBurgerLab',
    username: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  }
  if (process.env.DB_SECRET_ARN) {
    const secret = await databaseStep('secret_fetch', () => secrets.send(new GetSecretValueCommand({ SecretId: process.env.DB_SECRET_ARN })))
    config = await databaseStep('secret_parse', () => JSON.parse(required(secret.SecretString, 'SecretString')))
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new DatabaseDiagnosticError('configuration', 'INVALID_DATABASE_CONFIGURATION', 'secret_object')
  }
  const port = Number(config.port ?? 3306)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new DatabaseDiagnosticError('configuration', 'INVALID_DATABASE_CONFIGURATION', 'port')
  const host = required(config.host, 'host')
  const database = required(config.dbname, 'dbname')
  const user = required(config.username, 'username')
  const password = required(config.password, 'password')
  const ca = await databaseStep('certificate_read', () => readFile(process.env.DB_SSL_CA_PATH ?? 'certs/global-bundle.pem', 'utf8'))
  pool = await databaseStep('pool_setup', () => createPool({
    host,
    port,
    database,
    user,
    password,
    ssl: { ca, rejectUnauthorized: true, verifyIdentity: true },
    connectTimeout: 5000,
    connectionLimit: 1,
    waitForConnections: true,
    queueLimit: 2,
    enableKeepAlive: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
  }))
  expiresAt = Date.now() + credentialTtlMs
  return pool
}

export function readConnectionTest() {
  // Serialize reads so a credential refresh can safely close the previous pool.
  const result = pending.then(async () => {
    const database = await getPool()
    try {
      const [rows] = await databaseStep('database_query', () => database.query<CatalogRow[]>({
        sql: connectionTestSql,
        values: ['public_catalog'],
        timeout: 5000,
      }))
      return catalogResponse(rows[0])
    } catch (error) {
      // Refresh credentials and connections on the next explicit request.
      expiresAt = 0
      throw error
    }
  })
  pending = result.catch(() => undefined)
  return result
}

export async function closeDatabase() {
  await pending
  await pool?.end()
  pool = undefined
}

export function readFullCatalog() {
  const result = pending.then(async () => {
    const database = await getPool()
    const connection = await database.getConnection()
    try {
      return await databaseStep('database_query', () => queryFullCatalog(connection))
    } catch (error) {
      expiresAt = 0
      throw error
    } finally {
      connection.release()
    }
  })
  pending = result.catch(() => undefined)
  return result
}

export function readCatalogVersion() {
  const result = pending.then(async () => {
    const database = await getPool()
    try {
      const [[row]] = await databaseStep('database_query', () => database.query<RowDataPacket[]>({
        sql: 'SELECT CAST(Version AS CHAR) AS version FROM CATALOG_VERSION WHERE CatalogKey = ?',
        values: ['public_catalog'],
        timeout: 5000,
      }))
      if (typeof row?.version !== 'string' || !/^\d+$/.test(row.version)) throw new Error('Invalid catalog version')
      return row.version
    } catch (error) {
      expiresAt = 0
      throw error
    }
  })
  pending = result.catch(() => undefined)
  return result
}
