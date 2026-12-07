import { ManagerWorkspace } from './pages/staff/ManagerWorkspace'
import { useEffect } from 'react'
import { CustomizeModal } from './components/CustomizeModal'
import { navigate, useRoute } from './lib/router'
import { Cart } from './pages/Cart'
import { Checkout } from './pages/Checkout'
import { Home } from './pages/Home'
import { Menu } from './pages/Menu'
import { OrderStatus } from './pages/OrderStatus'
import { Account } from './pages/Account'
import { useAuth } from "./auth/AuthProvider"
import { ActiveOrders, liveKitchen } from './pages/staff/ActiveOrders'
import { Inventory } from './pages/staff/Inventory'
import { MenuManagement } from './pages/staff/MenuManagement'
import { PastSales } from './pages/staff/PastSales'
import { Reports } from './pages/staff/Reports'
import { SignIn } from './pages/staff/SignIn'
import { useStore } from './state/store'

/**
 * Screens (Figma frame → route):
 *  C1 Home #/ · C2 Menu #/menu · C3 Customize (modal) · C4 Cart #/cart · C5 Checkout #/checkout
 *  C6 Order status #/order/:id (or #/track) · E1 Staff sign-in #/staff · E2/E3 Active orders #/staff/orders[/:id]
 *  E4 Past sales #/staff/sales · E5 Menu #/staff/menu · E6 Inventory #/staff/inventory · E7 Reports #/staff/reports
 */
function App() {
  const path = useRoute()
  const { staff } = useStore()
  const auth = useAuth()
  const staffAllowed = liveKitchen ? Boolean(auth.user) : Boolean(staff)
  const staffLoading = liveKitchen && auth.loading
  const isStaffArea = path.startsWith('/staff/')

  useEffect(() => {
    if (isStaffArea && !staffAllowed && !staffLoading) navigate('/staff')
  }, [isStaffArea, staffAllowed, staffLoading])

  const screen = (() => {
    if (path === '/menu') return <Menu />
    if (path === '/cart') return <Cart />
    if (path === '/checkout') return <Checkout />
    if (path === '/track') return <OrderStatus />
    if (path === '/account') return <Account />
    const privateOrder = /^\/order\/(\d+)\/([A-Za-z0-9_-]{43})$/.exec(path)
    if (privateOrder) return <OrderStatus orderId={Number(privateOrder[1])} accessToken={privateOrder[2]} />
    const order = /^\/order\/(\d+)$/.exec(path)
    if (order) return <OrderStatus orderId={Number(order[1])} />

    if (path === '/staff') return <SignIn />
    if (isStaffArea && !staffAllowed && !staffLoading) return null
    if (isStaffArea && staffLoading) return null
    const manager = /^\/staff\/(menu|setup|inventory|sales|reports|accounts)$/.exec(path)
    if (liveKitchen && manager && import.meta.env.VITE_ENABLE_MANAGER === 'true') {
      return <ManagerWorkspace key={path + auth.user?.userId} section={manager[1] as 'menu' | 'setup' | 'inventory' | 'sales' | 'reports' | 'accounts'} />
    }
    if (liveKitchen && isStaffArea && !path.startsWith('/staff/orders')) return <a href="#/staff/orders">Back to active orders</a>
    const ticket = /^\/staff\/orders(?:\/(\d+))?$/.exec(path)
    if (ticket) return <ActiveOrders openId={ticket[1] ? Number(ticket[1]) : undefined} />
    if (path === '/staff/sales') return <PastSales />
    if (path === '/staff/menu') return <MenuManagement />
    if (path === '/staff/inventory') return <Inventory />
    if (path === '/staff/reports') return <Reports />
    return <Home />
  })()

  return (
    <>
      {screen}
      <CustomizeModal />
    </>
  )
}

export default App
