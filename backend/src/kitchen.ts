import type { PoolConnection, RowDataPacket } from 'mysql2/promise'

const nextStatus = new Map([
  ['Received', 'Preparing'],
  ['Preparing', 'Ready'],
  ['Ready', 'Picked up'],
])

export async function kitchenRequest(connection: PoolConnection, subject: string, method: string, path: string, body?: string) {
  const [employees] = await connection.execute<Array<RowDataPacket & { EmployeeID: number; name: string; role: string }>>(
    "SELECT EmployeeID, CONCAT(FName, ' ', LName) AS name, Position AS role FROM EMPLOYEE WHERE BINARY AuthSubjectID = ? LIMIT 2",
    [subject],
  )
  const [employee] = employees
  if (employees.length !== 1 || !['Cook', 'Manager'].includes(employee.role)) {
    return [403, { message: 'Kitchen access requires an authorized employee account.' }] as const
  }
  if (method === 'GET' && path === '/api/staff/orders') {
    const [orders] = await connection.query<RowDataPacket[]>(`
      SELECT OrderID AS id, FName AS firstName, Stat AS status,
        DATE_FORMAT(OrderDate, '%Y-%m-%dT%H:%i:%sZ') AS placedAt,
        DATE_FORMAT(EstimatedReadyAt, '%Y-%m-%dT%H:%i:%sZ') AS estimatedReadyAt
      FROM CUSTOMER_ORDER WHERE KitchenVisible = 1 AND Stat IN ('Received', 'Preparing', 'Ready')
      ORDER BY OrderDate, OrderID
    `)
    if (!orders.length) return [200, { employee, orders: [] }] as const
    const ids = orders.map(order => order.id)
    const [items] = await connection.execute<RowDataPacket[]>(`
      SELECT oi.OrderID AS orderId, oi.OrderItemID AS id, oi.Quantity AS quantity,
        oi.ItemNameAtPurchase AS name, oi.VariantNameAtPurchase AS variant,
        ci.CustomID AS modId, ci.IngredientNameAtPurchase AS modName, ci.QuantityDelta AS delta
      FROM ORDER_ITEM_LIST oi LEFT JOIN CUSTOMIZATION_INDEX ci ON ci.OrderItemID = oi.OrderItemID
      WHERE oi.OrderID IN (${ids.map(() => '?').join(',')})
      ORDER BY oi.OrderItemID, ci.CustomID
    `, ids)
    return [200, { employee, orders: orders.map(order => ({ ...order, items: items.filter(item => item.orderId === order.id) })) }] as const
  }

  const match = /^\/api\/staff\/orders\/(\d+)\/transition$/.exec(path)
  if (!match || method !== 'POST') return [404, { message: 'Route not found.' }] as const
  let input
  try { input = JSON.parse(body ?? '') } catch { return [400, { message: 'Invalid transition.' }] as const }
  if (!input || !nextStatus.has(input.expected) || nextStatus.get(input.expected) !== input.next) {
    return [400, { message: 'Invalid transition.' }] as const
  }
  await connection.beginTransaction()
  try {
    const [[order]] = await connection.execute<Array<RowDataPacket & { Stat: string }>>(
      'SELECT Stat FROM CUSTOMER_ORDER WHERE OrderID = ? AND KitchenVisible = 1 FOR UPDATE', [match[1]],
    )
    if (!order || order.Stat !== input.expected) {
      await connection.rollback()
      if (!order) return [404, { message: 'Ticket not found.' }] as const
      if (order.Stat === input.next) return [200, { status: order.Stat }] as const
      return [409, { status: order.Stat, message: 'The ticket changed. Check the current status.' }] as const
    }
    await connection.execute('UPDATE CUSTOMER_ORDER SET Stat = ? WHERE OrderID = ?', [input.next, match[1]])
    await connection.execute(
      'INSERT INTO KITCHEN_ORDER_TRANSITION (OrderID, EmployeeID, StatusAtTransition, OccurredAt) VALUES (?, ?, ?, UTC_TIMESTAMP())',
      [match[1], employee.EmployeeID, input.next],
    )
    await connection.commit()
    return [200, { status: input.next }] as const
  } catch (error) {
    await connection.rollback()
    throw error
  }
}
