import { useState } from 'react'
import { ChevronLeft, Plus } from 'lucide-react'
import { Link, useOutletContext, useSearchParams } from 'react-router'
import type { DashboardContext } from '@/app/app-shell'
import { BillDialog, type BillAction } from '@/components/finance/bill-dialog'
import { BillsPanel } from '@/components/finance/bills'
import { WeekPicker } from '@/components/finance/week-picker'

export function BillsPage() {
  const { view, user, categories, refresh, hidden, first, onChange } = useOutletContext<DashboardContext>()
  const [params, navigate] = useSearchParams()
  const weekly = params.get('periodo') === 'semana'
  const [action, setAction] = useState<BillAction>()
  const [notice, setNotice] = useState<{ message: string; conflict: boolean }>()
  function open(next: BillAction) { setNotice(undefined); setAction(next) }
  return <main className="wrap detail-page">
    <div className="section-title mb-3"><div className="flex items-center gap-1.5">
      <Link to="/" className="icon" aria-label="Voltar ao início"><ChevronLeft /></Link><h1>Contas</h1></div>
      <button className="primary-action px-4" disabled={view.status !== 'ready'} onClick={() => open({ type: 'create' })}><Plus size={18} />Nova conta</button></div>
    <div className="filters" role="group" aria-label="Período das contas">
      <button aria-pressed={!weekly} onClick={() => navigate({})}>Todos os períodos</button>
      <button aria-pressed={weekly} onClick={() => navigate({ periodo: 'semana' })}>Por semana</button></div>
    {weekly && <WeekPicker first={first} onChange={onChange} />}
    {notice && <p role={notice.conflict ? 'alert' : 'status'} className={notice.conflict ? 'text-destructive mb-3' : 'text-income mb-3'}>{notice.message}</p>}
    <BillsPanel key={String(weekly)} view={view} hidden={hidden} weekly={weekly} open={open} user={user} />
    {action && <BillDialog initial={action} user={user} categories={categories} hidden={hidden} refresh={refresh}
      close={() => { setAction(undefined); refresh() }}
      done={(message, conflict = false) => { setAction(undefined); setNotice({ message, conflict }); refresh() }} />}
  </main>
}
