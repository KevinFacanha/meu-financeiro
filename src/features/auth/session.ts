import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { clearPendingPayments } from '@/features/finance/payment-retry'

export const resetPath = '/redefinir-senha'
type Auth = Pick<SupabaseClient['auth'],
  'onAuthStateChange' | 'signInWithPassword' | 'signOut' | 'resetPasswordForEmail'
  | 'exchangeCodeForSession' | 'updateUser' | 'getSession'>

type Identity = Pick<Session['user'], 'id' | 'email'>
type Snapshot =
  | { status: 'loading'; recoveryId?: string }
  | { status: 'guest'; expired: boolean }
  | { status: 'active' | 'recovery'; user: Identity; changed: boolean }

export type AuthStore = ReturnType<typeof createAuthStore>

// Uma assinatura por cliente, fora do ciclo de renderização do StrictMode.
// O SDK gerencia a persistência. A interface recebe apenas a identidade.
export function createAuthStore(auth: Auth, url: URL) {
  let state: Snapshot = { status: 'loading' }
  let timer: ReturnType<typeof setTimeout> | undefined
  let signingOut = false
  let disposed = false
  const listeners = new Set<() => void>()
  const redirectTo = url.origin + resetPath
  const code = url.pathname === resetPath && url.searchParams.get('code')
  let exchanging = Boolean(code)

  function publish(next: Snapshot) {
    if (disposed) return
    if (next.status === 'guest' ||
      ('user' in next && 'user' in state && next.user.id !== state.user.id)) clearPendingPayments()
    state = next
    listeners.forEach(notify => notify())
  }

  function guest(expired: boolean) {
    clearTimeout(timer)
    publish({ status: 'guest', expired })
  }

  function accept(session: Session, recovery: boolean) {
    clearTimeout(timer)
    const { id, email } = session.user
    const remaining = (session.expires_at ?? 0) * 1000 - Date.now()
    if (remaining <= 0) return guest(true)
    publish({
      status: recovery ? 'recovery' : 'active',
      user: { id, email },
      changed: state.status === 'active' && state.user.id === id && state.changed,
    })
    // O SDK renova normalmente antes do prazo. Se não renovar, ocultar
    // a área privada enquanto o próprio SDK reavalia a sessão.
    timer = setTimeout(async () => {
      const recoveryId = state.status === 'recovery' ? id : undefined
      publish({ status: 'loading', recoveryId })
      try {
        const { data, error } = await auth.getSession()
        if (disposed || state.status !== 'loading') return
        if (error || !data.session) return guest(true)
        accept(data.session, data.session.user.id === recoveryId)
      } catch {
        if (state.status === 'loading') guest(true)
      }
    }, Math.min(remaining, 2_147_483_647))
  }

  const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
    if (disposed || (event === 'INITIAL_SESSION' && state.status !== 'loading')) return
    if (exchanging && event !== 'PASSWORD_RECOVERY') return
    if (!session || event === 'SIGNED_OUT') {
      guest(!signingOut && event === 'SIGNED_OUT')
      return
    }
    const recovery = event === 'PASSWORD_RECOVERY' ||
      (state.status === 'loading' && state.recoveryId === session.user.id) ||
      (state.status === 'recovery' && state.user.id === session.user.id)
    accept(session, recovery)
  })

  async function exchange(value: string) {
    try {
      const { error } = await auth.exchangeCodeForSession(value)
      if (error || state.status !== 'recovery') guest(false)
    } catch {
      guest(false)
    } finally {
      exchanging = false
    }
  }

  const ready = code ? exchange(code) : Promise.resolve()

  return {
    ready,
    snapshot: (): Snapshot => state,
    subscribe(notify: () => void) {
      listeners.add(notify)
      return () => { listeners.delete(notify) }
    },
    dispose() {
      clearPendingPayments()
      disposed = true
      clearTimeout(timer)
      subscription.unsubscribe()
      listeners.clear()
    },
    login: (email: string, password: string) => auth.signInWithPassword({ email, password }),
    recover: (email: string) => auth.resetPasswordForEmail(email, { redirectTo }),
    async reset(password: string) {
      if (state.status !== 'recovery') return false
      const id = state.user.id
      const { error } = await auth.updateUser({ password })
      if (error || state.status !== 'recovery' || state.user.id !== id) return false
      publish({ status: 'active', user: state.user, changed: true })
      return true
    },
    async logout() {
      signingOut = true
      try {
        const { error } = await auth.signOut({ scope: 'local' })
        return !error
      } finally {
        signingOut = false
      }
    },
  }
}
