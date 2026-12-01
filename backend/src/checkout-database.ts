import { readFile } from 'node:fs/promises'
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'
import { createPool, type Pool, type PoolConnection } from 'mysql2/promise'

const secrets = new SecretsManagerClient({ maxAttempts: 2, requestHandler: { connectionTimeout: 2000, requestTimeout: 3000 } })
function connectionFor(secretVariable: string) {
  let pool: Pool | undefined
  let expiresAt = 0
  function required(value: unknown): string { if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid checkout database configuration'); return value }

  return async function getConnection(): Promise<PoolConnection> {
    if (!pool || Date.now() >= expiresAt) {
      await pool?.end()
      pool = undefined
      const arn = required(process.env[secretVariable])
      const result = await secrets.send(new GetSecretValueCommand({ SecretId: arn }))
      const config = JSON.parse(required(result.SecretString)) as Record<string, unknown>
      const port = Number(config.port ?? 3306)
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid checkout database port')
      const ca = await readFile(process.env.DB_SSL_CA_PATH ?? 'certs/global-bundle.pem', 'utf8')
      pool = createPool({ host: required(config.host), port, database: required(config.dbname), user: required(config.username), password: required(config.password), ssl: { ca, rejectUnauthorized: true, verifyIdentity: true }, connectTimeout: 5000, connectionLimit: 2, waitForConnections: true, queueLimit: 4, enableKeepAlive: true, supportBigNumbers: true, bigNumberStrings: true })
      expiresAt = Date.now() + 5 * 60 * 1000
    }
    return pool.getConnection()
  }
}

export const getCheckoutConnection = connectionFor("CHECKOUT_DB_SECRET_ARN")
export const getKitchenConnection = connectionFor("KITCHEN_DB_SECRET_ARN")
