import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { allocateCheckoutId } from './checkout-id.js'

export class ManagerInputError extends Error {}
export class ManagerConflict extends Error {}

export async function inventory(connection: PoolConnection, query = '') {
  const params = new URLSearchParams(query)
  const section = params.get('section') ?? 'all'
  if (!['all', 'balances', 'movements'].includes(section)) throw new ManagerInputError('Invalid inventory section.')
  const page = Number(params.get('page') ?? 1)
  const pageSize = Number(params.get('pageSize') ?? 25)
  const sort = params.get('sort') ?? 'date'
  const direction = params.get('direction') ?? 'desc'
  const method = params.get('method') ?? 'all'
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000 || ![10,25,50,100].includes(pageSize) ||
      !['date','name','method'].includes(sort) || !['asc','desc'].includes(direction) ||
      !['all','customer','employee','system'].includes(method)) throw new ManagerInputError('Invalid movement listing options.')
  const methodSql = "CASE WHEN m.OrderItemID IS NOT NULL THEN 'customer' WHEN m.EmployeeID IS NOT NULL THEN 'employee' ELSE 'system' END"
  const where = method === 'all' ? '' : `WHERE ${methodSql} = ?`
  const values = method === 'all' ? [] : [method]
  const [[count]] = section === 'balances' ? [[{ total: 0 }]] : await connection.query<RowDataPacket[]>(`SELECT COUNT(*) total FROM INVENTORY_MOVEMENT m ${where}`, values)
  const total = Number(count.total)
  const currentPage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)))
  const order = sort === 'name' ? 'i.Name' : sort === 'method' ? methodSql : 'm.OccurredAt'
  const [ingredients] = section === 'movements' ? [[]] : await connection.query<RowDataPacket[]>(`
    SELECT i.IngredientID AS id, i.Name AS name, i.UsageUnit AS usageUnit, i.PurchaseUnit AS purchaseUnit,
      i.UsageUnitsPerPurchase AS conversion, COALESCE(b.QuantityOnHandUsageUnits, 0) AS balance
    FROM INGREDIENT i LEFT JOIN INVENTORY b USING (IngredientID) WHERE i.IsActive=1 ORDER BY i.Name
  `)
  if (section === 'balances') return { ingredients }
  const [movements] = await connection.query<RowDataPacket[]>(`
    SELECT m.MovementID AS id, i.Name AS ingredient, i.UsageUnit AS unit, m.QuantityChangeUsageUnits AS quantity,
      m.MovementType AS type, m.AdjustmentReason AS reason, DATE_FORMAT(m.OccurredAt,'%Y-%m-%dT%H:%i:%sZ') AS at,
      CONCAT(e.FName,' ',e.LName) AS employee, oi.OrderID AS orderId
    FROM INVENTORY_MOVEMENT m JOIN INGREDIENT i USING (IngredientID)
    LEFT JOIN EMPLOYEE e USING (EmployeeID) LEFT JOIN ORDER_ITEM_LIST oi USING (OrderItemID)
    ${where} ORDER BY ${order} ${direction}, m.MovementID ${direction} LIMIT ? OFFSET ?
  `, [...values, pageSize, (currentPage - 1) * pageSize])
  return { ...(section === 'all' ? { ingredients } : {}), movements, pagination: { page: currentPage, pageSize, total } }
}

async function adjustmentResult(connection: PoolConnection, ingredientId: number, movementId: number) {
  const [[row]] = await connection.query<RowDataPacket[]>(`
    SELECT i.IngredientID AS ingredientId, i.Name AS name, i.UsageUnit AS usageUnit, i.PurchaseUnit AS purchaseUnit,
      i.UsageUnitsPerPurchase AS conversion, b.QuantityOnHandUsageUnits AS balance,
      m.MovementID AS movementId, m.QuantityChangeUsageUnits AS quantity, m.MovementType AS type,
      m.AdjustmentReason AS reason, DATE_FORMAT(m.OccurredAt,'%Y-%m-%dT%H:%i:%sZ') AS at,
      CONCAT(e.FName,' ',e.LName) AS employee, oi.OrderID AS orderId
    FROM INVENTORY_MOVEMENT m JOIN INGREDIENT i USING (IngredientID) JOIN INVENTORY b USING (IngredientID)
    LEFT JOIN EMPLOYEE e USING (EmployeeID) LEFT JOIN ORDER_ITEM_LIST oi USING (OrderItemID)
    WHERE m.MovementID = ? AND i.IngredientID = ?
  `, [movementId, ingredientId])
  if (!row) throw new Error('Missing saved inventory adjustment')
  return {
    movementId,
    ingredient: { id: row.ingredientId, name: row.name, usageUnit: row.usageUnit, purchaseUnit: row.purchaseUnit, conversion: row.conversion, balance: row.balance },
    movement: { id: row.movementId, ingredient: row.name, unit: row.usageUnit, quantity: row.quantity, type: row.type, reason: row.reason, at: row.at, employee: row.employee, orderId: row.orderId },
  }
}

