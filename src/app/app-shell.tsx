import { useState } from 'react'
import { NavLink, Outlet, useLocation, useMatch } from 'react-router'
import { ArrowLeftRight, Eye, EyeOff, House, LogOut, ReceiptText } from 'lucide-react'
import { FinanceEditor, type Editor } from '@/components/finance/editor'
import { useWeek } from '@/features/finance/use-week'
import type { Category } from '@/services/supabase/ledger'
import { Brand } from '@/components/brand'
import type { AuthStore } from '@/features/auth/session'
import { monday, todayInSaoPaulo } from '@/features/finance/week'
import type { WeeklyView } from '@/features/finance/weekly-view'

type Props = {
  auth: AuthStore
  user: { id: string; email?: string }
  changed: boolean
}

export type DashboardContext = {
  categories: Category[]
  user: string
  refresh: () => void
  openEditor: (editor: Editor) => void
  first: string
  onChange: (first: string) => void
  hidden: boolean
  view: WeeklyView
}

function AppHeader({ auth, user, changed, hidden, toggle }: Props & { hidden: boolean; toggle: () => void }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function logout() {
    setBusy(true)
    setFailed(false)
    try {
      if (!await auth.logout()) setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <header className="wrap app-header">
      <div className="min-w-0">
        <Brand />
        <p className="identity">{user.email ?? user.id}</p>
      </div>
      <div className="flex items-center gap-1">
        <button className="icon text-muted-foreground" onClick={toggle}
          aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'}>
          {hidden ? <EyeOff /> : <Eye />}
        </button>
        <button className="sign-out" disabled={busy} onClick={logout}
          aria-label={busy ? 'Saindo…' : 'Sair'} title="Sair">
          <LogOut size={19} /><span>{busy ? 'Saindo…' : 'Sair'}</span>
        </button>
      </div>
      {changed && <p role="status" className="text-income">Senha atualizada com sucesso.</p>}
      {failed && <p role="alert" className="text-destructive">Não foi possível sair. Tente novamente.</p>}
    </header>
  )
}

const sections = [
  { to: '/', name: 'Início', icon: House },
  { to: '/extrato', name: 'Extrato', icon: ArrowLeftRight },
  { to: '/contas', name: 'Contas', icon: ReceiptText },
]

function Navigation() {
  return (
    <footer className="app-footer">
      <nav aria-label="Navegação principal" className="dock">
        {sections.map(({ to, name, icon: Icon }) => (
          <NavLink key={to} to={to} end><Icon size={21} />{name}</NavLink>
        ))}
      </nav>
    </footer>
  )
}

export function AppShell(props: Props) {
  const [hidden, setHidden] = useState(false)
  const [first, onChange] = useState(() => monday(todayInSaoPaulo()))
  return <WeekShell key={props.user.id + first} {...props} first={first} onChange={onChange}
    hidden={hidden} toggle={() => setHidden(value => !value)} />
}

function WeekShell(props: Props & Pick<DashboardContext, 'first' | 'onChange' | 'hidden'> & { toggle: () => void }) {
  const { pathname, search } = useLocation()
  const scope = useMatch('/contas') ? (new URLSearchParams(search).get('periodo') === 'semana' ? 'week' : 'all')
    : pathname === '/' ? 'week' : 'none'
  const { first, onChange, hidden } = props
  const { view, categories, refresh } = useWeek(props.user.id, first, scope)
  const [editor, setEditor] = useState<Editor>()
  const [notice, setNotice] = useState('')
  const context: DashboardContext = { first, onChange, hidden, view, categories, user: props.user.id, refresh,
    openEditor: next => { setNotice(''); setEditor(next) } }
  return (
    <div className="app-shell">
      <div className="app-scroll" key={pathname}>
        <AppHeader {...props} />
        {notice && <p className="wrap text-income" role="status">{notice}</p>}
        <Outlet context={context} />
      </div>
      <Navigation />
      {editor && <FinanceEditor editor={editor} first={first} categories={categories} user={props.user.id}
        close={() => setEditor(undefined)} saved={message => {
          setEditor(undefined)
          setNotice(message)
          refresh()
        }} />}
    </div>
  )
}
