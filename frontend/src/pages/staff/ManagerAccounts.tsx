import { useEffect, useState } from 'react'
import type { ManagerRequest } from './ManagerWorkspace'

type Account = { id: string; email: string; name: string; status: string; role: string }

export function ManagerAccounts({ request }: { request: ManagerRequest }) {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [search, setSearch] = useState('')
  const [revision, refresh] = useState(0)
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void request<{ accounts: Account[] }>('accounts', undefined, { signal })
      .then(result => {
        if (!signal.aborted) {
          setAccounts(result.accounts)
          setMessage(`${result.accounts.length} registered accounts`)
        }
      })
      .catch(e => { if (!signal.aborted) setError(e.message) })
      .finally(() => { if (!signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [request, revision])

  async function grant(account: Account, role: 'Cook' | 'Manager') {
    const detail = role === 'Manager' ? 'Managers can change the menu, manage inventory, view sales and grant other people staff access.' : 'Cooks can view and update kitchen orders.'
    if (!window.confirm(`Grant ${role} access to ${account.email}?\n\n${detail}`)) return
    setBusy(true)
    setError('')
    setMessage('Saving access…')
    try {
      await request('accounts', { id: account.id, email: account.email, role })
      setAccounts(rows => rows.map(row => row.id === account.id ? { ...row, role } : row))
      setMessage(`${account.email} can now sign in to the employee site as a ${role}.`)
    } catch (e) {
      setMessage('')
      setError(e instanceof Error ? e.message : 'Could not grant access.')
    } finally {
      setBusy(false)
    }
  }

  const term = search.trim().toLowerCase()
  const visible = accounts.filter(a => [a.name, a.email, a.role].some(s => s.toLowerCase().includes(term)))
  return <section className="card accounts">
    <div className="inventory-heading">
      <div><h2>Registered accounts</h2><p className="muted">Check the email address before granting access. Only confirmed accounts with verified email can receive access.</p></div>
      <button className="btn" disabled={busy} onClick={() => {
        setError('')
        setMessage('Loading accounts…')
        setBusy(true)
        refresh(n => n + 1)
      }}>Refresh</button>
    </div>
    <div className="accounts-tools">
      <label>Search <input type="search" placeholder="Name, email or role" value={search} onChange={e => setSearch(e.target.value)} /></label>
      <p role="status">{message || (busy ? 'Loading accounts…' : '')}</p>
      {error && <p role="alert">{error}</p>}
      {!busy && !error && !visible.length && <p>No matching accounts.</p>}
    </div>
    {visible.map(a => <article className="account-row" key={a.id}>
      <div><strong>{a.email || 'No email address'}</strong>{a.name && <div>{a.name}</div>}</div>
      <span>{a.role}{a.status !== 'Active' && ` · ${a.status}`}</span>
      {a.status === 'Active' && <>
        {a.role === 'Customer' && <button className="btn" disabled={busy} onClick={() => void grant(a, 'Cook')}>Grant Cook</button>}
        {['Customer', 'Cook'].includes(a.role) && <button className="btn" disabled={busy} onClick={() => void grant(a, 'Manager')}>Grant Manager</button>}
      </>}
    </article>)}
  </section>
}
