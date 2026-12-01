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
