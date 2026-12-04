import {clearManager} from '../state/manager-cache'
import { liveKitchen } from './staff/ActiveOrders'
import { useEffect, useState, type FormEvent } from 'react'
import { AccountApiError } from '../auth/AccountApiError'
import { type AccountOrder, type AccountProfile, useAuth } from '../auth/AuthProvider'
import { Button, Field } from '../components/ui'
import { NavBar, SiteFooter } from '../components/NavBar'
import { navigate } from '../lib/router'

type Mode = 'signIn' | 'signUp' | 'confirm' | 'forgot' | 'reset'

function money(value: string) {
  const amount = Number(value)
  return Number.isFinite(amount) ? `$${amount.toFixed(2)}` : '$0.00'
}

export function Account() {
  const auth = useAuth()
  const [mode, setMode] = useState<Mode>('signIn')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [profile, setProfile] = useState<AccountProfile | null>(null)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [orders, setOrders] = useState<AccountOrder[]>([])
  const [accountLoading, setAccountLoading] = useState(false)

  const loadAccount = async () => {
    setAccountLoading(true)
    setError('')
    try {
      const saved = await auth.accountRequest<AccountProfile>('/api/account/me')
      setProfile(saved)
      setFirstName(saved.FName)
      setLastName(saved.LName)
      setPhone(saved.Phone ?? '')
      const history = await auth.accountRequest<{ orders: AccountOrder[] }>('/api/account/me/orders')
      setOrders(history.orders)
    } catch (reason) {
      if (reason instanceof AccountApiError && reason.status === 404 && reason.code === 'PROFILE_REQUIRED') {
        setProfile(null)
        setOrders([])
      } else setError(reason instanceof Error ? reason.message : 'Account information is unavailable.')
    } finally { setAccountLoading(false) }
  }

  useEffect(() => {
    if (auth.user) void loadAccount()
    else { setProfile(null); setOrders([]) }
    // Auth identity is the only trigger; loadAccount intentionally uses the current provider request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.user?.userId])

  const run = async (action: () => Promise<void>, successMessage?: string) => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action()
      if (successMessage) setMessage(successMessage)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The request could not be completed.')
    } finally { setBusy(false) }
  }

  const submitAuth = (event: FormEvent) => {
    event.preventDefault()
    if (mode === 'signIn') void run(() => auth.signIn(email, password))
    else if (mode === 'signUp') void run(async () => { await auth.signUp(email, password); setMode('confirm'); setMessage('Check your email for the confirmation code.') })
    else if (mode === 'confirm') void run(async () => {
      await auth.confirmSignUp(email, code)
      try {
        await auth.signIn(email, password)
      } catch {
        setMode('signIn')
        setMessage('Email confirmed. Sign in to complete your profile.')
      }
    })
    else if (mode === 'forgot') void run(async () => { await auth.requestPasswordReset(email); setMode('reset'); setMessage('Check your email for a password reset code.') })
    else void run(async () => { await auth.confirmPasswordReset(email, code, password); setMode('signIn'); setMessage('Password updated. Sign in to continue.') })
  }

  const saveProfile = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const creatingProfile = !profile
      const saved = await auth.accountRequest<AccountProfile>('/api/account/me', {
        method: 'PUT',
        body: JSON.stringify({ FName: firstName, LName: lastName, Phone: phone || null }),
      })
      setProfile(saved)
      if (creatingProfile) {
        navigate('/')
        return
      }
      setMessage('Your profile is saved.')
      try {
        const history = await auth.accountRequest<{ orders: AccountOrder[] }>('/api/account/me/orders')
        setOrders(history.orders)
      } catch {
        setError('Your profile was saved, but order history could not be loaded.')
      }
    })
  }

  const titles: Record<Mode, string> = {
    signIn: 'Welcome back',
    signUp: 'Create your account',
    confirm: 'Verify your email',
    forgot: 'Reset your password',
    reset: 'Choose a new password',
  }
  const descriptions: Record<Mode, string> = {
    signIn: 'Sign in to manage your profile and view your orders.',
    signUp: 'Start with your email and a password. You’ll verify your email next.',
    confirm: 'Enter the code sent to your email to continue to your profile.',
    forgot: 'We’ll email you a code to reset your password.',
    reset: 'Enter your email code and choose a new password.',
  }

  return (
    <div className="page">
      <NavBar active="account" />
      <main className="section account-page">
        <section className={`card account-card account-card--${auth.user ? 'profile' : mode}`}>
        <div className="stack-8">
          <p className="eyebrow">CUSTOMER ACCOUNT</p>
          <h1 className="display page-title page-title--30">{auth.user ? profile ? 'Your account' : 'Complete your profile' : titles[mode]}</h1>
          <p className="muted small">{auth.user ? profile ? 'Manage your profile and view orders placed while signed in.' : 'Add your name to finish setting up your account.' : descriptions[mode]}</p>
        </div>

        {!auth.user && <div className="account-stage" aria-live="polite">
          <span className="account-stage__marker">{mode === 'signIn' ? 'SIGN IN' : mode === 'signUp' ? 'STEP 1 OF 3' : mode === 'confirm' ? 'STEP 2 OF 3' : 'PASSWORD HELP'}</span>
          <span>{mode === 'signIn' ? 'Already have an account?' : mode === 'signUp' ? 'Your login details' : mode === 'confirm' ? 'Check your inbox' : 'Account recovery'}</span>
        </div>}

        {!auth.configured && <div className="info-box" role="status">Customer sign-in is not configured in this environment.</div>}
        {error && <p className="info-box account-error" role="alert">{error}</p>}
        {message && <p className="info-box" role="status">{message}</p>}

        {auth.loading || accountLoading ? <p className="muted" role="status">Loading account…</p> : auth.user && error ? (
          <div className="stack-12"><p className="muted small">We could not load your account details.</p><Button variant="secondary" onClick={() => void loadAccount()}>Retry</Button></div>
        ) : auth.user ? (
          <div className="stack-20">
            <div className="row-between">
              <p className="small muted">Signed in as <strong>{auth.user.username}</strong></p>
              <button className="text-btn" type="button" onClick={() => void run(auth.signOut)}>Sign out</button>
            </div>
            <form className="stack-14" onSubmit={saveProfile}>
              <div className="account-profile-heading"><span className="account-stage__marker">{profile ? 'PROFILE' : 'STEP 3 OF 3'}</span><h2 className="h-20">{profile ? 'Profile' : 'Your details'}</h2></div>
              <div className="account-name-row">
                <Field label="First name" autoComplete="given-name" maxLength={100} required value={firstName} onChange={event => setFirstName(event.target.value)} />
                <Field label="Last name" autoComplete="family-name" maxLength={100} required value={lastName} onChange={event => setLastName(event.target.value)} />
              </div>
              <Field label="Phone (optional)" type="tel" autoComplete="tel" maxLength={15} value={phone} onChange={event => setPhone(event.target.value)} />
              <Button type="submit" disabled={busy}>{busy ? 'Saving…' : profile ? 'Save profile' : 'Create profile'}</Button>
            </form>
            {profile && <section className="stack-12">
              <div className="row-between"><h2 className="h-20">Order history</h2><button className="text-btn" type="button" onClick={() => void loadAccount()}>Refresh</button></div>
              {!orders.length ? <p className="muted small">No orders are linked to this account yet. Guest orders are not linked automatically.</p> : orders.map(order => (
                <article className="card account-order" key={order.orderId}>
                  <div className="row-between"><strong>{liveKitchen ? <a href={`#/order/${order.orderId}`}>Order #{order.orderId}</a> : `Order #${order.orderId}`}</strong><span className="pill pill--blue">{order.status}</span></div>
                  <p className="muted small">{order.orderDate.replace('T', ' ')} · Total {money(order.total)}</p>
                  <ul className="account-order__items">{order.items.map(item => <li key={item.orderItemId}>
                    <span><strong>{item.quantity} × {item.name}</strong> · {item.variant}</span>
                    <span>{money(item.totalItemPrice)}</span>
                    {!!item.customizations.length && <small className="muted">{item.customizations.map(mod => `${mod.quantityDelta.startsWith('-') ? 'No ' : 'Extra '}${mod.name}`).join(', ')}</small>}
                  </li>)}</ul>
                </article>
              ))}
            </section>}
            {import.meta.env.VITE_ENABLE_DEMO_STAFF_ENROLLMENT === 'true' && <DemoStaffAccess key={auth.user.userId} />}
          </div>
        ) : (
          <form className="stack-14" onSubmit={submitAuth}>
            <Field label="Email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} />
            {(mode === 'signIn' || mode === 'signUp' || mode === 'reset') && <label className="field">
              <span className="field__label">{mode === 'reset' ? 'New password' : 'Password'}</span>
              <span className="account-password">
                <input className="field__input" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'} minLength={12} required value={password} onChange={event => setPassword(event.target.value)} />
                <button type="button" className="account-password__toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? 'Hide' : 'Show'}</button>
              </span>
            </label>}
            {(mode === 'confirm' || mode === 'reset') && <Field label="Email code" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={event => setCode(event.target.value)} />}
            <Button type="submit" disabled={!auth.configured || busy}>{busy ? 'Please wait…' : ({ signIn: 'Sign in', signUp: 'Create account', confirm: 'Confirm email', forgot: 'Send reset code', reset: 'Update password' }[mode])}</Button>
            <div className="row-8 account-switches">
              {mode === 'signIn' && <><button type="button" className="text-btn" onClick={() => { setError(''); setMessage(''); setMode('signUp') }}>Create an account</button><button type="button" className="text-btn" onClick={() => { setError(''); setMessage(''); setMode('forgot') }}>Forgot password?</button></>}
              {mode === 'signUp' && <button type="button" className="text-btn" onClick={() => setMode('signIn')}>Already registered? Sign in</button>}
              {mode === 'confirm' && <button type="button" className="text-btn" onClick={() => void run(() => auth.resendCode(email), 'A new confirmation code was sent.')}>Resend code</button>}
              {mode !== 'signIn' && <button type="button" className="text-btn" onClick={() => { setError(''); setMessage(''); setMode('signIn') }}>Back to sign in</button>}
            </div>
          </form>
        )}
        <a href="#/menu" className="link">← Back to the menu</a>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}

type DemoRole = 'Customer only' | 'Cook' | 'Manager'

function DemoStaffAccess() {
  const { accountRequest } = useAuth()
  const [role, setRole] = useState<DemoRole>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void accountRequest<{ role: DemoRole }>('/api/account/staff-role', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setRole(result.role) })
      .catch(reason => { if (!controller.signal.aborted) setError(reason.message) })
    return () => controller.abort()
  }, [accountRequest])
  async function choose(next: 'Cook' | 'Manager') {
    setBusy(true)
    setError('')
    try {
      clearManager(accountRequest)
      const result = await accountRequest<{ role: DemoRole }>('/api/account/staff-role', {
        method: 'POST', body: JSON.stringify({ role: next }),
      })
      setRole(result.role)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update staff access.')
    } finally {
      setBusy(false)
    }
  }
  return <section className="stack-12">
    <h2 className="h-20">Demo staff access</h2>
    <p role="status">{role ? `Current role: ${role}` : error ? 'Current role unavailable' : 'Checking your role…'}</p>
    <div className="row-8">
      <Button type="button" variant="secondary" disabled={busy || role === 'Cook'} onClick={() => void choose('Cook')}>Become Cook</Button>
      <Button type="button" disabled={busy || role === 'Manager'} onClick={() => void choose('Manager')}>Become Manager</Button>
    </div>
    {error && <p role="alert">{error}</p>}
    {role && role !== 'Customer only' && <a href="#/staff/orders">Open kitchen</a>}
  </section>
}
