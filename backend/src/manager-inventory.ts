import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { allocateCheckoutId } from './checkout-id.js'

export class ManagerInputError extends Error {}
export class ManagerConflict extends Error {}

export async function inventory(connection: PoolConnection) {
  const [ingredients] = await connection.query<RowDataPacket[]>(`
    SELECT i.IngredientID AS id, i.Name AS name, i.UsageUnit AS usageUnit, i.PurchaseUnit AS purchaseUnit,
      i.UsageUnitsPerPurchase AS conversion, COALESCE(b.QuantityOnHandUsageUnits, 0) AS balance
    FROM INGREDIENT i LEFT JOIN INVENTORY b USING (IngredientID) ORDER BY i.Name
  `)
  const [movements] = await connection.query<RowDataPacket[]>(`
    SELECT m.MovementID AS id, i.Name AS ingredient, i.UsageUnit AS unit, m.QuantityChangeUsageUnits AS quantity,
      m.MovementType AS type, m.AdjustmentReason AS reason, DATE_FORMAT(m.OccurredAt,'%Y-%m-%dT%H:%i:%sZ') AS at,
      CONCAT(e.FName,' ',e.LName) AS employee, oi.OrderID AS orderId
    FROM INVENTORY_MOVEMENT m JOIN INGREDIENT i USING (IngredientID)
    LEFT JOIN EMPLOYEE e USING (EmployeeID) LEFT JOIN ORDER_ITEM_LIST oi USING (OrderItemID)
    ORDER BY m.MovementID DESC LIMIT 100
  `)
  return { ingredients, movements }
}

export async function adjustInventory(connection: PoolConnection, employeeId: number, body: Record<string, unknown>) {
  const { ingredientId, requestId, quantity, type } = body
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  if (typeof ingredientId !== 'number' || !Number.isSafeInteger(ingredientId) || Number(ingredientId) <= 0 ||
      typeof requestId !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId) ||
      typeof quantity !== 'string' || !/^-?\d{1,9}(\.\d{1,3})?$/.test(quantity) || !Number(quantity) ||
      (type !== 'Restock' && type !== 'Correction') || (type === 'Restock' && Number(quantity) < 0) ||
      reason.length > 255 || (type === 'Correction' && !reason)) throw new ManagerInputError('Enter a valid quantity and a reason for corrections.')

  await connection.beginTransaction()
  try {
    const [[ingredient]] = await connection.execute<RowDataPacket[]>(`
      SELECT CAST(ROUND(CAST(? AS DECIMAL(12,3)) *
        CASE WHEN ? = 'Restock' THEN UsageUnitsPerPurchase ELSE 1 END, 3) AS CHAR) AS delta
      FROM INGREDIENT WHERE IngredientID = ?
    `, [quantity, type, ingredientId])
    if (!ingredient || !Number(ingredient.delta) || Math.abs(Number(ingredient.delta)) >= 1e9)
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
      await connection.rollback()
      return { movementId: previous.MovementID }
    }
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
    await connection.commit()
    return { movementId }
  } catch (error) {
    await connection.rollback()
    throw error
  }
}
