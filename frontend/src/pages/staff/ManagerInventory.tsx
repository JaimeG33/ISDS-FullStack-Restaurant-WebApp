import { useCallback, useEffect, useState } from 'react'
import type { ManagerRequest } from './ManagerWorkspace'

type Inventory = {
  ingredients: { id: number; name: string; usageUnit: string; purchaseUnit: string; conversion: string; balance: string }[]
  movements: { id: number; ingredient: string; unit: string; quantity: string; type: string; reason: string | null; at: string; employee: string | null; orderId: number | null }[]
  pagination: { page: number; pageSize: number; total: number }
}
const number = (value: string | number) => Number(value).toLocaleString(undefined, { maximumFractionDigits: 3 })
const methodName = (m: Inventory['movements'][number]) => m.orderId ? 'Customer order' : m.employee ? 'Employee change' : 'System'
const actionName = (type: string) => ({ CheckoutConsumption: 'Order placed', CancellationReturn: 'Cancellation return', OpeningBalance: 'Opening balance' }[type] ?? type)

export function ManagerInventory({ request }: { request: ManagerRequest }) {
  const [data, setData] = useState<Inventory>()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [id, setId] = useState('')
  const [type, setType] = useState('Restock')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [settledKey, setSettledKey] = useState('')
  const [pending, setPending] = useState<{ key: string; requestId: string }>()
  const [listing, setListing] = useState({ page: 1, pageSize: 25, sort: 'date', direction: 'desc', method: 'all' })
  const [revision, setRevision] = useState(0)
  const path = 'inventory?' + new URLSearchParams(Object.entries(listing).map(([k,v]) => [k,String(v)]))
  const requestKey = path + ':' + revision
  const loading = settledKey !== requestKey
  useEffect(() => {
    let active = true
    void request<Inventory>(path).then(result => { if (active) { setData(result); setError('') } })
      .catch(e => { if (active) setError(e.message) })
      .finally(() => { if (active) setSettledKey(requestKey) })
    return () => { active = false }
  }, [request, path, requestKey])
  const ingredient = data?.ingredients.find(row => row.id === Number(id))
  const preview = ingredient && quantity !== '' && Number.isFinite(Number(quantity)) && Number(quantity) >= 0
    ? type === 'Correction' ? Number(quantity) : Number(ingredient.balance) + Number(quantity) * Number(ingredient.conversion) : undefined
  const changeListing = useCallback((key: string, value: string | number) => {
    setListing(previous => ({ ...previous, [key]: value, page: 1 }))
  }, [])
  async function save() {
    const adjustment = { ingredientId: Number(id), type, quantity, reason, ...(type === 'Correction' ? { expectedBalance: ingredient?.balance } : {}) }
    const key = JSON.stringify(adjustment)
    const attempt = pending?.key === key ? pending : { key, requestId: crypto.randomUUID() }
    setPending(attempt)
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await request('inventory', { ...adjustment, requestId: attempt.requestId })
      setPending(undefined)
      setQuantity('')
      setReason('')
      setMessage('Inventory updated.')
      setListing(previous => ({ ...previous, page: 1 }))
      setRevision(r => r + 1)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  const pagination = data?.pagination
  const pages = Math.max(1, Math.ceil((pagination?.total ?? 0) / listing.pageSize))
  const page = pagination?.page ?? 1
  return <div className="inventory-page stack-20">
    {error && <p role="alert" className="inventory-notice">{error} <button className="btn" onClick={() => setRevision(r => r + 1)}>Refresh</button></p>}
    {message && <p role="status" className="inventory-notice">{message}</p>}
    {!data && loading && <p role="status">Loading inventory…</p>}
    {data && <>
      <section className="card inventory-balances" aria-labelledby="balance-title">
        <div className="inventory-heading"><div><h2 id="balance-title">Stock balances</h2><p className="muted">Available quantities in recipe usage units.</p></div><button className="btn" disabled={busy || loading} onClick={() => setRevision(r => r + 1)}>Refresh balances</button></div>
        <div className="inventory-grid">{data.ingredients.map(i => <article className="inventory-stock" key={i.id}>
          <h3>{i.name}</h3><div className="inventory-stock__quantity"><strong>{number(i.balance)}</strong><span>{i.usageUnit}</span></div>
          <p className="muted">1 {i.purchaseUnit} = {number(i.conversion)} {i.usageUnit}</p>
        </article>)}</div>
      </section>
      <form className="card pad-20 inventory-adjustment" onSubmit={e => { e.preventDefault(); void save() }}>
        <div className="inventory-heading"><div><h2>Update stock</h2><p className="muted">Receive a delivery or correct a counted balance.</p></div></div>
        <fieldset disabled={busy || loading} className="inventory-form-grid">
          <label>Ingredient<select required value={id} onChange={e => setId(e.target.value)}><option value="">Choose an ingredient</option>{data.ingredients.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
          <label>Action<select value={type} onChange={e => { setType(e.target.value); setQuantity('') }}><option>Restock</option><option>Correction</option></select></label>
          <label>{type === 'Correction' ? 'Set balance to' : 'Quantity received'} ({type === 'Restock' ? ingredient?.purchaseUnit ?? 'purchase units' : ingredient?.usageUnit ?? 'usage units'})<input required type="number" min={type === 'Correction' ? '0' : '0.001'} max="999999999.999" step="0.001" value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
          <label>Reason{type === 'Correction' ? ' (required)' : ' (optional)'}<input required={type === 'Correction'} maxLength={255} value={reason} onChange={e => setReason(e.target.value)} /></label>
          <div className="inventory-preview" aria-live="polite">{ingredient ? <>Current: <strong>{number(ingredient.balance)} {ingredient.usageUnit}</strong>{preview !== undefined && <> → New balance: <strong>{number(preview)} {ingredient.usageUnit}</strong></>}</> : 'Choose an ingredient to preview the balance.'}<p className="muted">{type === 'Correction' ? 'Replaces the current balance with your counted quantity.' : 'Adds the received purchase units using the conversion shown above.'}</p></div>
          <button className="btn btn--primary" disabled={!ingredient}>{busy ? 'Saving…' : type === 'Correction' ? 'Set balance' : 'Save restock'}</button>
        </fieldset>
      </form>
      <section className="card inventory-history" aria-labelledby="movement-title" aria-busy={loading}>
        <div className="inventory-heading"><div><h2 id="movement-title">Stock movements</h2><p className="muted">Track orders, employee adjustments, and opening stock.</p></div><span className="count">{number(pagination?.total ?? 0)} movements</span></div>
        <fieldset className="inventory-toolbar" disabled={loading || busy}>
          <label>Method<select value={listing.method} onChange={e => changeListing('method', e.target.value)}><option value="all">All methods</option><option value="customer">Customer order</option><option value="employee">Employee change</option><option value="system">System</option></select></label>
          <label>Sort by<select value={listing.sort} onChange={e => changeListing('sort', e.target.value)}><option value="date">Date</option><option value="name">Ingredient name</option><option value="method">Method</option></select></label>
          <label>Direction<select value={listing.direction} onChange={e => changeListing('direction', e.target.value)}><option value="desc">{listing.sort === 'date' ? 'Newest first' : 'Z–A'}</option><option value="asc">{listing.sort === 'date' ? 'Oldest first' : 'A–Z'}</option></select></label>
          <label>Per page<select value={listing.pageSize} onChange={e => changeListing('pageSize', Number(e.target.value))}>{[10,25,50,100].map(n => <option key={n}>{n}</option>)}</select></label>
        </fieldset>
        {loading && <p role="status" className="inventory-loading">Loading movements…</p>}
        <div className="table-wrap"><table className="table inventory-movements"><thead><tr><th scope="col">Date & time</th><th scope="col">Ingredient</th><th scope="col">Change</th><th scope="col">Method / action</th><th scope="col">Details</th></tr></thead><tbody>{data.movements.map(m => <tr key={m.id}>
          <td><time dateTime={m.at}>{new Date(m.at).toLocaleDateString()}<small>{new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></time></td>
          <td className="strong">{m.ingredient}</td><td><strong className={Number(m.quantity) < 0 ? 'bad' : Number(m.quantity) > 0 ? 'ok' : ''}>{Number(m.quantity) > 0 ? '+' : ''}{number(m.quantity)}</strong><small>{m.unit}</small></td>
          <td><span className="inventory-method">{methodName(m)}</span><small>{actionName(m.type)}</small></td>
          <td className="inventory-details">{m.orderId ? `Order #${m.orderId}` : m.employee ?? 'System'}{m.employee && m.orderId && <small>{m.employee}</small>}{m.reason && <small>{m.reason}</small>}</td>
        </tr>)}{!data.movements.length && <tr><td colSpan={5}>No movements match this method.</td></tr>}</tbody></table></div>
        <nav className="inventory-pagination" aria-label="Movement pages"><span aria-live="polite">{pagination?.total ? `${(page - 1) * listing.pageSize + 1}–${Math.min(page * listing.pageSize, pagination.total)} of ${number(pagination.total)}` : '0 movements'} · Page {page} of {pages}</span><div><button className="btn" disabled={loading || busy || page <= 1} onClick={() => setListing(previous => ({ ...previous, page: page - 1 }))}>Previous</button><button className="btn" disabled={loading || busy || page >= pages} onClick={() => setListing(previous => ({ ...previous, page: page + 1 }))}>Next</button></div></nav>
      </section>
    </>}
  </div>
}
