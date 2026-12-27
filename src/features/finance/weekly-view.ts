import { regional } from '@/config/regional'
import { readAmount, sumCents, type AmountText } from '@/domain/money'

type Line = {
  id: string
  description: string
  amount_cents: AmountText
}

export type Movement = Line & {
  occurred_on: string
  kind: 'income' | 'expense'
  category_id?: string | null
  notes?: string | null
  category?: string
  bill_id: string | null
}

export type Bill = Line & {
  due_on: string | null
  status: 'paid' | 'overdue' | 'pending'
  paid_on: string | null
  payment_id: string | null
  revision: string
  category_id: string | null
  notes: string | null
}

export function billInPeriod(bill: Bill, first: string, last: string) {
  const date = bill.status === 'paid' ? bill.paid_on : bill.due_on
  return date !== null && date >= first && date <= last
}
export type WeeklyView =
  | { status: 'unavailable' | 'loading' }
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; movements: readonly Movement[]; bills: readonly Bill[] }

export function totals(movements: readonly Movement[]) {
  const total = (kind: Movement['kind']) => sumCents(
    movements.filter(item => item.kind === kind).map(item => readAmount(item.amount_cents)),
  )
  const income = total('income')
  const expense = total('expense')
  return { income, expense, result: income - expense }
}

const currency = new Intl.NumberFormat(regional.locale, { style: 'currency', currency: regional.currency })

export function formatMoney(cents: bigint) {
  const absolute = cents < 0n ? -cents : cents
  const fraction = (absolute % 100n).toString().padStart(2, '0')
  return (cents < 0n ? '−' : '') + currency.format(absolute / 100n).replace(/\d{2}$/, fraction)
}
