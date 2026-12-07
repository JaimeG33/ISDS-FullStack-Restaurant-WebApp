import { useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { StaffHeader, StaffLayout } from '../../components/StaffLayout'
import { Button, Pill } from '../../components/ui'
import { navigate } from '../../lib/router'
import { usePolling } from '../../lib/usePolling'
import { DemoOrders } from './DemoOrders'

export const liveKitchen = import.meta.env.VITE_ENABLE_LIVE_KITCHEN === 'true'
type Status = 'Received' | 'Preparing' | 'Ready'
type Item = { id: number; quantity: number; name: string; variant: string; modId: number | null; modName: string | null; delta: string | null }
type Ticket = { id: number; firstName: string; status: Status; held: boolean; stageDueAt: string | null; items: Item[] }
export interface KitchenQueue {
  employee: { EmployeeID: number; name: string; role: 'Cook' | 'Manager' }
  orders: Ticket[]
}

const columns = [
  { status: 'Received', label: 'New', tone: 'blue', next: 'Preparing', action: 'Start preparing' },
  { status: 'Preparing', label: 'Preparing', tone: 'warn', next: 'Ready', action: 'Mark ready' },
  { status: 'Ready', label: 'Ready for pickup', tone: 'ok', next: 'Picked up', action: 'Mark picked up' },
] as const

export function ActiveOrders({ openId }: { openId?: number }) {
  return liveKitchen ? <KitchenOrders openId={openId} /> : <DemoOrders openId={openId} />
}

function KitchenOrders({ openId }: { openId?: number }) {
  const auth = useAuth()
  const [query, setQuery] = useState('')
  const [pending, setPending] = useState(false)
  const [actionError, setActionError] = useState('')
  const queue = usePolling(signal => auth.accountRequest<KitchenQueue>('/api/staff/orders', { signal }), () => false, auth.user?.userId ?? '')
  const orders = queue.value?.orders ?? []
  const open = orders.find(order => order.id === openId)
  async function transition(order: Ticket, action: 'advance' | 'hold' | 'resume' | 'cancel') {
    if (action === 'cancel' && !window.confirm(`Cancel order #${order.id}?`)) return
    const column = columns.find(value => value.status === order.status)!
    setPending(true)
    setActionError('')
    try {
      await auth.accountRequest(`/api/staff/orders/${order.id}/transition`, {
        method: 'POST', body: JSON.stringify({ expected: order.status, action, next: 'next' in column ? column.next : undefined }),
      })
      if ((action === 'cancel' || column.next === 'Picked up') && openId === order.id) navigate('/staff/orders')
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update the ticket.')
    } finally {
      queue.refresh()
      setPending(false)
    }
  }
  function actions(order: Ticket) {
    const column = columns.find(value => value.status === order.status)!
    const disabled = pending || Boolean(queue.error)
    return <div className="kitchen-actions">
      {'action' in column && <>
        <Button size="sm" disabled={disabled} onClick={() => void transition(order, 'advance')}>{column.action}</Button>
        {order.status !== 'Ready' && <Button size="sm" className={order.held ? 'kitchen-action--resume' : 'kitchen-action--hold'} disabled={disabled}
          onClick={() => void transition(order, order.held ? 'resume' : 'hold')}>
          {order.held ? 'Resume normal estimate' : 'Hold'}
        </Button>}
      </>}
      <Button size="sm" className="kitchen-action--cancel" disabled={disabled} onClick={() => void transition(order, 'cancel')}>Cancel order</Button>
    </div>
  }
  return <StaffLayout active="orders" operational identity={queue.value?.employee}>
    <StaffHeader title="Active orders">
      <input className="field__input search" placeholder="Search order #" aria-label="Search order number" value={query} onChange={event => setQuery(event.target.value)} />
    </StaffHeader>
    {(queue.error || actionError) && <p className="info-box" role="alert">{actionError || queue.error} <button onClick={queue.refresh}>Refresh</button></p>}
    {!queue.value && !queue.error && <p role="status">Loading kitchen orders…</p>}
    {queue.value && <div className="board">{columns.map(column => {
      const tickets = orders.filter(order => order.status === column.status && String(order.id).includes(query.trim()))
      return <section className="board__col" key={column.status} aria-label={column.label}>
        <div className="board__head"><Pill tone={column.tone}>{column.label}</Pill><span className="count">{tickets.length}</span></div>
        {tickets.map(order => <article className="ticket card" key={order.id}>
          <a href={`#/staff/orders/${order.id}`}><strong>#{order.id} · {order.firstName}</strong></a>
          {order.held ? <Pill tone="warn">On hold</Pill> : order.status === 'Preparing' && order.stageDueAt &&
            <p className="muted small">Estimated pickup {new Date(order.stageDueAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>}
          {actions(order)}
        </article>)}
        {!tickets.length && <p className="muted small board__empty">Nothing here.</p>}
      </section>
    })}</div>}
    {open && <aside className="drawer" role="dialog" aria-label={`Order ${open.id}`}>
      <div className="row-between"><h2>Order #{open.id}</h2><a href="#/staff/orders">Close</a></div>
      <ul>{[...new Map(open.items.map(item => [item.id, item])).values()].map(item => <li key={item.id}>
        <strong>{item.quantity} × {item.name} · {item.variant}</strong>
        {open.items.filter(mod => mod.id === item.id && mod.modId !== null).map(mod =>
          <div key={mod.modId}>{mod.modName} ({mod.delta})</div>)}
      </li>)}</ul>
      {actions(open)}
    </aside>}
  </StaffLayout>
}