export async function adjustInventory(connection: PoolConnection, employeeId: number, body: Record<string, unknown>) {
  const { ingredientId, requestId, quantity, type } = body
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  if (typeof ingredientId !== 'number' || !Number.isSafeInteger(ingredientId) || Number(ingredientId) <= 0 ||
      typeof requestId !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId) ||
      typeof quantity !== 'string' || !/^-?\d{1,9}(\.\d{1,3})?$/.test(quantity) || Number(quantity) < 0 || (type === 'Restock' && !Number(quantity)) ||
      (type !== 'Restock' && type !== 'Correction') ||
      (type === 'Correction' && (typeof body.expectedBalance !== 'string' || !/^\d{1,9}(\.\d{1,3})?$/.test(body.expectedBalance))) ||
      reason.length > 255 || (type === 'Correction' && !reason)) throw new ManagerInputError('Enter a valid quantity and a reason for corrections.')

  await connection.beginTransaction()
  try {
    const [[ingredient]] = await connection.execute<RowDataPacket[]>(`
      SELECT CAST(ROUND(CAST(? AS DECIMAL(12,3)) *
        CASE WHEN ? = 'Restock' THEN UsageUnitsPerPurchase ELSE 1 END -
        CASE WHEN ? = 'Correction' THEN CAST(? AS DECIMAL(12,3)) ELSE 0 END, 3) AS CHAR) AS delta
      FROM INGREDIENT WHERE IsActive=1 AND IngredientID = ?
    `, [quantity, type, type, String(body.expectedBalance ?? '0'), ingredientId])
    if (!ingredient || (type === 'Restock' && !Number(ingredient.delta)) || Math.abs(Number(ingredient.delta)) >= 1e9)
      throw new ManagerInputError('The adjustment is outside the supported quantity range.')
    await connection.execute(
      'INSERT INTO INVENTORY (IngredientID, QuantityOnHandUsageUnits, LastUpdatedAt) VALUES (?,0,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE IngredientID = IngredientID',
      [ingredientId],
    )
    const [[previous]] = await connection.execute<RowDataPacket[]>(`
      SELECT MovementID, EmployeeID, IngredientID, MovementType, AdjustmentReason, QuantityChangeUsageUnits
      FROM INVENTORY_MOVEMENT WHERE RequestID = ? FOR UPDATE
    `, [requestId])
    if (previous) {
      if (previous.EmployeeID !== employeeId || previous.IngredientID !== ingredientId || previous.MovementType !== type ||
          previous.AdjustmentReason !== (reason || null) || Number(previous.QuantityChangeUsageUnits) !== Number(ingredient.delta))
        throw new ManagerConflict('This request was already used for a different adjustment.')
      const result = await adjustmentResult(connection, ingredientId, previous.MovementID)
      await connection.rollback()
      return result
    }
    const [[balance]] = await connection.execute<RowDataPacket[]>(
      'SELECT QuantityOnHandUsageUnits AS balance FROM INVENTORY WHERE IngredientID = ? FOR UPDATE', [ingredientId],
    )
    if (type === 'Correction' && Number(balance.balance) !== Number(body.expectedBalance))
      throw new ManagerConflict('Stock changed since you loaded it. Refresh the balances before setting a correction.')
    const [result] = await connection.execute(
      'UPDATE INVENTORY SET QuantityOnHandUsageUnits = QuantityOnHandUsageUnits + ?, LastUpdatedAt = UTC_TIMESTAMP() WHERE IngredientID = ? AND QuantityOnHandUsageUnits + ? BETWEEN 0 AND 999999999.999',
      [ingredient.delta, ingredientId, ingredient.delta],
    )
    if ((result as { affectedRows: number }).affectedRows !== 1) throw new ManagerConflict('The resulting balance is outside the supported range.')
    const movementId = await allocateCheckoutId(connection, 'INVENTORY_MOVEMENT')
    await connection.execute(`
      INSERT INTO INVENTORY_MOVEMENT (MovementID, IngredientID, EmployeeID, QuantityChangeUsageUnits, MovementType, OccurredAt, AdjustmentReason, RequestID)
      VALUES (?,?,?,?,?,UTC_TIMESTAMP(),?,?)
    `, [movementId, ingredientId, employeeId, ingredient.delta, type, reason || null, requestId])
    const response = await adjustmentResult(connection, ingredientId, movementId)
    await connection.commit()
    return response
  } catch (error) {
    await connection.rollback()
    throw error
  }
}
