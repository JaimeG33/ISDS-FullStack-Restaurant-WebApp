// Read-only connection and privilege check. Never prints secrets or customer rows.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import mysql from 'mysql2/promise'
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'

process.env.AWS_PROFILE ||= 'isds454_burgerlab'
const secrets = new SecretsManagerClient({ region: 'us-east-2' })
let connection
try {
  const result = await secrets.send(new GetSecretValueCommand({ SecretId: 'burgerlab/account-operations' }))
  const db = JSON.parse(result.SecretString)
  const ca = await readFile(fileURLToPath(new URL('../certs/global-bundle.pem', import.meta.url)), 'utf8')
  connection = await mysql.createConnection({
    host: db.host,
    port: Number(db.port ?? 3306),
    database: db.dbname,
    user: db.username,
    password: db.password,
    ssl: { ca, rejectUnauthorized: true, verifyIdentity: true },
    connectTimeout: 7000,
  })
  const [[identity]] = await connection.query('SELECT DATABASE() AS schemaName, CURRENT_USER() AS principal')
  const [grants] = await connection.query('SHOW GRANTS')
  const grantText = grants.map(row => Object.values(row)[0]).join('\n')
  const checks = {
    customer: ['SELECT (`AuthSubjectID`, `CustomerID`, `FName`, `LName`, `Phone`)', 'INSERT (`AuthSubjectID`, `FName`, `LName`, `Phone`)', 'UPDATE (`FName`, `LName`, `Phone`)'],
    customerOrder: ['SELECT (`CustomerID`, `EstimatedReadyAt`, `OrderDate`, `OrderID`, `Stat`, `SubTotal`, `Tax`, `Total`)'],
    orderItems: ['SELECT (`ItemNameAtPurchase`, `OrderID`, `OrderItemID`, `Quantity`, `TotalItemPrice`, `UnitFinalPrice`, `VariantNameAtPurchase`)'],
    customizations: ['SELECT (`CustomID`, `IngredientNameAtPurchase`, `OrderItemID`, `PriceAdjAtPurchase`, `QuantityDelta`)'],
  }
  const grantsMatch = Object.fromEntries(Object.entries(checks).map(([key, fragments]) => [key, fragments.every(fragment => grantText.includes(fragment))]))
  await connection.query('SELECT `FName`, `LName`, `Phone` FROM `CUSTOMER` LIMIT 0')
  await connection.query('SELECT `OrderID`, `CustomerID`, `Total` FROM `CUSTOMER_ORDER` LIMIT 0')
  await connection.query('SELECT `OrderID`, `OrderItemID`, `Quantity` FROM `ORDER_ITEM_LIST` LIMIT 0')
  await connection.query('SELECT `OrderItemID`, `CustomID` FROM `CUSTOMIZATION_INDEX` LIMIT 0')
  console.log(JSON.stringify({ connection: 'ok', identity, readQueries: 'ok', grantsMatch }))
  if (Object.values(grantsMatch).some(value => !value)) process.exitCode = 1
} catch (error) {
  console.error(JSON.stringify({ connection: 'failed', code: error?.code ?? error?.name ?? 'DB_CHECK_FAILED' }))
  process.exitCode = 1
} finally {
  await connection?.end().catch(() => undefined)
  secrets.destroy()
}
