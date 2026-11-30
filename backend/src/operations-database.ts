import { readFile } from 'node:fs/promises'
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'
import { createPool, type Pool, type PoolConnection } from 'mysql2/promise'

const secrets = new SecretsManagerClient({
  maxAttempts: 2,
  requestHandler: { connectionTimeout: 2000, requestTimeout: 3000 },
})
let pool: Pool | undefined
let expiresAt = 0

function required(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`Invalid operations database configuration: ${field}`)
  return value
}

/** Separate credentials and pool from the anonymous read-only catalog Lambda. */
export async function getOperationsConnection(): Promise<PoolConnection> {
  if (!pool || Date.now() >= expiresAt) {
    await pool?.end()
    pool = undefined
    const arn = required(process.env.DB_SECRET_ARN, 'DB_SECRET_ARN')
    const secret = await secrets.send(new GetSecretValueCommand({ SecretId: arn }))
    const config = JSON.parse(required(secret.SecretString, 'SecretString')) as Record<string, unknown>
    const port = Number(config.port ?? 3306)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid operations database configuration: port')
    const ca = await readFile(process.env.DB_SSL_CA_PATH ?? 'certs/global-bundle.pem', 'utf8')
    pool = createPool({
      host: required(config.host, 'host'),
      port,
      database: required(config.dbname, 'dbname'),
      user: required(config.username, 'username'),
      password: required(config.password, 'password'),
      ssl: { ca, rejectUnauthorized: true, verifyIdentity: true },
      connectTimeout: 5000,
      connectionLimit: 2,
      waitForConnections: true,
      queueLimit: 4,
      enableKeepAlive: true,
      supportBigNumbers: true,
      bigNumberStrings: true,
    })
    expiresAt = Date.now() + 5 * 60 * 1000
  }
  return pool.getConnection()
}

export async function closeOperationsDatabase() {
  await pool?.end()
  pool = undefined
  expiresAt = 0
}
