import { ChevronLeft } from 'lucide-react'
import { Link, useOutletContext } from 'react-router'
import type { DashboardContext } from '@/app/app-shell'
import { BillSummary } from '@/components/finance/bills'
import { Movements } from '@/components/finance/movements'
import { WeekPicker } from '@/components/finance/week-picker'
import { EntryActions, WeeklySummary } from '@/components/finance/weekly-summary'

export function HomePage() {
  const { first, onChange, ...finance } = useOutletContext<DashboardContext>()
  return (
    <main className="wrap dashboard">
      <div>
        <WeekPicker first={first} onChange={onChange} />
        <WeeklySummary {...finance} />
        <EntryActions onNew={finance.view.status === 'ready' ? kind => finance.openEditor({ type: 'movement', kind }) : undefined} />
        <section className="accounts">
          <BillSummary view={finance.view} />
        </section>
      </div>
      <Movements {...finance} preview />
    </main>
  )
}

export function StatementPage() {
  const { first, onChange, ...finance } = useOutletContext<DashboardContext>()
  return (
    <main className="wrap detail-page">
      <div className="flex items-center gap-1.5">
        <Link to="/" className="icon" aria-label="Voltar ao início"><ChevronLeft /></Link>
        <h1>Extrato</h1>
      </div>
      <WeekPicker first={first} onChange={onChange} />
      <div className="sub-panel">
        <EntryActions onNew={finance.view.status === 'ready' ? kind => finance.openEditor({ type: 'movement', kind }) : undefined} />
        <Link className="text-action" to="/categorias">Gerenciar categorias</Link>
        <Movements {...finance} />
      </div>
    </main>
  )
}
