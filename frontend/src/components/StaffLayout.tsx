import { useAuth } from '../auth/AuthProvider'
import type { ReactNode } from 'react'
import { navigate } from '../lib/router'
import { useStore } from '../state/store'
import { Logo } from './ui'

export type StaffSection = 'orders' | 'sales' | 'menu' | 'setup' | 'inventory' | 'reports' | 'accounts'

const links: { id: StaffSection; label: string; managerOnly: boolean }[] = [
  { id: 'orders', label: 'Active orders', managerOnly: false },
  { id: 'sales', label: 'Past sales', managerOnly: true },
  { id: 'menu', label: 'Menu', managerOnly: true },
  { id:'setup',label:'Menu Setup',managerOnly:true },
  { id: 'inventory', label: 'Inventory', managerOnly: true },
  { id: 'reports', label: 'Reports', managerOnly: true },
  { id: 'accounts', label: 'Accounts', managerOnly: true },
]

/** Navy sidebar + main area shared by E2–E7. Cooks only see the order queue. */
export function StaffLayout({ active, children, identity, operational = false }: { active: StaffSection; children: ReactNode; identity?: { name: string; role: string }; operational?: boolean }) {
  const { staff, signOut } = useStore()
  const auth = useAuth()
  const isManager = operational ? identity?.role === 'Manager' && import.meta.env.VITE_ENABLE_MANAGER === 'true' : staff?.role === 'Manager'
  const allowed = links.find((l) => l.id === active)!
  const blocked = allowed.managerOnly && !isManager

  return (
    <div className="staff">
      <aside className="staff__sidebar">
        <a href="#/staff/orders" className="staff__logo">
          <Logo eyebrow="STAFF" dark />
        </a>
        <nav className="staff__nav" aria-label="Staff">
          {links
            .filter((l) => (operational || (l.id !== 'setup' && l.id !== 'accounts'))&&(isManager || !l.managerOnly))
            .map((l) => (
              <a key={l.id} href={`#/staff/${l.id}`} aria-current={l.id === active ? 'page' : undefined}>
                {l.label}
              </a>
            ))}
        </nav>
        <span className="staff__spacer" />
        <div className="staff__user">
          <strong>{operational ? identity?.name : staff?.name}</strong>
          <span>
            {operational ? identity?.role : staff?.role}
          </span>
          <button
            type="button"
            onClick={() => {
              if (operational) void auth.signOut()
              else signOut()
              navigate('/staff')
            }}
          >
            Sign out
          </button>
          <a href="#/" className="staff__customer-link">
            ← Customer site
          </a>
        </div>
      </aside>
      <main className="staff__main">
        {blocked ? (
          <div className="card empty">
            <p>Only managers can open {allowed.label.toLowerCase()}.</p>
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  )
}

export function StaffHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="staff-header">
      <h1 className="display staff-header__title">{title}</h1>
      <span className="staff-header__spacer" />
      {children}
    </div>
  )
}
