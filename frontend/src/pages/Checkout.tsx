import { useCatalog } from '../state/catalog'
import { cartIssue } from '../lib/catalog-cart'
import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { checkoutCart, newGuestAccessToken, quoteCart, simulatedCheckoutEnabled, submitGuestCheckout, type ServerQuote } from '../lib/checkout-api'
import { NavBar, SiteFooter } from '../components/NavBar'
import { Button, Field, LinkButton } from '../components/ui'
import { money } from '../data/menu'
import { linePrice, recapLabel, totals } from '../lib/order'
import { navigate } from '../lib/router'
import { useStore } from '../state/store'

interface Form {
  name: string
  phone: string
  zip: string
}

const digits = (s: string) => s.replace(/\D/g, '')

function validate(f: Form): Partial<Record<keyof Form, string>> {
  const e: Partial<Record<keyof Form, string>> = {}
  if (f.name.trim().length < 2) e.name = 'Enter the name for pickup.'
  if (digits(f.phone).length !== 10) e.phone = 'Enter a 10-digit phone number.'
  if (!/^\d{5}$/.test(f.zip)) e.zip = '5 digits.'
  return e
}

const formatPhone = (v: string) => {
  const d = digits(v).slice(0, 10)
  if (d.length < 4) return d
  if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`
}
/** C5 · Checkout — UC 2.2 steps 2–5. Payment is SIMULATED: nothing is charged or sent anywhere. */
export function Checkout() {
  if (simulatedCheckoutEnabled) return <SimulatedCheckout />
  return <DemoCheckout />
}

function DemoCheckout() {
  const { data } = useCatalog()
  const { cart, placeOrder } = useStore()
  const [mode, setMode] = useState<'guest' | 'signin'>('guest')
  const [form, setForm] = useState<Form>({ name: '', phone: '', zip: '' })
  const [touched, setTouched] = useState(false)
  const [paying, setPaying] = useState(false)
  const blocked = cart.some(line => cartIssue(line, data?.items))
  const t = totals(cart)
  const errors = validate(form)
  const show = (k: keyof Form) => (touched ? errors[k] : undefined)

  const set = (k: keyof Form, fmt?: (v: string) => string) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: fmt ? fmt(e.target.value) : e.target.value }))

  const pay = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (Object.keys(errors).length || cart.length === 0 || blocked) return
    setPaying(true)
    // Local demo receipt while database-backed checkout is disabled.
    window.setTimeout(() => {
      try {
        const id = placeOrder({ name: form.name, phone: form.phone })
        navigate(`/order/${id}`)
      } finally { setPaying(false) }
    }, 900)
  }

  if (cart.length === 0) {
    return (
      <div className="page">
        <NavBar steps="checkout" />
        <main className="section">
          <div className="card empty">
            <p>Your cart is empty, so there is nothing to pay for yet.</p>
            <LinkButton href="#/menu">Browse the menu</LinkButton>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="page">
      <NavBar steps="checkout" />
      <form className="section two-col two-col--checkout" onSubmit={pay} noValidate>
        <div className="two-col__main stack-22">
          <h1 className="display page-title">Checkout</h1>
          <div className="segmented" role="group" aria-label="Guest or sign in">
            <button type="button" aria-pressed={mode === 'guest'} onClick={() => setMode('guest')}>
              Continue as guest
            </button>
            <button type="button" aria-pressed={mode === 'signin'} onClick={() => setMode('signin')}>
              Sign in
            </button>
          </div>
          {mode === 'signin' && (
            <p className="info-box">Customer accounts aren't built yet in this prototype — continue as a guest for now.</p>
          )}

          <fieldset className="stack-12">
            <legend className="eyebrow">Pickup contact</legend>
            <div className="row-14">
              <Field label="Full name" autoComplete="name" value={form.name} onChange={set('name')} error={show('name')} placeholder="Jordan Lee" />
              <Field
                label="Phone number"
                type="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={set('phone', formatPhone)}
                error={show('phone')}
                placeholder="(555) 214-7788"
              />
            </div>
            <p className="muted small">Order tracking is available on the confirmation page.</p>
          </fieldset>

          <fieldset className="stack-12">
            <legend className="eyebrow">Pickup details</legend>
            <Field label="ZIP code" inputMode="numeric" autoComplete="postal-code" value={form.zip} onChange={set('zip', (v) => digits(v).slice(0, 5))} error={show('zip')} placeholder="ZIP" />
            <p className="info-box">This checkout creates a local demo receipt. The database-backed fake-card checkout will be enabled after its database setup is complete.</p>
          </fieldset>
        </div>

        <aside className="card summary">
          {blocked && <p role="alert" className="info-box">Your selections need review. <a href="#/cart">Return to your cart</a>.</p>}
          <h2 className="display summary__title">Order recap</h2>
          {cart.map((l) => (
            <div key={l.key} className="recap-row">
              <span>{recapLabel(l)}</span>
              <span>{money(linePrice(l))}</span>
            </div>
          ))}
          <hr className="divider" />
          <div className="sum-row">
            <span>Subtotal</span>
            <span>{money(t.subtotal)}</span>
          </div>
          <div className="sum-row">
            <span>Tax</span>
            <span>{money(t.tax)}</span>
          </div>
          <div className="sum-row sum-row--total">
            <span>Total</span>
            <span>{money(t.total)}</span>
          </div>
          <Button type="submit" block disabled={paying || blocked}>
            {paying ? 'Creating demo order…' : `Create demo order · ${money(t.total)}`}
          </Button>
          {touched && Object.keys(errors).length > 0 && (
            <p className="field__error" role="alert">
              Check the highlighted fields.
            </p>
          )}
          <p className="demo-note">Demo checkout: no payment is processed and no order is saved to the database.</p>
        </aside>
      </form>
      <SiteFooter />
    </div>
  )
}

/** Database-backed checkout using only two explicitly fake card numbers. */
function SimulatedCheckout() {
  const { data } = useCatalog()
  const { cart, clearCart } = useStore()
  const auth = useAuth()
  const [mode, setMode] = useState<'guest' | 'signin'>('guest')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [zip, setZip] = useState('')
  const [cardName, setCardName] = useState('')
  const [cardNumber, setCardNumber] = useState('')
  const [expiry, setExpiry] = useState('')
  const [securityCode, setSecurityCode] = useState('')
  const [quote, setQuote] = useState<ServerQuote | null>(null)
  const [quoteError, setQuoteError] = useState('')
  const [error, setError] = useState('')
  const [paying, setPaying] = useState(false)
  const blocked = cart.some(line => cartIssue(line, data?.items))
  const cartKey = JSON.stringify(checkoutCart(cart))

  useEffect(() => {
    if (blocked || !cart.length) return
    const controller = new AbortController()
    void quoteCart(cart, controller.signal).then(value => { setQuote(value); setQuoteError('') }).catch(() => { if (!controller.signal.aborted) { setQuote(null); setQuoteError('Could not verify the current menu prices. Try again.') } })
    return () => controller.abort()
  }, [cartKey, blocked, cart])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (!quote || blocked || paying || auth.loading) return
    const card = digits(cardNumber)
    const simulation = card === '0000000000000001' ? 'SIM-APPROVE' : card === '0000000000000002' ? 'SIM-DECLINE' : null
    if (!firstName.trim() || !lastName.trim() || digits(phone).length !== 10 || !/^\d{5}$/.test(zip) || !cardName.trim() || !/^\d{2}\/\d{2}$/.test(expiry) || !/^\d{3,4}$/.test(securityCode) || !simulation) {
      setError('Complete all fields using one of the two fake card numbers shown below.')
      return
    }
    if (!auth.user && mode === 'signin') { setError('Sign in before placing an account order, or continue as guest.'); return }
    setPaying(true)
    void (async () => {
      const storageKey = 'burgerlab-step3-pending-checkout'
      type Pending = { cartKey: string; requestId: string; guestAccessToken: string }
      let pending: Pending | null = null
      try { pending = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Pending | null } catch { /* Start a fresh request. */ }
      if (!pending || pending.cartKey !== cartKey) {
        pending = { cartKey, requestId: crypto.randomUUID(), guestAccessToken: newGuestAccessToken() }
        try { sessionStorage.setItem(storageKey, JSON.stringify(pending)) } catch { /* The in-flight request still has its key. */ }
      }
      const body = { requestId: pending.requestId, guestAccessToken: pending.guestAccessToken, contact: { firstName, lastName, phone }, cart: checkoutCart(cart), simulation, acceptedTotal: quote.total }
      try {
        const response = auth.user ? { status: 200, data: await auth.accountRequest<Record<string, unknown>>('/api/account/checkout', { method: 'POST', body: JSON.stringify(body) }) } : await submitGuestCheckout(body)
        if (response.status === 409 && response.data.code === 'QUOTE_CHANGED' && response.data.quote) { setQuote(response.data.quote as ServerQuote); setError('The order total changed. Review it before trying again.'); return }
        if (response.status !== 200) { setError(typeof response.data.message === 'string' ? response.data.message : 'Checkout could not be completed.'); return }
        const orderId = response.data.orderId
        const token = response.data.guestAccessToken
        if (typeof orderId !== 'number' || typeof token !== 'string') throw new Error('The order response was incomplete.')
        try { sessionStorage.removeItem(storageKey) } catch { /* Ignore storage failures. */ }
        clearCart()
        if (auth.user && import.meta.env.VITE_ENABLE_LIVE_KITCHEN === 'true') {
          navigate(`/order/${orderId}`)
        } else {
          navigate(`/order/${orderId}/${token}`)
        }
      } catch (reason) { setError(reason instanceof Error ? reason.message : 'Checkout is temporarily unavailable.') }
      finally { setPaying(false) }
    })()
  }

  if (!cart.length) return <div className="page"><NavBar steps="checkout" /><main className="section"><div className="card empty"><p>Your cart is empty.</p><LinkButton href="#/menu">Browse the menu</LinkButton></div></main></div>
  return <div className="page">
    <NavBar steps="checkout" />
    <form className="section two-col two-col--checkout" onSubmit={submit} noValidate>
      <div className="two-col__main stack-22">
        <h1 className="display page-title">Checkout</h1>
        {auth.loading ? <p className="info-box">Checking your sign-in…</p> : auth.user ? <p className="info-box">This order will be saved to your account.</p> : <>
          <div className="segmented" role="group" aria-label="Guest or signed-in order">
            <button type="button" aria-pressed={mode === 'guest'} onClick={() => setMode('guest')}>Continue as guest</button>
            <button type="button" aria-pressed={mode === 'signin'} onClick={() => setMode('signin')}>Sign in</button>
          </div>
          {mode === 'signin' && <p className="info-box">Sign in on <a className="link" href="#/account">your account page</a>, then return to checkout.</p>}
        </>}
        <fieldset className="stack-12"><legend className="eyebrow">Pickup contact</legend>
          <div className="row-14"><Field label="First name" autoComplete="given-name" maxLength={100} value={firstName} onChange={e => setFirstName(e.target.value)} /><Field label="Last name" autoComplete="family-name" maxLength={100} value={lastName} onChange={e => setLastName(e.target.value)} /></div>
          <Field label="Phone number" type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(formatPhone(e.target.value))} placeholder="(555) 214-7788" />
        </fieldset>
        <fieldset className="stack-12"><legend className="eyebrow">Fake card for class demo</legend>
          <p className="info-box">No real payment is processed. Use <strong>0000 0000 0000 0001</strong> to approve or <strong>0000 0000 0000 0002</strong> to decline. Do not enter a real card.</p>
          <Field label="Name on card" autoComplete="off" value={cardName} onChange={e => setCardName(e.target.value)} />
          <Field label="Fake card number" inputMode="numeric" autoComplete="off" maxLength={19} value={cardNumber} onChange={e => setCardNumber(e.target.value.replace(/[^\d ]/g, '').slice(0, 19))} placeholder="0000 0000 0000 0001" />
          <div className="row-14"><Field label="Expiration (MM/YY)" autoComplete="off" maxLength={5} value={expiry} onChange={e => setExpiry(e.target.value)} placeholder="12/30" /><Field label="Security code" type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={securityCode} onChange={e => setSecurityCode(e.target.value.replace(/\D/g, ''))} placeholder="123" /></div>
          <Field label="Billing ZIP code" inputMode="numeric" autoComplete="off" maxLength={5} value={zip} onChange={e => setZip(digits(e.target.value).slice(0, 5))} />
          <p className="muted small">Card fields stay on this page. Only the selected fake approval or decline case is sent to the backend.</p>
        </fieldset>
      </div>
      <aside className="card summary">
        {blocked && <p role="alert" className="info-box">Your selections need review. <a href="#/cart">Return to your cart</a>.</p>}
        <h2 className="display summary__title">Order recap</h2>
        {cart.map(line => <div key={line.key} className="recap-row"><span>{recapLabel(line)}</span><span>{money(linePrice(line))}</span></div>)}
        <hr className="divider" />
        <div className="sum-row"><span>Subtotal</span><span>{quote ? money(Number(quote.subtotal)) : 'Checking…'}</span></div>
        <div className="sum-row"><span>Tax</span><span>{quote ? money(Number(quote.tax)) : 'Checking…'}</span></div>
        <div className="sum-row sum-row--total"><span>Total</span><span>{quote ? money(Number(quote.total)) : 'Checking…'}</span></div>
        {quoteError && <p role="alert" className="field__error">{quoteError}</p>}
        {error && <p role="alert" className="field__error">{error}</p>}
        <Button type="submit" block disabled={!quote || blocked || paying || auth.loading || mode === 'signin' && !auth.user}>{paying ? 'Placing order…' : `Place simulated order${quote ? ` · ${money(Number(quote.total))}` : ''}`}</Button>
        <p className="demo-note">Class demo: no real charge. Approved simulated orders are saved in the database.</p>
      </aside>
    </form><SiteFooter />
  </div>
}
