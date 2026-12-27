import { afterEach, expect, it } from 'vitest'
import { billInPeriod, type Bill } from './weekly-view'
import { clearPendingPayments, finishPayment, pendingPayment, preparePayment, removeLegacyPayments } from './payment-retry'
import { writeAmount } from '@/domain/money'

const bill: Bill = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', description: 'Energia', amount_cents: writeAmount(123n),
  revision: '9007199254740993', paid_on: null, payment_id: null, due_on: null,
  category_id: null, notes: null, status: 'pending',
}
const inWeek = (fields: Partial<Bill>) => billInPeriod({ ...bill, ...fields }, '2026-12-28', '2027-01-03')
afterEach(() => { localStorage.clear(); clearPendingPayments() })

it('associa contas a uma semana de segunda a domingo, mesmo na virada do ano', () => {
  expect(inWeek({ due_on: '2026-12-28', status: 'overdue' })).toBe(true)
  expect(inWeek({ due_on: '2027-01-03' })).toBe(true)
  expect(inWeek({ due_on: '2027-01-04' })).toBe(false)
  expect(inWeek({})).toBe(false)
  expect(inWeek({ status: 'paid', paid_on: '2026-12-28' })).toBe(true)
  expect(inWeek({ due_on: '2027-01-01', status: 'paid', paid_on: '2026-12-27' })).toBe(false)
})

it('preserva o reenvio em memória por usuário sem persistir pagamentos', () => {
  const intent = preparePayment('ana', bill.id, '2026-12-28', bill.revision)
  expect(pendingPayment('bia', bill.id)).toBeNull()
  expect(preparePayment('ana', bill.id, '2027-01-04', '2')).toEqual(intent)
  expect(intent.p_expected_revision).toBe(bill.revision)
  expect(localStorage.length).toBe(0)
  finishPayment('ana', intent)
  const next = preparePayment('ana', bill.id, '2027-01-04', '3')
  expect(next.p_idempotency_key).not.toBe(intent.p_idempotency_key)
  finishPayment('ana', intent)
  expect(pendingPayment('ana', bill.id)).toEqual(next)
  clearPendingPayments()
  expect(pendingPayment('ana', bill.id)).toBeNull()
})

it('remove intenções legadas sem remover a sessão de autenticação', () => {
  localStorage.setItem('meu-financeiro:pagamento:ana:conta', 'legado')
  localStorage.setItem('meu-financeiro:auth', 'sessão')
  removeLegacyPayments()
  expect(localStorage.getItem('meu-financeiro:pagamento:ana:conta')).toBeNull()
  expect(localStorage.getItem('meu-financeiro:auth')).toBe('sessão')
})
