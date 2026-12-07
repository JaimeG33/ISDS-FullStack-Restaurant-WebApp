import { ManagerAccounts } from './ManagerAccounts'
import { AccountApiError } from '../../auth/AccountApiError'
import {
  clearInventoryCaches,
  type InventoryRequest,
} from '../../state/inventory-cache'
import {
  cachedRead,
  clearManager,
  invalidateManager,
} from '../../state/manager-cache'
import { useMemo, useEffect, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import {
  StaffHeader,
  StaffLayout,
  type StaffSection,
} from '../../components/StaffLayout'
import { ManagerMenu } from './ManagerMenu'
import { ManagerInventory } from './ManagerInventory'
import { ManagerSales } from './ManagerSales'

export type ManagerRequest = InventoryRequest
type Identity = { name: string; role: string }

export function ManagerWorkspace({
  section,
}: {
  section: Exclude<StaffSection, 'orders'>
}) {
  const { accountRequest } = useAuth()
  const [identity, setIdentity] = useState<Identity>()
  const [error, setError] = useState('')
  const request: ManagerRequest = useMemo(() => {
    const send: ManagerRequest = async <T,>(
      path: string,
      body?: object,
      options?: { signal?: AbortSignal },
    ) => {
      const load = () =>
        accountRequest<T>('/api/manager/' + path, {
          ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
          signal: options?.signal,
        })
      try {
        if (!body && ['session', 'menu/overview', 'menu/images'].includes(path))
          return await cachedRead(accountRequest, path, load)
        const value = await load()
        if (body && path === 'inventory')
          invalidateManager(accountRequest, [
            'menu/overview',
            'menu/ingredients',
          ])
        if (body && path === 'menu/setup') clearInventoryCaches()
        if (body && path.startsWith('menu/')) clearManager(accountRequest)
        return value
      } catch (e) {
        if (e instanceof AccountApiError && [401, 403].includes(e.status))
          clearInventoryCaches()
        if (!options?.signal?.aborted) clearManager(accountRequest)
        throw e
      }
    }
    return Object.assign(send, { inventoryCacheKey: accountRequest })
  }, [accountRequest])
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
    setup: 'Menu Setup',
    inventory: 'Inventory',
    sales: 'Past sales',
    reports: 'Reports',
    accounts: 'Accounts',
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
        {section === 'menu' || section === 'setup' ? (
          <ManagerMenu request={request} setup={section === 'setup'} />
        ) : section === 'inventory' ? (
          <ManagerInventory request={request} />
        ) : section === 'accounts' ? (
          <ManagerAccounts request={request} />
        ) : (
          <ManagerSales request={request} reports={section === 'reports'} />
        )}
      </div>
    </StaffLayout>
  )
}
