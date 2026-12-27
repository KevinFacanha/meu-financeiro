import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { Engraving } from '@/components/brand'
import { formatMoney, totals, type WeeklyView } from '@/features/finance/weekly-view'

export type FinanceProps = { view: WeeklyView; hidden: boolean }

export function Amount({ cents, hidden, sign = '', large = false }: {
  cents?: bigint
  hidden: boolean
  sign?: string
  large?: boolean
}) {
  if (hidden || cents === undefined) {
    return <span>
      <span aria-hidden="true">{hidden ? '••••' : '—'}</span>
      <span className="sr-only">{hidden ? 'Valor oculto' : 'Valor indisponível'}</span>
    </span>
  }
  const value = sign + formatMoney(cents)
  if (!large) return value.length > 14 ? <span className="wide-amount">{value}</span> : value
  const [whole, fraction] = value.split(',')
  return <span className={whole!.length > 9 ? 'long-value' : undefined}>
    {whole}<span className="fraction">,{fraction}</span>
  </span>
}

export function WeeklySummary({ view, hidden }: FinanceProps) {
  const amounts = view.status === 'ready' ? totals(view.movements) : undefined
  return (
    <section className="statement" aria-labelledby="summary-title">
      <Engraving />
      <h1 id="summary-title">Resultado da semana</h1>
      <div className="balance"><Amount cents={amounts?.result} hidden={hidden} large /></div>
      <dl className="totals">
        <div className="income">
          <dt><ArrowDownLeft size={17} />Entradas</dt>
          <dd><Amount cents={amounts?.income} hidden={hidden} /></dd>
        </div>
        <div className="expense">
          <dt><ArrowUpRight size={17} />Saídas</dt>
          <dd><Amount cents={amounts?.expense} hidden={hidden} /></dd>
        </div>
      </dl>
    </section>
  )
}

export function EntryActions({ onNew }: { onNew?: (kind: 'income' | 'expense') => void }) {
  return (
    <div className="entry-actions">
      <button className="primary-action" disabled={!onNew} onClick={() => onNew?.('income')}><ArrowDownLeft />Nova entrada</button>
      <button className="primary-action" disabled={!onNew} onClick={() => onNew?.('expense')}><ArrowUpRight />Nova saída</button>
    </div>
  )
}
