import { allocateCheckoutId as allocateId } from './checkout-id.js'
import { createHash, timingSafeEqual } from 'node:crypto'
import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import type { CheckoutInput, CheckoutQuote } from './checkout-quote.js'

import { consumeStock } from './checkout-stock.js'

export class CheckoutConflictError extends Error {}
export class CheckoutProfileRequiredError extends Error {}
export class CheckoutNotFoundError extends Error {}
export class CheckoutDeclinedError extends Error {}

export interface CheckoutContact { firstName: string; lastName: string; phone: string }
export interface CheckoutSubmission {
  requestId: string; guestAccessToken: string; contact: CheckoutContact;
  cart: CheckoutInput; simulation: 'SIM-APPROVE' | 'SIM-DECLINE'
}

function hash(value: string): Buffer { return createHash('sha256').update(value).digest() }
function same(a: Buffer, b: Buffer): boolean { return a.length === b.length && timingSafeEqual(a, b) }
function requestHash(input: CheckoutSubmission): Buffer {
  return hash(JSON.stringify({ contact: input.contact, cart: input.cart, simulation: input.simulation }))
}
export function validateCheckoutSubmission(value: unknown): CheckoutSubmission {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CheckoutConflictError('Checkout details are invalid.')
  const v = value as Record<string, unknown>
  const contact = v.contact as Record<string, unknown> | undefined
  if (typeof v.requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v.requestId)
    || typeof v.guestAccessToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(v.guestAccessToken)
    || !contact || typeof contact.firstName !== 'string' || typeof contact.lastName !== 'string' || typeof contact.phone !== 'string'
    || !contact.firstName.trim() || contact.firstName.trim().length > 100 || !contact.lastName.trim() || contact.lastName.trim().length > 100
    || contact.phone.trim().length > 15 || !/^[+()\d .-]{10,15}$/.test(contact.phone.trim())
    || (v.simulation !== 'SIM-APPROVE' && v.simulation !== 'SIM-DECLINE')) throw new CheckoutConflictError('Checkout details are invalid.')
  return { requestId: v.requestId, guestAccessToken: v.guestAccessToken, contact: { firstName: contact.firstName.trim(), lastName: contact.lastName.trim(), phone: contact.phone.trim() }, cart: v.cart as CheckoutInput, simulation: v.simulation }
}

