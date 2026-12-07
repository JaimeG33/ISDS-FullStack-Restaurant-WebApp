import { type Directory, listAccounts, grantAccess } from './manager-accounts.js'
import {setup} from './menu-setup.js'
import {mediaRequest} from './menu-media.js'
import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { readMenu, arrange, saveProduct } from './manager-catalog.js'
import { adjustInventory, inventory, ManagerConflict, ManagerInputError } from './manager-inventory.js'

const businessDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' })
const businessOffset = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', timeZoneName: 'longOffset' })

function midnightUtc(day: string) {
  const midnight = Date.parse(day + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(midnight) ||
      new Date(midnight).toISOString().slice(0,10) !== day) throw new ManagerInputError('Enter valid dates.')
  const offset = businessOffset.formatToParts(midnight + 8 * 3600000).find(part => part.type === 'timeZoneName')?.value.slice(3) ?? '+00:00'
  return Date.parse(day + 'T00:00:00' + offset)
}

const sqlTime = (ms: number) => new Date(ms).toISOString().slice(0,19).replace('T',' ')

/** Converts an inclusive Pacific business-date range to a half-open UTC range [start, end). */
function businessRange(startDay: string, endDay: string) {
  const start = midnightUtc(startDay)
  const last = midnightUtc(endDay)
  const nextDay = new Date(Date.parse(endDay + 'T00:00:00Z') + 86400000).toISOString().slice(0,10)
  const end = midnightUtc(nextDay)
  if (last < start || end - start > 367 * 86400000) throw new ManagerInputError('Choose a date range up to one year.')
  return { start, end }
}

/** Ingredient usage report: ledger movements in the range, totaled per ingredient by movement type. */
async function inventoryUsage(connection: PoolConnection, query: string) {
  const params = new URLSearchParams(query)
  const startDay = params.get('start') ?? ''
  const endDay = params.get('end') ?? ''
  const { start, end } = businessRange(startDay, endDay)
  const [ingredients] = await connection.query<RowDataPacket[]>(`
    SELECT   i.IngredientID                                                                                  AS id,
             i.Name                                                                                          AS name,
             i.UsageUnit                                                                                     AS unit,
             COALESCE(b.QuantityOnHandUsageUnits, 0)                                                         AS balance,
             COALESCE(SUM(CASE WHEN m.MovementType = 'CheckoutConsumption' THEN -m.QuantityChangeUsageUnits END), 0) AS usedByOrders,
             COALESCE(SUM(CASE WHEN m.MovementType = 'CancellationReturn'  THEN  m.QuantityChangeUsageUnits END), 0) AS returnedByCancels,
             COALESCE(SUM(CASE WHEN m.MovementType = 'Restock'             THEN  m.QuantityChangeUsageUnits END), 0) AS restocked,
             COALESCE(SUM(CASE WHEN m.MovementType = 'Correction'          THEN  m.QuantityChangeUsageUnits END), 0) AS corrections,
             COALESCE(SUM(CASE WHEN m.MovementType NOT IN ('CheckoutConsumption','CancellationReturn','Restock','Correction')
                               THEN m.QuantityChangeUsageUnits END), 0)                                     AS other,
             COALESCE(SUM(m.QuantityChangeUsageUnits), 0)                                                    AS netChange
    FROM     INGREDIENT i
    LEFT JOIN INVENTORY b
           ON b.IngredientID = i.IngredientID
    LEFT JOIN INVENTORY_MOVEMENT m
           ON m.IngredientID = i.IngredientID
          AND m.OccurredAt  >= ?
          AND m.OccurredAt  <  ?
    WHERE    i.IsActive = 1 OR m.MovementID IS NOT NULL
    GROUP BY i.IngredientID, i.Name, i.UsageUnit, b.QuantityOnHandUsageUnits
    ORDER BY i.Name
  `, [sqlTime(start), sqlTime(end)])
  return { start: startDay, end: endDay, ingredients }
}

