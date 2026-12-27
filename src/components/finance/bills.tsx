import { useState } from 'react'
import { ChevronRight, CircleAlert, CircleCheck, Clock3, Pencil, ReceiptText } from 'lucide-react'
import { Link } from 'react-router'
import { readAmount, sumCents } from '@/domain/money'
import { dateLabel } from '@/features/finance/week'
import { pendingPayment } from '@/features/finance/payment-retry'
import type { Bill, WeeklyView } from '@/features/finance/weekly-view'
import type { BillAction } from './bill-dialog'
import { ListState } from './list-state'
import { Amount, type FinanceProps } from './weekly-summary'

const states = {
  paid: { title: 'Paga', icon: CircleCheck, color: 'text-income' },
  pending: { title: 'Pendente', icon: Clock3, color: 'text-highlight' },
  overdue: { title: 'Vencida', icon: CircleAlert, color: 'text-destructive' },
} as const

export function BillSummary({ view }: { view: WeeklyView }) {
  const bills = view.status === 'ready' ? view.bills : undefined
  const paid = bills?.filter(bill => bill.status === 'paid').length ?? 0
  const pending = bills?.filter(bill => bill.status === 'pending').length ?? 0
  const overdue = (bills?.length ?? 0) - paid - pending
  return (
    <Link to="/contas?periodo=semana" className="bill-summary">
      <span className="bill-ring" aria-hidden="true">
        <svg viewBox="0 0 44 44">
          <circle cx="22" cy="22" r="19" />
          {paid > 0 && bills && <circle cx="22" cy="22" r="19" pathLength="100"
            strokeDasharray={100 * paid / bills.length + ' 100'} />}
        </svg>
        <ReceiptText size={19} />
      </span>
      <span className="min-w-0">
        <strong>Contas da semana</strong>
        <span className="bill-counts">
          {bills ? <>
            <span><CircleCheck size={15} />{paid} {paid === 1 ? 'paga' : 'pagas'}</span>
            <span><Clock3 size={15} />{pending} {pending === 1 ? 'pendente' : 'pendentes'}</span>
            {overdue > 0 && <span><CircleAlert size={15} />{overdue} {overdue === 1 ? 'vencida' : 'vencidas'}</span>}
          </> : view.status === 'loading' ? 'Carregando…' : 'Falha ao consultar'}
        </span>
      </span>
      <ChevronRight className="ml-auto text-muted-foreground" size={19} />
    </Link>
  )
}

function BillItem({ bill, hidden, open, user }: { bill: Bill; hidden: boolean; user: string; open: (action: BillAction) => void }) {
  const { title, icon: Icon, color } = states[bill.status]
  const retry = !!pendingPayment(user, bill.id)
  const date = (value: string) => dateLabel(value, { dateStyle: 'short' })
  return <li className="finance-row bill-row">
    <Icon className={color} size={21} />
    <span>{bill.description}<small><em className={color}>{title}</em> · {bill.due_on ? 'Venc. ' + date(bill.due_on) : 'Sem vencimento'}
      {bill.paid_on && <><br />Pagamento em {date(bill.paid_on)}</>}</small></span>
    <b><Amount cents={readAmount(bill.amount_cents)} hidden={hidden} /></b>
    <div className="bill-actions">
      <button className="text-action" onClick={() => open({ type: 'edit', bill })}><Pencil size={15} /> Editar</button>
      <button className="bill-operation" onClick={() => open({ type: bill.status === 'paid' && !retry ? 'undo' : 'pay', bill })}>
        {retry ? 'Conferir registro' : bill.status === 'paid' ? 'Desfazer pagamento' : 'Marcar como paga'}</button>
    </div>
  </li>
}

export function BillsPanel({ view, hidden, weekly, user, open }: FinanceProps & {
  weekly: boolean; user: string; open: (action: BillAction) => void
}) {
  const [filter, setFilter] = useState('all')
  const [limit, setLimit] = useState(30)
  const bills = view.status === 'ready' ? view.bills : []
  const filtered = bills.filter(bill => filter === 'all' || bill.status === filter || (filter === 'undated' && !bill.due_on))
  const outstanding = bills.filter(bill => bill.status !== 'paid')
  return <section className="sub-panel">
    {bills.length > 0 && <><h2>{outstanding.length ? 'Falta pagar' : 'Tudo pago'}</h2>
      <div className="balance mb-4"><Amount cents={sumCents(outstanding.map(bill => readAmount(bill.amount_cents)))} hidden={hidden} large /></div>
      <label>Mostrar contas<select className="field mb-3" value={filter} onChange={event => { setFilter(event.target.value); setLimit(30) }}>
        <option value="all">Todas as contas</option><option value="pending">Pendentes</option>
        <option value="overdue">Vencidas</option><option value="paid">Pagas</option><option value="undated">Sem vencimento</option>
      </select></label></>}
    {!filtered.length && <ListState view={view} subject="contas" empty={filter !== 'all' ? 'Nenhuma conta com este filtro.' :
      weekly ? 'Nenhuma conta nesta semana.' : 'Nenhuma conta cadastrada.'} />}
    <ul>{filtered.slice(0, limit).map(bill => <BillItem key={bill.id} bill={bill} hidden={hidden} user={user} open={open} />)}</ul>
    {filtered.length > limit && <button className="text-action" onClick={() => setLimit(limit + 30)}>Carregar mais</button>}
  </section>
}
