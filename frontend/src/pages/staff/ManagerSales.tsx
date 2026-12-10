import { useEffect, useState } from 'react'
import type { ManagerRequest } from './ManagerWorkspace'
import { InventoryUsageReport } from './InventoryUsageReport'
import { SalesReports } from './SalesReports'
import { downloadCsv } from '../../lib/csv'

export type Sale = {
  id:number; placedAt:string; day:string; status:string; test:boolean; subtotal:string; tax:string; total:string; approved:string; hasApproval:boolean
  readySeconds:number|null
  lines:{item:string;variant:string;quantity:number;total:string;changes:{ingredient:string;quantity:string}[]}[]
}
const zonedDay = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'})
const dayOffset = (day:string,offset:number) => new Date(Date.parse(day+'T00:00Z')+offset*86400000).toISOString().slice(0,10)
const cents = (value:string) => Math.round(Number(value)*100)
const money = (value:number) => (value/100).toLocaleString('en-US',{style:'currency',currency:'USD'})
const fulfilled = (order:Sale) => order.status==='Picked up' && order.hasApproval

function totals(orders:Sale[]) {
  const summary = {revenue:0,tax:0,orderCount:0,readySeconds:0,readyCount:0}
  for (const order of orders.filter(fulfilled)) {
    summary.revenue += cents(order.subtotal)
    summary.tax += cents(order.tax)
    summary.orderCount++
    if (order.readySeconds !== null && order.readySeconds >= 0) {
      summary.readySeconds += order.readySeconds
      summary.readyCount++
    }
  }
  return summary
}