async function sales(connection: PoolConnection, input: Record<string, unknown>) {
  const { start, end } = businessRange(String(input.start), String(input.end))
  const [rows] = await connection.execute<RowDataPacket[]>(`
    SELECT o.OrderID AS id, DATE_FORMAT(o.OrderDate,'%Y-%m-%dT%H:%i:%sZ') AS placedAt,
      o.Stat AS status, o.SubTotal AS subtotal, o.Tax AS tax, o.Total AS total, o.IsTestOrder AS test,
      TIMESTAMPDIFF(SECOND,o.OrderDate,o.ReadyAt) AS readySeconds,
      (SELECT COALESCE(SUM(p.AmountPaid),0) FROM PAYMENT p WHERE p.OrderID=o.OrderID AND p.PaymentStatus='SimulatedApproved') AS approved,
      EXISTS(SELECT 1 FROM PAYMENT p WHERE p.OrderID=o.OrderID AND p.PaymentStatus='SimulatedApproved') AS hasApproval,
      oi.OrderItemID AS lineId, oi.ItemNameAtPurchase AS item, oi.VariantNameAtPurchase AS variant,
      oi.Quantity AS quantity, oi.TotalItemPrice AS lineTotal, ci.CustomID AS changeId,
      ci.IngredientNameAtPurchase AS ingredient, ci.QuantityDelta AS changeQty
    FROM CUSTOMER_ORDER o LEFT JOIN ORDER_ITEM_LIST oi USING (OrderID)
    LEFT JOIN CUSTOMIZATION_INDEX ci USING (OrderItemID)
    WHERE o.OrderDate >= ? AND o.OrderDate < ? AND (? OR o.IsTestOrder=0)
    ORDER BY o.OrderDate DESC,o.OrderID DESC,oi.OrderItemID,ci.CustomID
  `, [sqlTime(start),sqlTime(end),input.includeTests === true])
  const orders = new Map<number, {
    id: number; placedAt: string; day: string; status: string; test: boolean;
    subtotal: string; tax: string; total: string; approved: string; hasApproval: boolean;
    readySeconds: number | null; lines: Map<number, { item: string; variant: string; quantity: number; total: string; changes: Array<{ ingredient: string; quantity: string }> }>
  }>()
  for (const row of rows) {
    if (!orders.has(row.id)) orders.set(row.id,{
      id: row.id, placedAt: row.placedAt, day: businessDate.format(new Date(row.placedAt)), status: row.status,
      test: Number(row.test) === 1, subtotal: row.subtotal, tax: row.tax, total: row.total, approved: row.approved,
      hasApproval: Number(row.hasApproval) === 1, readySeconds: row.readySeconds === null ? null : Number(row.readySeconds), lines: new Map(),
    })
    const order = orders.get(row.id)!
    if (row.lineId == null) continue
    if (!order.lines.has(row.lineId)) order.lines.set(row.lineId,{item:row.item,variant:row.variant,quantity:row.quantity,total:row.lineTotal,changes:[]})
    if (row.changeId != null) order.lines.get(row.lineId)!.changes.push({ingredient:row.ingredient,quantity:row.changeQty})
  }
  return { orders: [...orders.values()].map(order => ({...order, lines:[...order.lines.values()]})) }
}

export async function managerRequest(connection: PoolConnection, subject: string, method: string, path: string, raw?: string, query = '', directory?: Directory) {
  const [employees] = await connection.execute<RowDataPacket[]>(
    "SELECT EmployeeID, CONCAT(FName,' ',LName) AS name, Position AS role FROM EMPLOYEE WHERE AuthSubjectID=? LIMIT 2",[subject],
  )
  const employee = employees[0]
  if (employees.length !== 1 || employee.role !== 'Manager') return [403,{ message:'Manager access is required.' }] as const
  try {
    if (method === 'GET' && path === '/api/manager/session') return [200,{ employee }] as const
    if (path === '/api/manager/accounts' && !directory) return [403, { message: 'Directory required.' }] as const
    if (directory && method === 'GET' && path === '/api/manager/accounts') return [200, await listAccounts(connection, directory)] as const
    const key=path.startsWith('/api/manager/menu/')?path.slice('/api/manager/menu/'.length):''
    if(method==='GET'&&key==='setup')return [200,await setup(connection,employee.EmployeeID)] as const
    const item=/^items\/([1-9]\d*)$/.exec(key)
    if(method==='GET'&&(item||['overview','images','ingredients'].includes(key)))return [200,await readMenu(connection,key)] as const
    if (method === 'GET' && path === '/api/manager/inventory' && new URLSearchParams(query).get('section') === 'usage')
      return [200,await inventoryUsage(connection, query)] as const
    if (method === 'GET' && path === '/api/manager/inventory') return [200,{ employee, ...(await inventory(connection, query)) }] as const
    if (method !== 'POST') return [404,{ message:'Route not found.' }] as const
    let input
    try { input = JSON.parse(raw ?? '') } catch { throw new ManagerInputError('Invalid request.') }
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ManagerInputError('Invalid request.')
    if (directory && path === '/api/manager/accounts') return [200, await grantAccess(connection, subject, input, directory)] as const
    if(key==='setup')return [200,await setup(connection,employee.EmployeeID,input)] as const
    if(key==='uploads'||key==='uploads/finalize')return [200,await mediaRequest(connection,employee.EmployeeID,key,input)] as const
    if(key==='order'||key==='categories')return [200,await arrange(connection,key,input)] as const
    if(item&&Number(item[1])===(input.product as {menuItemId?:number})?.menuItemId)return [200,await saveProduct(connection,{...input,actorEmployeeId:employee.EmployeeID})] as const
    if (path === '/api/manager/inventory') return [200,await adjustInventory(connection,employee.EmployeeID,input)] as const
    if (path === '/api/manager/sales') return [200,{ employee, ...(await sales(connection,input)) }] as const
    return [404,{ message:'Route not found.' }] as const
  } catch (error) {
    if (error instanceof ManagerInputError) return [400,{ message:error.message }] as const
    if (error instanceof ManagerConflict) return [409,{ message:error.message }] as const
    throw error
  }
}
