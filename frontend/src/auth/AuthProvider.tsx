import { Amplify } from '@aws-amplify/core'
import {
  confirmResetPassword,
  confirmSignIn,
  confirmSignUp,
  fetchAuthSession,
  getCurrentUser,
  resendSignUpCode,
  resetPassword,
  signIn,
  signOut,
  signUp,
} from '@aws-amplify/auth'
import { cognitoUserPoolsTokenProvider } from '@aws-amplify/auth/cognito'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AccountApiError } from './AccountApiError'

const userPoolId = import.meta.env.VITE_COGNITO_USER_POOL_ID?.trim()
const userPoolClientId = import.meta.env.VITE_COGNITO_USER_POOL_CLIENT_ID?.trim()
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/$/, '')
const configured = Boolean(userPoolId && userPoolClientId)

if (configured) {
  const authConfig = { Cognito: { userPoolId: userPoolId!, userPoolClientId: userPoolClientId! } }
  Amplify.configure({ Auth: authConfig }, { Auth: { tokenProvider: cognitoUserPoolsTokenProvider } })
  cognitoUserPoolsTokenProvider.setAuthConfig(authConfig)
  // Keep browser sessions scoped to the current tab instead of persisting refresh tokens in localStorage.
  cognitoUserPoolsTokenProvider.setKeyValueStorage({
    setItem: async (key, value) => { window.sessionStorage.setItem(key, value) },
    getItem: async key => window.sessionStorage.getItem(key),
    removeItem: async key => { window.sessionStorage.removeItem(key) },
    clear: async () => { window.sessionStorage.clear() },
  })
}

export interface AuthUser {
  userId: string
  username: string
}

export interface AccountProfile {
  FName: string
  LName: string
  Phone: string | null
}

export interface AccountOrderItem {
  orderItemId: number
  name: string
  variant: string
  quantity: number
  unitFinalPrice: string
  totalItemPrice: string
  customizations: Array<{ name: string; quantityDelta: string; priceAdjustment: string }>
}

export interface AccountOrder {
  orderId: number
  orderDate: string
  status: string
  subtotal: string
  tax: string
  total: string
  estimatedReadyAt: string | null
  items: AccountOrderItem[]
}

interface ApiErrorShape { message?: string; code?: string }

interface AuthContextValue {
  configured: boolean
  loading: boolean
  user: AuthUser | null
  signUp: (email: string, password: string) => Promise<void>
  confirmSignUp: (email: string, code: string) => Promise<void>
  resendCode: (email: string) => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  confirmSignIn: (code: string) => Promise<void>
  signOut: () => Promise<void>
  requestPasswordReset: (email: string) => Promise<void>
  confirmPasswordReset: (email: string, code: string, password: string) => Promise<void>
  accountRequest: <T>(path: string, init?: RequestInit) => Promise<T>
}

const Context = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(configured)

  const syncUser = useCallback(async () => {
    if (!configured) { setUser(null); setLoading(false); return }
    try {
      const current = await getCurrentUser()
      setUser({ userId: current.userId, username: current.username })
    } catch { setUser(null) }
    finally { setLoading(false) }
  }, [])

  // oxlint-disable-next-line react/set-state-in-effect -- Hydrate React state from Cognito's external token storage.
  useEffect(() => { void syncUser() }, [syncUser])

  const value = useMemo<AuthContextValue>(() => ({
    configured,
    loading,
    user,
    signUp: async (email, password) => {
      await signUp({ username: email.trim(), password })
    },
    confirmSignUp: async (email, code) => {
      await confirmSignUp({ username: email.trim(), confirmationCode: code.trim() })
    },
    resendCode: async (email) => {
      await resendSignUpCode({ username: email.trim() })
    },
    signIn: async (email, password) => {
      const result = await signIn({ username: email.trim(), password })
      if (!result.isSignedIn) throw new Error(`Additional sign-in step required: ${result.nextStep.signInStep}`)
      await syncUser()
    },
    confirmSignIn: async (code) => {
      const result = await confirmSignIn({ challengeResponse: code.trim() })
      if (!result.isSignedIn) throw new Error(`Additional sign-in step required: ${result.nextStep.signInStep}`)
      await syncUser()
    },
    signOut: async () => {
      await signOut()
      setUser(null)
    },
    requestPasswordReset: async (email) => {
      await resetPassword({ username: email.trim() })
    },
    confirmPasswordReset: async (email, code, password) => {
      await confirmResetPassword({ username: email.trim(), confirmationCode: code.trim(), newPassword: password })
    },
    accountRequest: async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      if (!configured || !apiBaseUrl) throw new Error('Customer accounts are not configured for this environment.')
      const { tokens } = await fetchAuthSession()
      const token = tokens?.accessToken?.toString()
      if (!token) throw new Error('Your sign-in expired. Please sign in again.')
      let response: Response
      try {
        const headers = new Headers(init.headers)
        headers.set('content-type', 'application/json')
        headers.set('authorization', `Bearer ${token}`)
        response = await fetch(`${apiBaseUrl}${path}`, {
          ...init,
          headers,
          credentials: 'omit',
          cache: 'no-store',
        })
      } catch {
        throw new Error('The account service is unavailable. Please try again.')
      }
      const body = await response.json().catch(() => ({})) as ApiErrorShape
      if (!response.ok) throw new AccountApiError(body.message ?? 'The account request could not be completed.', response.status, body.code)
      return body as T
    },
  }), [loading, user, syncUser])

  return <Context.Provider value={value}>{children}</Context.Provider>
}

// oxlint-disable-next-line react/only-export-components
export function useAuth() {
  const value = useContext(Context)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}
