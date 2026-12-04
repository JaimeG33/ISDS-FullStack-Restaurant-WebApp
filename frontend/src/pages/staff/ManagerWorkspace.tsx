import { cachedRead, clearManager } from '../../state/manager-cache'
import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import {
  StaffHeader,
  StaffLayout,
  type StaffSection,
} from '../../components/StaffLayout'
import { ManagerMenu } from './ManagerMenu'
import { ManagerSales } from './ManagerSales'

export type ManagerRequest = <T>(path: string, body?: object) => Promise<T>
type Identity = { name: string; role: string }

export function ManagerWorkspace({
  section,
}: {
  section: Exclude<StaffSection, 'orders'>
}) {
  const { accountRequest } = useAuth()
  const [identity, setIdentity] = useState<Identity>()
  const [error, setError] = useState('')
  const request: ManagerRequest = useCallback(
    async <T,>(path: string, body?: object) => {
      const load = () =>
        accountRequest<T>(
          '/api/manager/' + path,
          body ? { method: 'POST', body: JSON.stringify(body) } : undefined,
        )
      try {
        if (!body && ['session', 'menu/overview', 'menu/images'].includes(path))
          return await cachedRead(accountRequest, path, load)
        const value = await load()
        if (body && path.startsWith('menu/')) clearManager(accountRequest)
        return value
      } catch (e) {
        clearManager(accountRequest)
        throw e
      }
    },
    [accountRequest],
  )
  useEffect(() => {
    let active = true
    void cachedRead(accountRequest, 'session', () =>
      accountRequest<{ employee: Identity }>('/api/manager/session'),
    )
      .then((r) => {
        if (active) setIdentity(r.employee)
      })
      .catch((e) => {
        clearManager(accountRequest)
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [accountRequest])
  const title = {
    menu: 'Alter Menu',
    inventory: 'Inventory',
    sales: 'Past sales',
    reports: 'Reports',
  }[section]
  if (!identity)
    return (
      <StaffLayout active="orders" operational>
        <StaffHeader title={title} />
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          <p role="status">Checking manager access…</p>
        )}
      </StaffLayout>
    )
  return (
    <StaffLayout active={section} operational identity={identity}>
      <StaffHeader title={title} />
      <div className="manager-panel">
        {section === 'menu' ? (
          <ManagerMenu request={request} />
        ) : section === 'inventory' ? (
          <ManagerInventory request={request} />
        ) : (
          <ManagerSales request={request} reports={section === 'reports'} />
        )}
      </div>
    </StaffLayout>
  )
}

type Inventory = {
  ingredients: {
    id: number
    name: string
    usageUnit: string
    purchaseUnit: string
    conversion: string
    balance: string
  }[]
  movements: {
    id: number
    ingredient: string
    unit: string
    quantity: string
    type: string
    reason: string | null
    at: string
    employee: string | null
    orderId: number | null
  }[]
}
function ManagerInventory({ request }: { request: ManagerRequest }) {
  const [data, setData] = useState<Inventory>()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [id, setId] = useState('')
  const [type, setType] = useState('Restock')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<{ key: string; requestId: string }>()
  const reload = useCallback(
    async function reload() {
      try {
        setData(await request<Inventory>('inventory'))
      } catch (e) {
        setError((e as Error).message)
      }
    },
    [request],
  )
  useEffect(() => {
    let active = true
    void request<Inventory>('inventory').then(result => {
      if (active) setData(result)
    }).catch(error => {
      if (active) setError(error.message)
    })
    return () => { active = false }
  }, [request])
  const ingredient = data?.ingredients.find((row) => row.id === Number(id))
  async function save() {
    const adjustment = { ingredientId: Number(id), type, quantity, reason }
    const key = JSON.stringify(adjustment)
    const attempt =
      pending?.key === key ? pending : { key, requestId: crypto.randomUUID() }
    setPending(attempt)
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await request('inventory', {
        ...adjustment,
        requestId: attempt.requestId,
      })
      setPending(undefined)
      setQuantity('')
      setReason('')
      setMessage('Adjustment saved.')
      await reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="stack-20">
      {error && (
        <p role="alert">
          {error} <button onClick={() => void reload()}>Refresh</button>
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!data && !error && <p role="status">Loading inventory…</p>}
      {data && (
        <>
          <form
            className="card pad-20 stack-10"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <h2>Stock adjustment</h2>
            <fieldset disabled={busy} className="stack-10">
              <label>
                Ingredient{' '}
                <select
                  required
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                >
                  <option value="">Choose an ingredient</option>
                  {data.ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Action{' '}
                <select value={type} onChange={(e) => setType(e.target.value)}>
                  <option>Restock</option>
                  <option>Correction</option>
                </select>
              </label>
              {ingredient && (
                <p>
                  {ingredient.purchaseUnit} = {ingredient.conversion}{' '}
                  {ingredient.usageUnit}
                </p>
              )}
              <label>
                Quantity (
                {type === 'Restock'
                  ? (ingredient?.purchaseUnit ?? 'purchase units')
                  : (ingredient?.usageUnit ?? 'usage units')}
                )
                <input
                  required
                  type="number"
                  step="0.001"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </label>
              <label>
                Reason{' '}
                <input
                  required={type === 'Correction'}
                  maxLength={255}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button className="btn btn--primary">Save adjustment</button>
            </fieldset>
          </form>
          <section className="card pad-20">
            <h2>Balances</h2>
            <ul>
              {data.ingredients.map((i) => (
                <li key={i.id}>
                  {i.name} · {i.balance} {i.usageUnit}
                </li>
              ))}
            </ul>
          </section>
          <section className="card pad-20">
            <h2>Recent movements</h2>
            <ul>
              {data.movements.map((m) => (
                <li key={m.id}>
                  {new Date(m.at).toLocaleString()} · {m.ingredient} ·{' '}
                  {m.quantity} {m.unit} · {m.type}
                  {m.employee && ' · ' + m.employee}
                  {m.orderId && ' · Order #' + m.orderId}
                  {m.reason && ' · ' + m.reason}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
