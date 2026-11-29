import { useCatalog } from '../state/catalog'
import { cartIssue } from '../lib/catalog-cart'
import { useState, type FormEvent } from 'react'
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
    // Pretend to talk to the payment provider, then create the order.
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
            <p className="info-box">This checkout creates a simulated demo receipt. Payment processing will be added with the provider's test mode in a later milestone.</p>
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
