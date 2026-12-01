import { readFile } from 'node:fs/promises'
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'
import mysql from 'mysql2/promise'

const secret = await new SecretsManagerClient({ region: 'us-east-2' }).send(new GetSecretValueCommand({ SecretId: 'burgerlab/checkout-writer' }))
const db = JSON.parse(secret.SecretString ?? '{}')
if (db.host !== 'isds454-burgerlab-db.c1ymsmsy6iw2.us-east-2.rds.amazonaws.com' || Number(db.port) !== 3306 || db.dbname !== 'TheBurgerLab' || db.username !== 'burgerlab_checkout_writer' || typeof db.password !== 'string' || !db.password) throw new Error('Checkout secret metadata does not match the intended database login')
const ca = await readFile('backend/certs/global-bundle.pem', 'utf8')
const connection = await mysql.createConnection({ host: db.host, port: Number(db.port), user: db.username, password: db.password, ssl: { ca, rejectUnauthorized: true, verifyIdentity: true }, connectTimeout: 5000 })
try {
  const [[identity]] = await connection.query('SELECT CURRENT_USER() AS principal')
  const [initialGrants] = await connection.query('SHOW GRANTS')
  console.log(JSON.stringify({ principal: identity.principal, grants: initialGrants.map(row => Object.values(row)[0]) }, null, 2))
  await connection.changeUser({ database: db.dbname })
  const [[schema]] = await connection.query('SELECT DATABASE() AS db')
  const [columns] = await connection.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'CUSTOMER_ORDER' AND COLUMN_NAME IN ('CheckoutRequestID','CheckoutPayloadHash','GuestAccessHash') ORDER BY COLUMN_NAME")
  const [allocator] = await connection.query('SELECT IDKind, LastID FROM CHECKOUT_ID_ALLOCATOR ORDER BY IDKind')
  const [grants] = await connection.query('SHOW GRANTS')
  const [orderProbe] = await connection.query('SELECT OrderID, CheckoutRequestID, CheckoutPayloadHash, GuestAccessHash, Total, Stat, FName, LName, SubTotal, Tax, OrderDate, EstimatedReadyAt FROM CUSTOMER_ORDER WHERE 1 = 0')
  const [itemProbe] = await connection.query('SELECT OrderID, OrderItemID, ItemNameAtPurchase, VariantNameAtPurchase, Quantity, UnitFinalPrice, TotalItemPrice FROM ORDER_ITEM_LIST WHERE 1 = 0')
  const [modProbe] = await connection.query('SELECT OrderItemID, CustomID, IngredientNameAtPurchase, QuantityDelta, PriceAdjAtPurchase FROM CUSTOMIZATION_INDEX WHERE 1 = 0')
  const [versionProbe] = await connection.query("SELECT CatalogKey, Version FROM CATALOG_VERSION WHERE CatalogKey = 'public_catalog'")
  console.log(JSON.stringify({ principal: identity.principal, database: schema.db, checkoutColumns: columns.map(row => row.COLUMN_NAME), allocator, grantCount: grants.length, readProbes: { orderRows: orderProbe.length, itemRows: itemProbe.length, customizationRows: modProbe.length, catalogVersionRows: versionProbe.length } }, null, 2))
} finally { await connection.end() }
