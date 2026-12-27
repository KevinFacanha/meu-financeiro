import { useSyncExternalStore } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { AuthLayout } from '@/components/auth-layout'
import { resetPath, type AuthStore } from '@/features/auth/session'
import { AuthForm, InvalidLink } from '@/pages/auth-form'
import { CategoriesPage } from '@/pages/categories-page'
import { HomePage, StatementPage } from '@/pages/home-page'
import { BillsPage } from '@/pages/bills-page'
import { NotFoundPage } from '@/pages/not-found-page'
import { AppShell } from './app-shell'

export function AppRoutes({ auth }: { auth: AuthStore }) {
  const session = useSyncExternalStore(auth.subscribe, auth.snapshot)
  if (session.status === 'loading') {
    return <AuthLayout><p role="status">Verificando sua sessão…</p></AuthLayout>
  }
  const active = session.status === 'active'
  const recovery = session.status === 'recovery'
  const redirect = <Navigate to={recovery ? resetPath : active ? '/' : '/login'} replace />

  return (
    <Routes key={session.status === 'guest' ? 'guest' : session.user.id}>
      <Route element={active
        ? <AppShell auth={auth} user={session.user} changed={session.changed} />
        : redirect}>
        <Route path="/" element={<HomePage />} />
        <Route path="/extrato" element={<StatementPage />} />
        <Route path="/categorias" element={<CategoriesPage />} />
        <Route path="/contas" element={<BillsPage />} />
      </Route>
      <Route element={<AuthLayout />}>
        <Route path="/login" element={session.status === 'guest'
          ? <AuthForm key="login" mode="login" auth={auth} expired={session.expired} />
          : redirect} />
        <Route path="/recuperar-senha" element={session.status === 'guest'
          ? <AuthForm key="recover" mode="recover" auth={auth} />
          : redirect} />
        <Route path={resetPath} element={recovery
          ? <AuthForm key="reset" mode="reset" auth={auth} />
          : active ? redirect : <InvalidLink />} />
        <Route path="*" element={recovery ? redirect : <NotFoundPage />} />
      </Route>
    </Routes>
  )
}
