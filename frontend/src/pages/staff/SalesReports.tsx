import { useEffect, useState } from 'react'
import type { ManagerRequest } from './ManagerWorkspace'
import type { Sale } from './ManagerSales'
import { downloadCsv } from '../../lib/csv'

const cents = (value: string) => Math.round(Number(value) * 100)
const money = (value: number) => (value / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const fixed = (value: number) => (value / 100).toFixed(2)
const fulfilled = (order: Sale) => order.status === 'Picked up' && order.hasApproval
const openStatuses = ['Received', 'Preparing', 'Ready']
const pacificHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' })
const zonedDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' })
const dayOffset = (day: string, offset: number) => new Date(Date.parse(day + 'T00:00Z') + offset * 86400000).toISOString().slice(0, 10)
const hourLabel = (hour: number) => `${hour % 12 || 12}:00 ${hour < 12 ? 'AM' : 'PM'}`
const percent = (part: number, whole: number) => whole ? (part / whole * 100).toFixed(1) + '%' : '—'

function age(minutes: number) {
  if (minutes < 60) return `${Math.max(0, Math.floor(minutes))} min`
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h ${Math.floor(minutes % 60)} min`
  return `${Math.floor(minutes / 1440)} days`
}

type ReportProps = { orders: Sale[]; start: string; end: string }

/** Item sales: quantity and revenue for each item and size or variation, fulfilled orders only. */
function ItemSales({ orders, start, end }: ReportProps) {
  const rows = new Map<string, { item: string; variant: string; quantity: number; revenue: number }>()
  for (const order of orders.filter(fulfilled)) for (const line of order.lines) {
    const key = line.item + '\u0000' + line.variant
    const row = rows.get(key) ?? { item: line.item, variant: line.variant, quantity: 0, revenue: 0 }
    row.quantity += line.quantity
    row.revenue += cents(line.total)
    rows.set(key, row)
  }
  const list = [...rows.values()].sort((a, b) => b.revenue - a.revenue || b.quantity - a.quantity || a.item.localeCompare(b.item))
  const total = list.reduce((sum, row) => sum + row.revenue, 0)
  const exportCsv = () => downloadCsv(`burgerlab-item-sales-${start}-${end}.csv`, [
    ['Item', 'Size or variation', 'Quantity sold', 'Revenue', 'Share of item revenue'],
    ...list.map(row => [row.item, row.variant, row.quantity, fixed(row.revenue), percent(row.revenue, total)]),
    ['Total', '', list.reduce((sum, row) => sum + row.quantity, 0), fixed(total), list.length ? '100.0%' : ''],
  ])
  return <section className="card pad-20 stack-10">
    <h2>Item sales</h2>
    <small>Fulfilled orders only. Revenue is each line's price at purchase, including paid changes.</small>
    {list.length ? <table>
      <thead><tr><th>Item</th><th>Size or variation</th><th>Qty</th><th>Revenue</th><th>Share</th></tr></thead>
      <tbody>{list.map(row => <tr key={row.item + row.variant}>
        <td>{row.item}</td><td>{row.variant}</td><td>{row.quantity}</td><td>{money(row.revenue)}</td><td>{percent(row.revenue, total)}</td>
      </tr>)}</tbody>
    </table> : <p>No fulfilled orders in this period.</p>}
    <div><button type="button" disabled={!list.length} onClick={exportCsv}>Export CSV</button></div>
  </section>
}

/** Cancelled orders: each cancelled order, the merchandise value lost and the cancellation rate. */
function CancelledOrders({ orders, start, end }: ReportProps) {
  const cancelled = orders.filter(order => order.status === 'Cancelled')
  const lost = cancelled.reduce((sum, order) => sum + cents(order.subtotal), 0)
  const rate = percent(cancelled.length, orders.length)
  const exportCsv = () => downloadCsv(`burgerlab-cancelled-orders-${start}-${end}.csv`, [
    ['Order', 'Placement date', 'Items', 'Merchandise', 'Tax', 'Total', 'Test order'],
    ...cancelled.map(order => [order.id, order.day, order.lines.map(line => `${line.quantity} x ${line.item} (${line.variant})`).join('; '),
      order.subtotal, order.tax, order.total, order.test ? 'Yes' : 'No']),
    [],
    ['Cancelled orders', cancelled.length],
    ['Orders placed', orders.length],
    ['Cancellation rate', rate],
    ['Merchandise value cancelled', fixed(lost)],
  ])
  return <section className="card pad-20 stack-10">
    <h2>Cancelled orders</h2>
    <p>{cancelled.length} of {orders.length} orders cancelled ({rate}) · {money(lost)} merchandise value</p>
    {cancelled.length ? <table>
      <thead><tr><th>Order</th><th>Date</th><th>Items</th><th>Total</th></tr></thead>
      <tbody>{cancelled.map(order => <tr key={order.id}>
        <td>#{order.id}{order.test && ' (test)'}</td><td>{order.day}</td>
        <td>{order.lines.map(line => `${line.quantity} × ${line.item}`).join(', ')}</td><td>{money(cents(order.total))}</td>
      </tr>)}</tbody>
    </table> : <p>No cancelled orders in this period.</p>}
    <div><button type="button" disabled={!orders.length} onClick={exportCsv}>Export CSV</button></div>
  </section>
}

/** Sales by hour: fulfilled orders and merchandise sales by the Pacific hour they were placed. */
function SalesByHour({ orders, start, end }: ReportProps) {
  const hours = new Map<number, { orders: number; revenue: number }>()
  for (const order of orders.filter(fulfilled)) {
    const hour = Number(pacificHour.format(new Date(order.placedAt))) % 24
    const row = hours.get(hour) ?? { orders: 0, revenue: 0 }
    row.orders++
    row.revenue += cents(order.subtotal)
    hours.set(hour, row)
  }
  const list = [...hours].sort((a, b) => a[0] - b[0])
  const busiest = list.reduce<[number, { orders: number; revenue: number }] | undefined>((best, row) => !best || row[1].orders > best[1].orders ? row : best, undefined)
  const exportCsv = () => downloadCsv(`burgerlab-sales-by-hour-${start}-${end}.csv`, [
    ['Hour (America/Los_Angeles)', 'Fulfilled orders', 'Merchandise sales', 'Average order'],
    ...list.map(([hour, row]) => [hourLabel(hour), row.orders, fixed(row.revenue), fixed(Math.round(row.revenue / row.orders))]),
  ])
  return <section className="card pad-20 stack-10">
    <h2>Sales by hour</h2>
    <small>Fulfilled orders by the hour they were placed, Pacific time.{busiest && ` Busiest hour: ${hourLabel(busiest[0])}.`}</small>
    {list.length ? <table>
      <thead><tr><th>Hour</th><th>Orders</th><th>Sales</th><th>Average</th></tr></thead>
      <tbody>{list.map(([hour, row]) => <tr key={hour}>
        <td>{hourLabel(hour)}</td><td>{row.orders}</td><td>{money(row.revenue)}</td><td>{money(Math.round(row.revenue / row.orders))}</td>
      </tr>)}</tbody>
    </table> : <p>No fulfilled orders in this period.</p>}
    <div><button type="button" disabled={!list.length} onClick={exportCsv}>Export CSV</button></div>
  </section>
}

/**
 * Open orders aging: every order still Received, Preparing or Ready from the past year, oldest first.
 * It loads its own year of orders so an old stuck order shows up whatever range the page is set to.
 */
function OpenOrders({ request, includeTests, revision }: { request: ManagerRequest; includeTests: boolean; revision: number }) {
  const [result, setResult] = useState<{ key: string; orders?: Sale[]; loadedAt: number; error: string }>()
  const key = `${includeTests}|${revision}`
  useEffect(() => {
    let active = true
    const today = zonedDay.format(new Date())
    void request<{ orders: Sale[] }>('sales', { start: dayOffset(today, -365), end: today, includeTests })
      .then(({ orders }) => { if (active) setResult({ key, orders: orders.filter(order => openStatuses.includes(order.status)), loadedAt: Date.now(), error: '' }) })
      .catch(e => { if (active) setResult({ key, loadedAt: Date.now(), error: e.message }) })
    return () => { active = false }
  }, [request, includeTests, key])
  const current = result?.key === key ? result : undefined
  const list = [...(current?.orders ?? [])].sort((a, b) => a.placedAt.localeCompare(b.placedAt))
  const minutes = (order: Sale) => ((current?.loadedAt ?? 0) - Date.parse(order.placedAt)) / 60000
  const exportCsv = () => downloadCsv('burgerlab-open-orders-aging.csv', [
    ['Order', 'Placed (UTC)', 'Status', 'Open for', 'Minutes open', 'Total', 'Test order'],
    ...list.map(order => [order.id, order.placedAt, order.status, age(minutes(order)), Math.floor(minutes(order)), order.total, order.test ? 'Yes' : 'No']),
  ])
  return <section className="card pad-20 stack-10">
    <h2>Open orders aging</h2>
    <small>Orders from the past year that are not picked up or cancelled, oldest first. Ignores the date range above.</small>
    {current?.error && <p role="alert">{current.error}</p>}
    {!current && <p role="status">Loading open orders…</p>}
    {current?.orders && (list.length ? <table>
      <thead><tr><th>Order</th><th>Placed</th><th>Status</th><th>Open for</th><th>Total</th></tr></thead>
      <tbody>{list.map(order => <tr key={order.id}>
        <td>#{order.id}{order.test && ' (test)'}</td><td>{order.day}</td><td>{order.status}</td>
        <td>{minutes(order) > 60 ? <strong>{age(minutes(order))}</strong> : age(minutes(order))}</td><td>{money(cents(order.total))}</td>
      </tr>)}</tbody>
    </table> : <p>No open orders.</p>)}
    <div><button type="button" disabled={!list.length} onClick={exportCsv}>Export CSV</button></div>
  </section>
}

/** The added Reports sections. Each has its own Export CSV. */
export function SalesReports({ orders, start, end, request, includeTests, revision }:
  ReportProps & { request: ManagerRequest; includeTests: boolean; revision: number }) {
  return <>
    <ItemSales orders={orders} start={start} end={end} />
    <CancelledOrders orders={orders} start={start} end={end} />
    <SalesByHour orders={orders} start={start} end={end} />
    <OpenOrders request={request} includeTests={includeTests} revision={revision} />
  </>
}
