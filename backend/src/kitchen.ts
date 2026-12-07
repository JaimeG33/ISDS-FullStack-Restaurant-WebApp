import { restoreUnpreparedStock } from './checkout-stock.js'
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
    const [orders] = await connection.query<Array<RowDataPacket & { id: number; heldRemainingMs: number | null }>>(`
      SELECT OrderID AS id, FName AS firstName, Stat AS status,
        DATE_FORMAT(OrderDate, '%Y-%m-%dT%H:%i:%sZ') AS placedAt,
        HeldRemainingMs AS heldRemainingMs,
        DATE_FORMAT(StageDueAt, '%Y-%m-%dT%H:%i:%s.%fZ') AS stageDueAt,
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
    return [200, { employee, orders: orders.map(({ heldRemainingMs, ...order }) => ({ ...order, held: heldRemainingMs !== null, items: items.filter(item => item.orderId === order.id) })) }] as const
  }

  const match = /^\/api\/staff\/orders\/(\d+)\/transition$/.exec(path)
  if (!match || method !== 'POST') return [404, { message: 'Route not found.' }] as const
  let input
  try { input = JSON.parse(body ?? '') } catch { return [400, { message: 'Invalid transition.' }] as const }
  const active = ['Received', 'Preparing', 'Ready']
  const action = input?.action ?? 'advance'
  const timed = ['Received', 'Preparing'].includes(input?.expected)
  const valid = active.includes(input?.expected) &&
    (action === 'cancel' || timed && (action === 'hold' || action === 'resume') ||
      action === 'advance' && nextStatus.get(input.expected) === input.next)
  if (!valid) return [400, { message: 'Invalid transition.' }] as const
  await connection.beginTransaction()
  try {
    const [[order]] = await connection.execute<Array<RowDataPacket & { Stat: string; HeldRemainingMs: number | null }>>(
      'SELECT Stat, HeldRemainingMs FROM CUSTOMER_ORDER WHERE OrderID = ? AND KitchenVisible = 1 FOR UPDATE', [match[1]],
    )
    if (!order || order.Stat !== input.expected) {
      await connection.rollback()
      if (!order) return [404, { message: 'Ticket not found.' }] as const
      if (action === 'advance' && order.Stat === input.next || action === 'cancel' && order.Stat === 'Cancelled') {
        return [200, { status: order.Stat }] as const
      }
      return [409, { status: order.Stat, message: 'The ticket changed. Check the current status.' }] as const
    }

    const held = order.HeldRemainingMs !== null
    if (action === 'hold' || action === 'resume') {
      if (action === 'hold' && !held) {
        await connection.execute(
          `UPDATE CUSTOMER_ORDER SET HeldRemainingMs = GREATEST(0, CEIL(TIMESTAMPDIFF(MICROSECOND, UTC_TIMESTAMP(3),
            COALESCE(StageDueAt, CASE Stat WHEN 'Received' THEN TIMESTAMPADD(SECOND, 10, OrderDate)
              ELSE EstimatedReadyAt END, UTC_TIMESTAMP(3))) / 1000)), StageDueAt = NULL WHERE OrderID = ?`, [match[1]],
        )
      } else if (action === 'resume' && held) {
        await connection.execute(
          'UPDATE CUSTOMER_ORDER SET StageDueAt = TIMESTAMPADD(MICROSECOND, HeldRemainingMs * 1000, UTC_TIMESTAMP(3)), HeldRemainingMs = NULL WHERE OrderID = ?', [match[1]],
        )
      }
      await connection.commit()
      return [200, { status: order.Stat, held: action === 'hold' }] as const
    }

    const status = action === 'cancel' ? 'Cancelled' : input.next
    if (status === 'Cancelled' && order.Stat === 'Received') {
      await restoreUnpreparedStock(connection, match[1], employee.EmployeeID)
    }
    await connection.execute(
      `UPDATE CUSTOMER_ORDER SET Stat = ?, HeldRemainingMs = NULL, ReadyAt = CASE WHEN ? = 'Ready' THEN COALESCE(ReadyAt, UTC_TIMESTAMP(3)) ELSE ReadyAt END,
       StageDueAt = CASE WHEN ? = 'Preparing' THEN TIMESTAMPADD(SECOND,
         GREATEST(0, COALESCE(TIMESTAMPDIFF(SECOND, EstimateCalculatedAt, EstimatedReadyAt), 0)), UTC_TIMESTAMP(3))
       ELSE NULL END WHERE OrderID = ?`, [status, status, status, match[1]],
    )
    await connection.execute(
      'INSERT INTO KITCHEN_ORDER_TRANSITION (OrderID, EmployeeID, StatusAtTransition, OccurredAt) VALUES (?, ?, ?, UTC_TIMESTAMP())',
      [match[1], employee.EmployeeID, status],
    )
    await connection.commit()
    return [200, { status }] as const
  } catch (error) {
    await connection.rollback()
    throw error
  }
}
