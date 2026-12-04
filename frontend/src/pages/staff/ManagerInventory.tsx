import { useCallback, useEffect, useRef, useState } from 'react'
import type { ManagerRequest } from './ManagerWorkspace'
import { applyInventoryAdjustment, invalidateInventoryHistory, inventorySnapshot, inventoryTtl, readBalances, readHistory, type AdjustmentResult, type Balances, type History, type StockMovement } from '../../state/inventory-cache'

const number = (value: string | number) => Number(value).toLocaleString(undefined, { maximumFractionDigits: 3 })
const methodName = (m: StockMovement) => m.orderId ? 'Customer order' : m.employee ? 'Employee change' : 'System'
const actionName = (type: string) => ({ CheckoutConsumption: 'Order placed', CancellationReturn: 'Cancellation return', OpeningBalance: 'Opening balance' }[type] ?? type)
const defaultListing = { page: 1, pageSize: 25, sort: 'date', direction: 'desc', method: 'all' }
const listingQuery = (listing: typeof defaultListing) => new URLSearchParams(Object.entries(listing).map(([k,v]) => [k,String(v)])).toString()

export function ManagerInventory({ request }: { request: ManagerRequest }) {
  const [listing, setListing] = useState(defaultListing)
  const query = listingQuery(listing)
  const initialQuery = useRef(query)
  const [balanceRevision, setBalanceRevision] = useState(0)
  const [historyRevision, setHistoryRevision] = useState(0)
  const [balanceState, setBalanceState] = useState<{ value?: Balances; settled: number; error: string }>(() => ({ value: inventorySnapshot(request, query).balances, settled: -1, error: '' }))
  const [historyState, setHistoryState] = useState<{ value?: History; query: string; settled: string; error: string }>(() => ({ value: inventorySnapshot(request, query).history, query, settled: '', error: '' }))
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [id, setId] = useState('')
  const [type, setType] = useState('Restock')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [expectedBalance, setExpectedBalance] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<{ key: string; requestId: string }>()
  const balanceLoading = balanceState.settled !== balanceRevision
  const historyKey = query + ':' + historyRevision
  const historyLoading = historyState.settled !== historyKey
  const balances = balanceState.value
  const history = historyState.query === query ? historyState.value : undefined
  const historyError = historyState.query === query ? historyState.error : ''
  useEffect(() => {
    const controller = new AbortController()
    void readBalances(request, initialQuery.current, controller.signal, balanceRevision > 0)
      .then(value => { if (!controller.signal.aborted) setBalanceState({ value, settled: balanceRevision, error: '' }) })
      .catch(e => { if (!controller.signal.aborted) setBalanceState(previous => ({ ...previous, settled: balanceRevision, error: e.name === 'AbortError' ? '' : e.message })) })
    return () => controller.abort()
  }, [request, balanceRevision])
  useEffect(() => {
    const controller = new AbortController()
    void readHistory(request, query, controller.signal)
      .then(value => { if (!controller.signal.aborted) setHistoryState({ value, query, settled: historyKey, error: '' }) })
      .catch(e => { if (!controller.signal.aborted) setHistoryState(previous => ({ ...previous, query, value: previous.query === query ? previous.value : undefined, settled: historyKey, error: e.name === 'AbortError' ? '' : e.message })) })
    return () => controller.abort()
  }, [request, query, historyKey])
  const refreshBalances = () => setBalanceRevision(r => r + 1)
  // Focus/visibility only: no continuous history or balance polling.
  useEffect(() => {
    let lastCheck = 0
    const refresh = () => {
      if (busy || document.visibilityState !== 'visible' || Date.now() - lastCheck < 1000) return
      lastCheck = Date.now()
      const snapshot = inventorySnapshot(request, query)
      if (!snapshot.balances || Date.now() - snapshot.balances.loadedAt >= inventoryTtl) setBalanceRevision(r => r + 1)
      if (!snapshot.history || Date.now() - snapshot.history.loadedAt >= inventoryTtl) setHistoryRevision(r => r + 1)
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh) }
  }, [request, query, busy])
  const ingredient = balances?.ingredients.find(row => row.id === Number(id))
  const correctionChanged = type === 'Correction' && expectedBalance !== undefined && ingredient && Number(expectedBalance) !== Number(ingredient.balance)
  const preview = ingredient && quantity !== '' && Number.isFinite(Number(quantity)) && Number(quantity) >= 0
    ? type === 'Correction' ? Number(quantity) : Number(ingredient.balance) + Number(quantity) * Number(ingredient.conversion) : undefined
  const changeListing = useCallback((key: string, value: string | number) => {
    setListing(previous => ({ ...previous, [key]: value, page: 1 }))
  }, [])
  async function save() {
    const adjustment = { ingredientId: Number(id), type, quantity, reason, ...(type === 'Correction' ? { expectedBalance } : {}) }
    const key = JSON.stringify(adjustment)
    const attempt = pending?.key === key ? pending : { key, requestId: crypto.randomUUID() }
    setPending(attempt)
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await request<AdjustmentResult>('inventory', { ...adjustment, requestId: attempt.requestId })
      applyInventoryAdjustment(request, result)
      setBalanceState(previous => ({ ...previous, value: previous.value && { ...previous.value, ingredients: previous.value.ingredients.map(i => i.id === result.ingredient.id ? result.ingredient : i) } }))
      setPending(undefined)
      setQuantity('')
      setReason('')
      setExpectedBalance(result.ingredient.balance)
      setMessage(`Inventory updated. Movement #${result.movementId} recorded.`)
      setHistoryRevision(r => r + 1)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  const pagination = history?.pagination
  const pages = Math.max(1, Math.ceil((pagination?.total ?? 0) / listing.pageSize))
  const page = pagination?.page ?? 1
  return <div className="inventory-page stack-20">
    {error && <p role="alert" className="inventory-notice">{error} <button className="btn" disabled={busy || balanceLoading} onClick={refreshBalances}>Refresh balances</button></p>}
    {message && <p role="status" className="inventory-notice">{message}</p>}
    <>
      <section className="card inventory-balances" aria-labelledby="balance-title">
        <div className="inventory-heading"><div><h2 id="balance-title">Stock balances</h2><p className="muted">Available quantities in recipe usage units.</p></div><button className="btn" disabled={busy || balanceLoading} onClick={refreshBalances}>Refresh balances</button></div>
        <div className="inventory-section-status">
          {balances && <p className="muted">Last refreshed: <time dateTime={new Date(balances.loadedAt).toISOString()}>{new Date(balances.loadedAt).toLocaleTimeString()}</time></p>}
          {balanceLoading && <p role="status">Refreshing balances...</p>}
          {balanceState.error && <p role="alert">Balances could not refresh: {balanceState.error} Saved quantities are shown when available.</p>}
        </div>
        <div className="inventory-grid">{balances?.ingredients.map(i => <article className="inventory-stock" key={i.id}>
          <h3>{i.name}</h3><div className="inventory-stock__quantity"><strong>{number(i.balance)}</strong><span>{i.usageUnit}</span></div>
          <p className="muted">1 {i.purchaseUnit} = {number(i.conversion)} {i.usageUnit}</p>
        </article>)}</div>
      </section>
      <form className="card pad-20 inventory-adjustment" onSubmit={e => { e.preventDefault(); void save() }}>
        <div className="inventory-heading"><div><h2>Update stock</h2><p className="muted">Receive a delivery or correct a counted balance.</p></div></div>
        <fieldset disabled={busy || balanceLoading || !balances} className="inventory-form-grid">
          <label>Ingredient<select required value={id} onChange={e => { setId(e.target.value); setQuantity(''); setExpectedBalance(balances?.ingredients.find(i => i.id === Number(e.target.value))?.balance); setPending(undefined) }}><option value="">Choose an ingredient</option>{balances?.ingredients.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
          <label>Action<select value={type} onChange={e => { setType(e.target.value); setQuantity(''); setExpectedBalance(ingredient?.balance); setPending(undefined) }}><option>Restock</option><option>Correction</option></select></label>
          <label>{type === 'Correction' ? 'Set balance to' : 'Quantity received'} ({type === 'Restock' ? ingredient?.purchaseUnit ?? 'purchase units' : ingredient?.usageUnit ?? 'usage units'})<input required type="number" min={type === 'Correction' ? '0' : '0.001'} max="999999999.999" step="0.001" value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
          <label>Reason{type === 'Correction' ? ' (required)' : ' (optional)'}<input required={type === 'Correction'} maxLength={255} value={reason} onChange={e => setReason(e.target.value)} /></label>
          <div className="inventory-preview" aria-live="polite">{ingredient ? <>Current: <strong>{number(ingredient.balance)} {ingredient.usageUnit}</strong>{preview !== undefined && <> → New balance: <strong>{number(preview)} {ingredient.usageUnit}</strong></>}</> : 'Choose an ingredient to preview the balance.'}<p className="muted">{type === 'Correction' ? 'Replaces the current balance with your counted quantity.' : 'Adds the received purchase units using the conversion shown above.'}</p></div>
          {correctionChanged && <div className="inventory-correction-warning" role="alert">Stock changed from {number(expectedBalance!)} to {number(ingredient!.balance)} {ingredient!.usageUnit} while you were counting. Your quantity and reason are preserved. Review the new balance before saving. <button type="button" className="btn" onClick={() => { setExpectedBalance(ingredient!.balance); setPending(undefined); setError('') }}>Use refreshed balance</button></div>}
          <button className="btn btn--primary" disabled={!ingredient}>{busy ? 'Saving…' : type === 'Correction' ? 'Set balance' : 'Save restock'}</button>
        </fieldset>
      </form>
      <section className="card inventory-history" aria-labelledby="movement-title" aria-busy={historyLoading}>
        <div className="inventory-heading"><div><h2 id="movement-title">Stock movements</h2><p className="muted">Track orders, employee adjustments, and opening stock.</p></div><div className="inventory-history-actions">{pagination && <span className="count">{number(pagination.total)} movements</span>}<button className="btn" disabled={busy || historyLoading} onClick={() => { invalidateInventoryHistory(request, query); setHistoryRevision(r => r + 1) }}>Refresh history</button></div></div>
        <fieldset className="inventory-toolbar" disabled={busy}>
          <label>Method<select value={listing.method} onChange={e => changeListing('method', e.target.value)}><option value="all">All methods</option><option value="customer">Customer order</option><option value="employee">Employee change</option><option value="system">System</option></select></label>
          <label>Sort by<select value={listing.sort} onChange={e => changeListing('sort', e.target.value)}><option value="date">Date</option><option value="name">Ingredient name</option><option value="method">Method</option></select></label>
          <label>Direction<select value={listing.direction} onChange={e => changeListing('direction', e.target.value)}><option value="desc">{listing.sort === 'date' ? 'Newest first' : 'Z–A'}</option><option value="asc">{listing.sort === 'date' ? 'Oldest first' : 'A–Z'}</option></select></label>
          <label>Per page<select value={listing.pageSize} onChange={e => changeListing('pageSize', Number(e.target.value))}>{[10,25,50,100].map(n => <option key={n}>{n}</option>)}</select></label>
        </fieldset>
        {historyLoading && <p role="status" className="inventory-loading">Loading movements…</p>}
        {historyError && <p role="alert" className="inventory-loading">History could not refresh: {historyError}</p>}
        <div className="table-wrap"><table className="table inventory-movements"><thead><tr><th scope="col">Date & time</th><th scope="col">Ingredient</th><th scope="col">Change</th><th scope="col">Method / action</th><th scope="col">Details</th></tr></thead><tbody>{history?.movements.map(m => <tr key={m.id}>
          <td><time dateTime={m.at}>{new Date(m.at).toLocaleDateString()}<small>{new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></time></td>
          <td className="strong">{m.ingredient}</td><td><strong className={Number(m.quantity) < 0 ? 'bad' : Number(m.quantity) > 0 ? 'ok' : ''}>{Number(m.quantity) > 0 ? '+' : ''}{number(m.quantity)}</strong><small>{m.unit}</small></td>
          <td><span className="inventory-method">{methodName(m)}</span><small>{actionName(m.type)}</small></td>
          <td className="inventory-details">{m.orderId ? `Order #${m.orderId}` : m.employee ?? 'System'}{m.employee && m.orderId && <small>{m.employee}</small>}{m.reason && <small>{m.reason}</small>}</td>
        </tr>)}{history && !history.movements.length && <tr><td colSpan={5}>No movements match this method.</td></tr>}</tbody></table></div>
        <nav className="inventory-pagination" aria-label="Movement pages"><span aria-live="polite">{pagination?.total ? `${(page - 1) * listing.pageSize + 1}–${Math.min(page * listing.pageSize, pagination.total)} of ${number(pagination.total)}` : '0 movements'} · Page {page} of {pages}</span><div><button className="btn" disabled={historyLoading || busy || !history || page <= 1} onClick={() => setListing(previous => ({ ...previous, page: page - 1 }))}>Previous</button><button className="btn" disabled={historyLoading || busy || !history || page >= pages} onClick={() => setListing(previous => ({ ...previous, page: page + 1 }))}>Next</button></div></nav>
      </section>
    </>
  </div>
}
