import { allocateCheckoutId } from './checkout-id.js'
import type { PoolConnection, RowDataPacket } from 'mysql2/promise'

export async function consumeStock(
  connection: PoolConnection,
  lines: Array<{ itemId: number; ingredients: Array<{ ingredientId: number; mills: number }> }>,
  allocate: () => Promise<number>,
) {
  const totals = new Map<number, number>()
  for (const line of lines) {
    for (const ingredient of line.ingredients) {
      totals.set(ingredient.ingredientId, (totals.get(ingredient.ingredientId) ?? 0) + ingredient.mills)
    }
  }
  for (const [id, mills] of [...totals].sort(([a], [b]) => a - b)) {
    const quantity = (mills / 1000).toFixed(3)
    const [result] = await connection.execute(
      'UPDATE INVENTORY SET QuantityOnHandUsageUnits = QuantityOnHandUsageUnits - ?, LastUpdatedAt = UTC_TIMESTAMP() WHERE IngredientID = ? AND QuantityOnHandUsageUnits >= ?',
      [quantity, id, quantity],
    )
    if ((result as { affectedRows: number }).affectedRows !== 1) {
      const [[ingredient]] = await connection.execute<Array<RowDataPacket & { Name: string }>>(
        'SELECT Name FROM INGREDIENT WHERE IngredientID = ?', [id],
      )
      return ingredient?.Name ?? 'A required ingredient'
    }
  }
  for (const line of lines) {
    for (const { ingredientId, mills } of line.ingredients) {
      await connection.execute(
        "INSERT INTO INVENTORY_MOVEMENT (MovementID, IngredientID, OrderItemID, QuantityChangeUsageUnits, MovementType, OccurredAt) VALUES (?, ?, ?, ?, 'CheckoutConsumption', UTC_TIMESTAMP())",
        [await allocate(), ingredientId, line.itemId, (-mills / 1000).toFixed(3)],
      )
    }
  }
  return null
}

export async function restoreUnpreparedStock(connection: PoolConnection, orderId: string, employeeId: number) {
  const [movements] = await connection.execute<Array<RowDataPacket & {
    IngredientID: number; OrderItemID: number; Quantity: string
  }>>(
    `SELECT m.IngredientID, m.OrderItemID, -m.QuantityChangeUsageUnits AS Quantity
     FROM INVENTORY_MOVEMENT m JOIN ORDER_ITEM_LIST oi ON oi.OrderItemID = m.OrderItemID
     WHERE oi.OrderID = ? AND m.MovementType = 'CheckoutConsumption'
     ORDER BY m.IngredientID, m.OrderItemID`, [orderId],
  )
  for (const movement of movements) {
    const [result] = await connection.execute(
      'UPDATE INVENTORY SET QuantityOnHandUsageUnits = QuantityOnHandUsageUnits + ?, LastUpdatedAt = UTC_TIMESTAMP() WHERE IngredientID = ?',
      [movement.Quantity, movement.IngredientID],
    )
    if ((result as { affectedRows: number }).affectedRows !== 1) throw new Error('Missing inventory balance for cancellation')
  }
  for (const movement of movements) {
    await connection.execute(
      "INSERT INTO INVENTORY_MOVEMENT (MovementID, IngredientID, OrderItemID, EmployeeID, QuantityChangeUsageUnits, MovementType, OccurredAt) VALUES (?, ?, ?, ?, ?, 'CancellationReturn', UTC_TIMESTAMP())",
      [await allocateCheckoutId(connection, 'INVENTORY_MOVEMENT'), movement.IngredientID, movement.OrderItemID, employeeId, movement.Quantity],
    )
  }
}
