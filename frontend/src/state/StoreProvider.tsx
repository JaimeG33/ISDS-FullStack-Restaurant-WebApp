import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { signature, totals, type CartLine } from '../lib/order'
import { seedKitchenOrders, type KitchenOrder, type KitchenStatus } from '../data/staff'
import { useCatalog } from './catalog'
import { cartIssue, validSavedLine } from '../lib/catalog-cart'
import { StoreContext, type LineInput, type StaffUser, type Store } from './store'

const STORAGE_KEY = 'burger-lab-catalog-demo-v2'

interface Saved {
  cart: CartLine[]
  orders: KitchenOrder[]
  lastOrderId: number | null
  staff: StaffUser | null
}

function load(): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Saved
    if (!Array.isArray(parsed.cart) || !Array.isArray(parsed.orders)) return null
    const safeCart = parsed.cart.filter(validSavedLine)
    const safeOrders = parsed.orders.filter(order => order && typeof order === 'object' && Number.isSafeInteger((order as KitchenOrder).id) && Array.isArray((order as KitchenOrder).lines))
    return { cart: safeCart, orders: safeOrders, lastOrderId: Number.isSafeInteger(parsed.lastOrderId) ? parsed.lastOrderId : null, staff: null }
  } catch {
    return null
  }
}

const fresh = (): Saved => ({ cart: [], orders: seedKitchenOrders(), lastOrderId: null, staff: null })

let keyCounter = 0
const newKey = () => `line-${Date.now().toString(36)}-${keyCounter++}`

export function StoreProvider({ children }: { children: ReactNode }) {
  const { data } = useCatalog()
  const [legacyNotice, setLegacyNotice] = useState(() => {
    try { return !localStorage.getItem(STORAGE_KEY) && !!JSON.parse(localStorage.getItem('burger-lab-demo-v1') ?? 'null')?.cart?.length } catch { return false }
  })
  const [saved, setSaved] = useState<Saved>(() => load() ?? fresh())
  const [customize, setCustomize] = useState<Store['customize']>(null)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved))
    } catch {
      // Private mode or storage blocked: the demo still works, it just won't survive a refresh.
    }
  }, [saved])

  const setCart = useCallback((fn: (cart: CartLine[]) => CartLine[]) => {
    setSaved((s) => ({ ...s, cart: fn(s.cart) }))
  }, [])

  const addLine = useCallback(
    (line: LineInput, qty: number) =>
      setCart((cart) => {
        const sig = signature(line)
        const match = cart.find((l) => signature(l) === sig)
        if (match) return cart.map((l) => (l === match ? { ...l, qty: Math.min(20, l.qty + qty) } : l))
        return [...cart, { ...line, qty, key: newKey() }]
      }),
    [setCart],
  )

  const replaceLine = useCallback(
    (key: string, line: LineInput, qty: number) =>
      setCart((cart) => {
        const match = cart.find(l => l.key !== key && signature(l) === signature(line))
        if (match) return cart.filter(l => l.key !== key).map(l => l.key === match.key ? { ...line, key: l.key, qty: Math.min(20, l.qty + qty) } : l)
        return cart.map(l => l.key === key ? { ...line, qty, key } : l)
      }),
    [setCart],
  )

  const setQty = useCallback(
    (key: string, qty: number) =>
      setCart((cart) =>
        qty <= 0 ? cart.filter((l) => l.key !== key) : cart.map((l) => (l.key === key ? { ...l, qty } : l)),
      ),
    [setCart],
  )

  const removeLine = useCallback((key: string) => setCart((cart) => cart.filter((l) => l.key !== key)), [setCart])
  const clearCart = useCallback(() => setCart(() => []), [setCart])

  const placeOrder = useCallback(
    (contact: { name: string; phone: string }) => {
      if (!saved.cart.length || saved.cart.some(line => cartIssue(line, data?.items))) throw new Error('Review cart before continuing')
      const id = Math.max(48293, ...saved.orders.map((o) => o.id)) + 1
      const order: KitchenOrder = {
        id,
        placedAt: Date.now(),
        customer: `Guest · ${contact.name.trim().split(/\s+/)[0]}`,
        fullName: contact.name.trim(),
        phone: contact.phone,
        status: 'new',
        lines: saved.cart.map(line => ({ ...line })),
        total: totals(saved.cart).total,
        card: '',
      }
      setSaved((s) => ({ ...s, cart: [], orders: [...s.orders, order], lastOrderId: id }))
      return id
    },
    [saved, data],
  )

  const setOrderStatus = useCallback((id: number, status: KitchenStatus) => {
    setSaved((s) => ({
      ...s,
      orders: s.orders.map((o) =>
        o.id === id ? { ...o, status, readyAt: status === 'ready' ? Date.now() : o.readyAt } : o,
      ),
    }))
  }, [])

  const store = useMemo<Store>(
    () => ({
      ...saved,
      cartCount: saved.cart.reduce((n, l) => n + l.qty, 0),
      customize,
      addLine,
      replaceLine,
      setQty,
    removeLine,
    clearCart,
      placeOrder,
      setOrderStatus,
      signIn: (user) => setSaved((s) => ({ ...s, staff: user })),
      signOut: () => setSaved((s) => ({ ...s, staff: null })),
      openCustomize: (itemId, lineKey) => setCustomize({ itemId, lineKey }),
      closeCustomize: () => setCustomize(null),
      resetDemo: () => setSaved(fresh()),
    }),
    [saved, customize, addLine, replaceLine, setQty, removeLine, clearCart, placeOrder, setOrderStatus],
  )

  return <StoreContext.Provider value={store}>{legacyNotice && <div className="info-box" role="status">The menu now uses database IDs. Please rebuild your old demo cart. <button className="text-btn" onClick={() => setLegacyNotice(false)}>Dismiss</button></div>}{children}</StoreContext.Provider>
}
