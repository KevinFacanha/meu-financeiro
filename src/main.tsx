import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { AppRoutes } from '@/app/routes'
import { AuthLayout } from '@/components/auth-layout'
import { createAuthStore, resetPath } from '@/features/auth/session'
import { getSupabase } from '@/services/supabase/client'
import { removeLegacyPayments } from '@/features/finance/payment-retry'
import '@/index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Elemento raiz não encontrado.')

function startAuth() {
  try {
    const url = new URL(window.location.href)
    const store = createAuthStore(getSupabase().auth, url)
    if (url.pathname === resetPath) {
      void store.ready.then(() => {
        if (window.location.href === url.href) history.replaceState(history.state, '', resetPath)
      })
    }
    if (import.meta.hot) import.meta.hot.dispose(store.dispose)
    return store
  } catch {
    return null
  }
}

removeLegacyPayments()
const auth = startAuth()
createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      {auth ? <AppRoutes auth={auth} /> : (
        <AuthLayout>
          <p role="alert" className="text-destructive">Não foi possível iniciar a autenticação.
            {import.meta.env.DEV && ' Confira as variáveis do Supabase no .env.local e reinicie o Vite.'}
          </p>
        </AuthLayout>
      )}
    </BrowserRouter>
  </StrictMode>,
)