interface ExistingRow extends RowDataPacket { OrderID: number; CheckoutPayloadHash: Buffer; GuestAccessHash: Buffer; Total: string; Stat: string }
async function existingOrder(connection: PoolConnection, requestId: string): Promise<ExistingRow | undefined> {
  const [rows] = await connection.execute<ExistingRow[]>('SELECT OrderID, CheckoutPayloadHash, GuestAccessHash, CAST(Total AS CHAR) AS Total, Stat FROM `CUSTOMER_ORDER` WHERE CheckoutRequestID = ? LIMIT 1', [requestId])
  return rows[0]
}
function existingResponse(existing: ExistingRow, input: CheckoutSubmission) {
  if (!same(existing.CheckoutPayloadHash, requestHash(input)) || !same(existing.GuestAccessHash, hash(input.guestAccessToken))) throw new CheckoutConflictError('This checkout request was already used for different details.')
  return { orderId: existing.OrderID, status: existing.Stat, total: existing.Total, guestAccessToken: input.guestAccessToken, simulated: true as const, repeated: true }
}
export async function recoverCheckout(connection: PoolConnection, input: CheckoutSubmission) {
  const previous = await existingOrder(connection, input.requestId)
  return previous ? existingResponse(previous, input) : null
}
/** One transaction commits the simulated approved sale and all purchase snapshots. */
export async function submitSimulatedCheckout(connection: PoolConnection, input: CheckoutSubmission, quote: CheckoutQuote, subject?: string) {
  if (input.simulation === 'SIM-DECLINE') throw new CheckoutDeclinedError('The simulated card was declined. No order was placed.')
  await connection.beginTransaction()
  try {
    const previous = await existingOrder(connection, input.requestId)
    if (previous) { await connection.rollback(); return existingResponse(previous, input) }
    const [versions] = await connection.execute<Array<RowDataPacket & { Version: string }>>('SELECT CAST(Version AS CHAR) AS Version FROM `CATALOG_VERSION` WHERE CatalogKey = ? FOR SHARE', ['public_catalog'])
    if (versions[0]?.Version !== quote.catalogVersion) throw new CheckoutConflictError('The menu changed. Review the updated quote before placing your order.')
    let customerId: number | null = null
    if (subject) {
      const [customers] = await connection.execute<Array<RowDataPacket & { CustomerID: number }>>('SELECT CustomerID FROM `CUSTOMER` WHERE AuthSubjectID = ? LIMIT 1', [subject])
      if (!customers[0]) throw new CheckoutProfileRequiredError('Complete your profile before placing an account order.')
      customerId = customers[0].CustomerID
    }
    const orderId = await allocateId(connection, 'CUSTOMER_ORDER')
    await connection.execute(
      `INSERT INTO CUSTOMER_ORDER (OrderID, CustomerID, FName, LName, Phone, OrderDate, Stat, SubTotal, Tax, Total, BasePrepSeconds, BusynessMultiplier, EstimateCalculatedAt, EstimatedReadyAt, CheckoutRequestID, CheckoutPayloadHash, GuestAccessHash)
       VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(), 'Received', ?, ?, ?, ?, 1.250, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND), ?, ?, ?)`,
      [orderId, customerId, input.contact.firstName, input.contact.lastName, input.contact.phone, quote.subtotal, quote.tax, quote.total, quote.basePrepSeconds, quote.estimatedPrepSeconds, input.requestId, requestHash(input), hash(input.guestAccessToken)],
    )
    const stockLines = []
    for (const line of quote.lines) {
      const orderItemId = await allocateId(connection, 'ORDER_ITEM_LIST')
      await connection.execute(
        `INSERT INTO ORDER_ITEM_LIST (OrderItemID, OrderID, MenuItemID, VariantID, Quantity, ItemNameAtPurchase, VariantNameAtPurchase, BasePriceAtPurchase, UnitFinalPrice, TotalItemPrice)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderItemId, orderId, line.menuItemId, line.variantId, line.quantity, line.name, line.variantName, line.basePrice, line.unitFinalPrice, line.totalItemPrice],
      )
      stockLines.push({ itemId: orderItemId, ingredients: line.inventoryUsage ?? [] })
      for (const mod of line.modifications) {
        const customId = await allocateId(connection, 'CUSTOMIZATION_INDEX')
        await connection.execute(
          `INSERT INTO CUSTOMIZATION_INDEX (CustomID, OrderItemID, IngredientID, QuantityDelta, PriceAdjAtPurchase, IngredientNameAtPurchase) VALUES (?, ?, ?, ?, ?, ?)`,
          [customId, orderItemId, mod.ingredientId, mod.quantityDelta, mod.priceAdjustment, mod.name],
        )
      }
    }
    if (process.env.ENABLE_CHECKOUT_STOCK === 'true') {
      const shortage = await consumeStock(connection, stockLines, () => allocateId(connection, 'INVENTORY_MOVEMENT'))
      if (shortage) throw new CheckoutConflictError(`${shortage} is out of stock. Review your cart.`)
      await connection.execute('UPDATE CUSTOMER_ORDER SET KitchenVisible = 1, StageDueAt = TIMESTAMPADD(SECOND, 10, UTC_TIMESTAMP(3)) WHERE OrderID = ?', [orderId])
    }
    const paymentId = await allocateId(connection, 'PAYMENT')
    await connection.execute(
      `INSERT INTO PAYMENT (PaymentID, OrderID, AmountPaid, PaymentStatus, PaymentRef, PaymentDate) VALUES (?, ?, ?, 'SimulatedApproved', ?, UTC_TIMESTAMP())`,
      [paymentId, orderId, quote.total, `SIM-${input.requestId}`],
    )
    await connection.commit()
    return { orderId, status: 'Received', total: quote.total, guestAccessToken: input.guestAccessToken, simulated: true as const, repeated: false }
  } catch (error) {
    await connection.rollback().catch(() => undefined)
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
      const previous = await existingOrder(connection, input.requestId)
      if (previous) return existingResponse(previous, input)
    }
    throw error
  }
}

export async function getActiveAccountOrders(connection: PoolConnection, subject: string) {
  const [rows] = await connection.execute<Array<RowDataPacket & {
    orderId: number; status: string; heldRemainingMs: number | null; stageDueAt: string | null
  }>>(
    `SELECT o.OrderID AS orderId, o.Stat AS status, o.HeldRemainingMs AS heldRemainingMs,
            DATE_FORMAT(o.StageDueAt, '%Y-%m-%dT%H:%i:%s.%fZ') AS stageDueAt
       FROM CUSTOMER_ORDER o JOIN CUSTOMER c ON c.CustomerID = o.CustomerID
      WHERE c.AuthSubjectID = ? AND o.KitchenVisible = 1 AND o.Stat IN ('Received', 'Preparing', 'Ready')
      ORDER BY o.OrderDate DESC, o.OrderID DESC`, [subject],
  )
  return rows.map(({ heldRemainingMs, ...order }) => ({ ...order, held: heldRemainingMs !== null }))
}

export async function getGuestReceipt(connection: PoolConnection, orderId: number, accessToken: string, subject?: string, pickUp = false) {
  if (!Number.isSafeInteger(orderId) || orderId < 1 || (!subject && !/^[A-Za-z0-9_-]{43}$/.test(accessToken))) throw new CheckoutNotFoundError()
  const [rows] = await connection.execute<Array<RowDataPacket & { OrderID: number; CustomerID: number | null; GuestAccessHash: Buffer; FName: string; LName: string; Stat: string; HeldRemainingMs: number | null; StageDueAt: string | null; SubTotal: string; Tax: string; Total: string; OrderDate: string; EstimatedReadyAt: string | null }>>(
    `SELECT OrderID, CustomerID, GuestAccessHash, FName, LName, Stat, HeldRemainingMs, DATE_FORMAT(StageDueAt, '%Y-%m-%dT%H:%i:%s.%fZ') AS StageDueAt, CAST(SubTotal AS CHAR) AS SubTotal, CAST(Tax AS CHAR) AS Tax, CAST(Total AS CHAR) AS Total, DATE_FORMAT(OrderDate, '%Y-%m-%dT%H:%i:%s') AS OrderDate, DATE_FORMAT(EstimatedReadyAt, '%Y-%m-%dT%H:%i:%s') AS EstimatedReadyAt FROM CUSTOMER_ORDER WHERE OrderID = ? LIMIT 1`, [orderId],
  )
  const order = rows[0]
  if (!order) throw new CheckoutNotFoundError()
  if (subject) {
    const [[owner]] = await connection.execute<RowDataPacket[]>(
      'SELECT CustomerID FROM CUSTOMER WHERE AuthSubjectID = ? AND CustomerID = ?', [subject, order.CustomerID],
    )
    if (!owner) throw new CheckoutNotFoundError()
  } else if (!order.GuestAccessHash || !same(order.GuestAccessHash, hash(accessToken))) {
    throw new CheckoutNotFoundError()
  }
  if (pickUp) {
    const [result] = await connection.execute(
      "UPDATE CUSTOMER_ORDER SET Stat = 'Picked up', StageDueAt = NULL WHERE OrderID = ? AND KitchenVisible = 1 AND Stat = 'Ready'",
      [orderId],
    )
    if ((result as { affectedRows: number }).affectedRows !== 1) {
      const [[current]] = await connection.execute<Array<RowDataPacket & { Stat: string }>>(
        'SELECT Stat FROM CUSTOMER_ORDER WHERE OrderID = ?', [orderId],
      )
      if (current?.Stat !== 'Picked up') throw new CheckoutConflictError('Your order must be Ready before you can confirm pickup.')
    }
    return { orderId, status: 'Picked up' }
  }
  const [items] = await connection.execute<Array<RowDataPacket & { OrderItemID: number; ItemNameAtPurchase: string; VariantNameAtPurchase: string; Quantity: number; UnitFinalPrice: string; TotalItemPrice: string }>>(
    'SELECT OrderItemID, ItemNameAtPurchase, VariantNameAtPurchase, Quantity, CAST(UnitFinalPrice AS CHAR) AS UnitFinalPrice, CAST(TotalItemPrice AS CHAR) AS TotalItemPrice FROM `ORDER_ITEM_LIST` WHERE OrderID = ? ORDER BY OrderItemID', [orderId],
  )
  const [customizations] = await connection.execute<Array<RowDataPacket & { OrderItemID: number; IngredientNameAtPurchase: string; QuantityDelta: string; PriceAdjAtPurchase: string }>>(
    `SELECT ci.OrderItemID, ci.IngredientNameAtPurchase, CAST(ci.QuantityDelta AS CHAR) AS QuantityDelta, CAST(ci.PriceAdjAtPurchase AS CHAR) AS PriceAdjAtPurchase FROM CUSTOMIZATION_INDEX AS ci JOIN ORDER_ITEM_LIST AS oi ON oi.OrderItemID = ci.OrderItemID WHERE oi.OrderID = ? ORDER BY ci.CustomID`, [orderId],
  )
  return { orderId: order.OrderID, firstName: order.FName, lastName: order.LName, status: order.Stat, held: order.HeldRemainingMs !== null, stageDueAt: order.StageDueAt, subtotal: order.SubTotal, tax: order.Tax, total: order.Total, orderDate: order.OrderDate, estimatedReadyAt: order.EstimatedReadyAt, items: items.map(item => ({ orderItemId: item.OrderItemID, name: item.ItemNameAtPurchase, variant: item.VariantNameAtPurchase, quantity: item.Quantity, unitFinalPrice: item.UnitFinalPrice, totalItemPrice: item.TotalItemPrice, customizations: customizations.filter(mod => mod.OrderItemID === item.OrderItemID).map(mod => ({ name: mod.IngredientNameAtPurchase, quantityDelta: mod.QuantityDelta, priceAdjustment: mod.PriceAdjAtPurchase })) })), simulated: true as const }
}