export function ManagerSales({request,reports}:{request:ManagerRequest;reports:boolean}) {
  const today = zonedDay.format(new Date())
  const [period,setPeriod] = useState('Today')
  const [customStart,setCustomStart] = useState(today)
  const [customEnd,setCustomEnd] = useState(today)
  const [includeTests,setIncludeTests] = useState(false)
  const [data,setData] = useState<{orders:Sale[];previous:Sale[]}>()
  const [error,setError] = useState('')
  const [revision,setRevision] = useState(0)
  const start = period==='Custom' ? customStart : period==='Last 7 days' ? dayOffset(today,-6) :
    period==='This month' ? today.slice(0,7)+'-01' :
    period==='This week' ? dayOffset(today,-((new Date(today+'T00:00Z').getUTCDay()+6)%7)) : today
  const end = period==='Custom' ? customEnd : today
  const length = Math.round((Date.parse(end)-Date.parse(start))/86400000)
  const invalid = !start || !end ? 'Choose both dates.' : start>end ? 'From must be on or before Through.' :
    length>365 ? 'Choose a date range up to one year.' : ''

  useEffect(()=>{
    if (invalid) return
    let active = true
    // The previous equal-length period is a separate request, so each request stays within the one-year backend limit.
    const previousRange = reports ? request<{orders:Sale[]}>('sales',{start:dayOffset(start,-length-1),end:dayOffset(start,-1),includeTests}) : Promise.resolve({orders:[]})
    void Promise.all([request<{orders:Sale[]}>('sales',{start,end,includeTests}),previousRange])
      .then(([current,prior])=>{
        if(active) setData({orders:current.orders,previous:prior.orders})
      })
      .catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false}
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  },[start,end,includeTests,reports,revision,invalid])

  const reset = () => {setData(undefined);setError('')}
  const orders = data?.orders ?? []
  const summary = totals(orders)
  const previous = totals(data?.previous ?? [])
  const daily = new Map<string,number>()
  const items = new Map<string,number>()
  const changes = new Map<string,number>()
  if (reports) for (let day=start; day && day<=end; day=dayOffset(day,1)) daily.set(day,0)
  for (const order of orders.filter(fulfilled)) {
    daily.set(order.day,(daily.get(order.day) ?? 0)+cents(order.subtotal))
    for (const line of order.lines) {
      items.set(line.item,(items.get(line.item) ?? 0)+line.quantity)
      for (const change of line.changes) {
        const name = (Number(change.quantity)<0?'Remove ':'Add ')+change.ingredient
        changes.set(name,(changes.get(name) ?? 0)+line.quantity)
      }
    }
  }
  function exportCsv() {
    downloadCsv(`burgerlab-sales-${start}-${end}.csv`,[
      ['Sales summary',`${start} through ${end} (America/Los_Angeles)`],
      ['Merchandise sales',(summary.revenue/100).toFixed(2)],
      ['Tax',(summary.tax/100).toFixed(2)],
      ['Fulfilled orders',summary.orderCount],
      ['Average order',summary.orderCount ? (summary.revenue/summary.orderCount/100).toFixed(2) : ''],
      ['Open orders',orders.filter(o=>['Received','Preparing','Ready'].includes(o.status)).length],
      ['Cancelled orders',orders.filter(o=>o.status==='Cancelled').length],
      ['Approved simulated payments',(orders.reduce((sum,o)=>sum+cents(o.approved),0)/100).toFixed(2)],
      ['Previous equal-length period merchandise sales',(previous.revenue/100).toFixed(2)],
      ['Average minutes to Ready',summary.readyCount ? (summary.readySeconds/summary.readyCount/60).toFixed(1) : ''],
      ['Orders measured for time to Ready',summary.readyCount],
      [],
      ['Placement date (America/Los_Angeles)','Merchandise sales'],
      ...[...daily].map(([day,value])=>[day,(value/100).toFixed(2)]),
    ])
  }
  const sortedRanks = (rows:Map<string,number>) => [...rows].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0]))
  function ranked(rows:Map<string,number>,empty:string) {
    return rows.size ? <ol>{sortedRanks(rows).slice(0,10)
      .map(([name,count])=><li key={name}>{name} · {count}</li>)}</ol> : <p>{empty}</p>
  }
  function exportRanked(rows:Map<string,number>,file:string,heading:string,unit:string) {
    downloadCsv(`burgerlab-${file}-${start}-${end}.csv`,[['Rank',heading,unit],...sortedRanks(rows).map(([name,count],i)=>[i+1,name,count])])
  }
  return <div className="stack-16">
    <div className="card pad-20 stack-10">
      <label>Placement date range <select value={period} onChange={e=>{reset();setPeriod(e.target.value)}}>
        {(reports?['Today','Last 7 days','This month','Custom']:['Today','This week','Custom']).map(value=><option key={value} value={value}>{value==='Custom'&&reports?'Custom range':value}</option>)}
      </select></label>
      {period==='Custom' && <>
        <label>From <input type="date" value={customStart} onChange={e=>{reset();setCustomStart(e.target.value)}} /></label>
        <label>Through <input type="date" value={customEnd} onChange={e=>{reset();setCustomEnd(e.target.value)}} /></label>
        {invalid && <p role="alert">{invalid}</p>}
      </>}
      <label><input type="checkbox" checked={includeTests} onChange={e=>{reset();setIncludeTests(e.target.checked)}} /> Include test orders</label>
      <small>Placement dates use Pacific time. Headline sales reflect picked-up orders with approved simulated payments.</small>
      <button type="button" onClick={()=>{reset();setRevision(n=>n+1)}}>Refresh</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!data && !error && !invalid && <p role="status">Loading sales…</p>}
    {data && <>
      <section className="card pad-20 stack-10">
        <h2>Sales summary</h2>
        <p>Merchandise sales {money(summary.revenue)} · Tax {money(summary.tax)} · {summary.orderCount} fulfilled</p>
        <p>Average order {summary.orderCount ? money(Math.round(summary.revenue/summary.orderCount)) : '—'}</p>
        <p>{orders.filter(o=>['Received','Preparing','Ready'].includes(o.status)).length} open · {orders.filter(o=>o.status==='Cancelled').length} cancelled</p>
        <p>Approved simulated payments {money(orders.reduce((sum,o)=>sum+cents(o.approved),0))}</p>
        {reports && <>
          <p>Previous equal-length period {money(previous.revenue)} merchandise sales</p>
          <p>Average time to Ready {summary.readyCount ? `${(summary.readySeconds/summary.readyCount/60).toFixed(1)} min` : '—'} · {summary.readyCount} measured orders</p>
          <button type="button" onClick={exportCsv}>Export CSV</button>
        </>}
      </section>
      {reports ? <div className="charts">
        <section className="card pad-20"><h2>Merchandise sales by day</h2>
          <table><thead><tr><th>Date</th><th>Sales</th></tr></thead><tbody>
            {[...daily].map(([day,value])=><tr key={day}><td>{day}</td><td>{money(value)}</td></tr>)}
          </tbody></table>
        </section>
        <section className="card pad-20"><h2>Best sellers</h2>{ranked(items,'No fulfilled orders in this period.')}
          <button type="button" disabled={!items.size} onClick={()=>exportRanked(items,'best-sellers','Item','Quantity sold')}>Export CSV</button>
          <h2>Most requested changes</h2>{ranked(changes,items.size?'No changes were requested on fulfilled orders in this period.':'No fulfilled orders in this period.')}
          <button type="button" disabled={!changes.size} onClick={()=>exportRanked(changes,'requested-changes','Change','Items changed')}>Export CSV</button>
        </section>
      </div> : <section className="card pad-20 stack-10">
        <h2>Orders</h2>
        {!orders.length && <p>No orders match this period.</p>}
        {orders.map(order=><details key={order.id}>
          <summary>Order #{order.id} · {order.day} · {order.status} · {money(cents(order.total))}{order.test && ' · Test order'}</summary>
          <p>Subtotal {money(cents(order.subtotal))} · Tax {money(cents(order.tax))} · Total {money(cents(order.total))}</p>
          <p>{order.hasApproval ? 'Approved simulated payment '+money(cents(order.approved)) : 'No approved simulated payment'}</p>
          <ul>{order.lines.map((line,i)=><li key={i}>{line.quantity} × {line.item} · {line.variant} · {money(cents(line.total))}
            {line.changes.length>0 && <ul>{line.changes.map((change,j)=><li key={j}>{change.ingredient} {change.quantity}</li>)}</ul>}
          </li>)}</ul>
        </details>)}
      </section>}
    </>}
    {reports && data && <SalesReports orders={orders} start={start} end={end} request={request} includeTests={includeTests} revision={revision} />}
    {reports && <InventoryUsageReport request={request} />}
  </div>
}
