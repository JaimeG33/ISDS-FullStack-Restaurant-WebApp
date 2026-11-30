// Read-only schema audit. It prints DDL/metadata only, never customer/order rows
// or the database secret. Run only after the user explicitly approves the audit.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import mysql from 'mysql2/promise'
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'

const region = 'us-east-2'
const profile = process.env.AWS_PROFILE || 'isds454_burgerlab'
process.env.AWS_PROFILE = profile
const secretId = 'burgerlab/schema-auditor'
const connectionOnly = process.argv.includes('--connection-only')
const step2Preflight = process.argv.includes('--step2-preflight')
const tablesToInspect = [
  'CUSTOMER', 'CUSTOMER_ORDER', 'ORDER_ITEM_LIST', 'CUSTOMIZATION_INDEX',
  'PAYMENT', 'EMPLOYEE', 'INVENTORY_MOVEMENT',
]
const caPath = fileURLToPath(new URL('../certs/global-bundle.pem', import.meta.url))

let connection
// AWS SDK v3's default credential provider reads the named profile from
// AWS_PROFILE; `profile` is not a SecretsManagerClient configuration option.
const secrets = new SecretsManagerClient({ region })
try {
  const secret = await secrets.send(new GetSecretValueCommand({ SecretId: secretId }))
  if (typeof secret.SecretString !== 'string') throw new Error('Secret payload is unavailable')
  const db = JSON.parse(secret.SecretString)
  if (!db || typeof db !== 'object' || Array.isArray(db)) throw new Error('Secret payload is invalid')
  for (const key of ['host', 'dbname', 'username', 'password']) {
    if (typeof db[key] !== 'string' || db[key].length === 0) throw new Error(`Missing ${key}`)
  }
  const port = Number(db.port ?? 3306)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port')
  const ca = await readFile(caPath, 'utf8')
  connection = await mysql.createConnection({
    host: db.host,
    port,
    database: db.dbname,
    user: db.username,
    password: db.password,
    ssl: { ca, rejectUnauthorized: true, verifyIdentity: true },
    connectTimeout: 7000,
    supportBigNumbers: true,
    bigNumberStrings: true,
  })

  const [[server]] = await connection.query(
    'SELECT VERSION() AS serverVersion, @@lower_case_table_names AS lowerCaseTableNames, DATABASE() AS schemaName, CURRENT_USER() AS principal',
  )
  if (step2Preflight) {
    const [[definition]] = await connection.query('SHOW CREATE TABLE `CUSTOMER`')
    const [[orderDefinition]] = await connection.query('SHOW CREATE TABLE `CUSTOMER_ORDER`')
    const [grants] = await connection.query('SHOW GRANTS')
    console.log(JSON.stringify({
      server,
      customerDdl: definition['Create Table'],
      customerOrderDdl: orderDefinition['Create Table'],
      currentGrants: grants,
    }, null, 2))
  } else if (connectionOnly) {
    console.log(JSON.stringify({ connection: 'ok', server }, null, 2))
  } else {
    const [visibleTables] = await connection.query(
      "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME",
    )
    const definitions = {}
    for (const table of tablesToInspect) {
      try {
        const [rows] = await connection.query(`SHOW CREATE TABLE \`${table}\``)
        definitions[table] = { ok: true, ddl: rows[0]['Create Table'] }
      } catch (error) {
        definitions[table] = { ok: false, code: error?.code ?? 'DB_ERROR', errno: error?.errno ?? null }
      }
    }
    console.log(JSON.stringify({
      server,
      visibleTables: visibleTables.map(row => row.TABLE_NAME),
      definitions,
    }, null, 2))
  }
} catch (error) {
  // Avoid printing driver/AWS messages, connection details, or secret content.
  console.error(JSON.stringify({ ok: false, code: error?.code ?? error?.name ?? 'AUDIT_FAILED' }))
  process.exitCode = 1
} finally {
  await connection?.end().catch(() => undefined)
  secrets.destroy()
}
