import { useEffect, useState } from 'react'
import type { ManagerRequest } from './ManagerWorkspace'

type Sale = {
  id:number; day:string; status:string; test:boolean; subtotal:string; tax:string; total:string; approved:string; hasApproval:boolean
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

  useEffect(()=>{
    if (!start || !end) return
    let active = true
    const priorEnd = dayOffset(start,-1)
    const length = Math.round((Date.parse(end)-Date.parse(start))/86400000)
    void Promise.all([
      request<{orders:Sale[]}>('sales',{start,end,includeTests}),
      reports ? request<{orders:Sale[]}>('sales',{start:dayOffset(priorEnd,-length),end:priorEnd,includeTests}) : Promise.resolve({orders:[]}),
    ]).then(([current,previous])=>{if(active) setData({orders:current.orders,previous:previous.orders})})
      .catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false}
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  },[start,end,includeTests,reports,revision])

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
    const rows = [
      ['Placement date (America/Los_Angeles)','Merchandise sales'],
      ...[...daily].map(([day,value])=>[day,(value/100).toFixed(2)]),
      ['Total',(summary.revenue/100).toFixed(2)],
      ['Tax',(summary.tax/100).toFixed(2)],
      ['Fulfilled orders',String(summary.orderCount)],
    ]
    const url = URL.createObjectURL(new Blob([rows.map(row=>row.join(',')).join('\r\n')],{type:'text/csv'}))
    const link = document.createElement('a')
    link.href=url;link.download=`burgerlab-sales-${start}-${end}.csv`;link.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  function ranked(rows:Map<string,number>) {
    return rows.size ? <ol>{[...rows].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,10)
      .map(([name,count])=><li key={name}>{name} · {count}</li>)}</ol> : <p>No fulfilled orders in this period.</p>
  }
  return <div className="stack-16">
    <div className="card pad-20 stack-10">
      <label>Placement date range <select value={period} onChange={e=>{reset();setPeriod(e.target.value)}}>
        {(reports?['Today','Last 7 days','This month']:['Today','This week','Custom']).map(value=><option key={value}>{value}</option>)}
      </select></label>
      {period==='Custom' && <>
        <label>From <input type="date" value={customStart} onChange={e=>{reset();setCustomStart(e.target.value)}} /></label>
        <label>Through <input type="date" value={customEnd} onChange={e=>{reset();setCustomEnd(e.target.value)}} /></label>
      </>}
      <label><input type="checkbox" checked={includeTests} onChange={e=>{reset();setIncludeTests(e.target.checked)}} /> Include test orders</label>
      <small>Placement dates use Pacific time. Headline sales reflect picked-up orders with approved simulated payments.</small>
      <button type="button" onClick={()=>{reset();setRevision(n=>n+1)}}>Refresh</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!data && !error && start && end && <p role="status">Loading sales…</p>}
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
        <section className="card pad-20"><h2>Best sellers</h2>{ranked(items)}<h2>Most requested changes</h2>{ranked(changes)}</section>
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
  </div>
}
