import { useEffect, useState } from 'react'
import type { ManagerRequest } from './ManagerWorkspace'

/** One ingredient row from GET /api/manager/inventory?section=usage (decimals arrive as strings). */
type UsageRow = {
  id: number; name: string; unit: string; balance: string
  usedByOrders: string; returnedByCancels: string; restocked: string
  corrections: string; other: string; netChange: string
}

const zonedDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' })
const dayOffset = (day: string, offset: number) => new Date(Date.parse(day + 'T00:00Z') + offset * 86400000).toISOString().slice(0, 10)
const qty = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 3 })

/** Inventory usage report with a manager-selected Pacific date range. */
export function InventoryUsageReport({ request }: { request: ManagerRequest }) {
  const [today] = useState(() => zonedDay.format(new Date()))
  const [start, setStart] = useState(() => dayOffset(today, -6))
  const [end, setEnd] = useState(today)
  const [activeOnly, setActiveOnly] = useState(true)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ key: string; rows?: UsageRow[]; error: string }>()
  const invalid = !start || !end ? 'Choose both dates.' : start > end ? 'From must be on or before Through.' : ''
  const key = `${start}|${end}|${revision}`
  const rows = result?.key === key ? result.rows : undefined
  const error = result?.key === key ? result.error : ''

  useEffect(() => {
    if (invalid) return
    const controller = new AbortController()
    void request<{ ingredients: UsageRow[] }>(
      `inventory?section=usage&start=${start}&end=${end}`, undefined, { signal: controller.signal },
    )
      .then(({ ingredients }) => setResult({ key, rows: ingredients, error: '' }))
      .catch(e => { if (!controller.signal.aborted) setResult({ key, error: e.message }) })
    return () => controller.abort()
  }, [request, start, end, invalid, key])

  const days = invalid ? 1 : Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1
  const report = (rows ?? []).map(row => {
    const used = Number(row.usedByOrders)
    const returned = Number(row.returnedByCancels)
    const netUsed = used - returned
    const perDay = netUsed / days
    return {
      ...row, used, returned, netUsed, perDay,
      restocked: Number(row.restocked), corrections: Number(row.corrections), other: Number(row.other),
      balance: Number(row.balance),
      daysLeft: perDay > 0 ? Number(row.balance) / perDay : null,
    }
  })
    .filter(row => !activeOnly || row.used || row.returned || row.restocked || row.corrections || row.other)
    .sort((a, b) => b.netUsed - a.netUsed || a.name.localeCompare(b.name))
  const showOther = report.some(row => row.other !== 0)

  function exportCsv() {
    const header = ['Ingredient', 'Unit', 'Used by orders', 'Returned by cancels', 'Net used', 'Avg per day',
      'Restocked', 'Corrections', ...(showOther ? ['Other'] : []), 'On hand now', 'Days of stock left']
    const lines = report.map(row => [
      `"${row.name.replace(/"/g, '""')}"`, row.unit, row.used.toFixed(3), row.returned.toFixed(3), row.netUsed.toFixed(3),
      row.perDay.toFixed(3), row.restocked.toFixed(3), row.corrections.toFixed(3), ...(showOther ? [row.other.toFixed(3)] : []),
      row.balance.toFixed(3), row.daysLeft === null ? '' : row.daysLeft.toFixed(1),
    ])
    const csv = [[`Inventory usage ${start} through ${end} (America/Los_Angeles)`], header, ...lines].map(r => r.join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const link = document.createElement('a')
    link.href = url; link.download = `burgerlab-inventory-usage-${start}-${end}.csv`; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <section className="card pad-20 stack-10" aria-labelledby="usage-title">
    <h2 id="usage-title">Inventory usage</h2>
    <div className="stack-10">
      <label>From <input type="date" value={start} max={end || undefined} onChange={e => setStart(e.target.value)} /></label>
      <label>Through <input type="date" value={end} min={start || undefined} onChange={e => setEnd(e.target.value)} /></label>
      <label><input type="checkbox" checked={activeOnly} onChange={e => setActiveOnly(e.target.checked)} /> Only ingredients with activity</label>
      <small>Dates use Pacific time and include both days. Net used is stock taken by orders minus stock returned by cancellations. Days of stock left compares the current balance to the average daily net use in this range.</small>
      <div>
        <button type="button" disabled={!!invalid} onClick={() => setRevision(n => n + 1)}>Refresh</button>{' '}
        <button type="button" disabled={!report.length} onClick={exportCsv}>Export CSV</button>
      </div>
    </div>
    {invalid && <p role="alert">{invalid}</p>}
    {error && <p role="alert">{error}</p>}
    {!invalid && !error && !rows && <p role="status">Loading inventory usage…</p>}
    {rows && !report.length && <p>No inventory movements in this period.</p>}
    {report.length > 0 && <div style={{ overflowX: 'auto' }}>
      <table>
        <thead><tr>
          <th>Ingredient</th><th>Used by orders</th><th>Returned by cancels</th><th>Net used</th><th>Avg per day</th>
          <th>Restocked</th><th>Corrections</th>{showOther && <th>Other</th>}<th>On hand now</th><th>Days left</th>
        </tr></thead>
        <tbody>{report.map(row => <tr key={row.id}>
          <td>{row.name} <small className="muted">({row.unit})</small></td>
          <td>{qty(row.used)}</td><td>{qty(row.returned)}</td><td><strong>{qty(row.netUsed)}</strong></td>
          <td>{qty(row.perDay)}</td><td>{qty(row.restocked)}</td>
          <td>{row.corrections > 0 ? '+' : ''}{qty(row.corrections)}</td>
          {showOther && <td>{qty(row.other)}</td>}
          <td>{qty(row.balance)}</td>
          <td>{row.daysLeft === null ? '—' : row.daysLeft.toFixed(1)}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>
}
