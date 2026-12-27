import { expect, it } from 'vitest'
import { writeAmount } from '@/domain/money'
import { dayLabel, monday, shiftDate, todayInSaoPaulo, weekLabel } from './week'
import { formatMoney, totals } from './weekly-view'

it('usa a data de São Paulo antes da meia-noite local e começa na segunda', () => {
  const sunday = todayInSaoPaulo(new Date('2027-01-04T02:59:59Z'))
  expect(sunday).toBe('2027-01-03')
  expect(monday(sunday)).toBe('2026-12-28')
  expect(weekLabel(monday(sunday))).toBe('28/12/2026 a 03/01/2027')
  expect(monday(todayInSaoPaulo(new Date('2027-01-04T03:00:00Z')))).toBe('2027-01-04')
})

it('muda mês, inclui o dia bissexto e identifica dias relativos', () => {
  expect(shiftDate('2024-03-01', -1)).toBe('2024-02-29')
  expect(weekLabel('2024-02-26')).toBe('26 de fev a 03 de mar de 2024')
  expect(dayLabel('2024-02-29', '2024-03-01')).toBe('Ontem · 29 de fev')
  expect(dayLabel('2024-03-01', '2024-03-01')).toBe('Hoje · 01 de mar')
})

it('formata também centavos negativos e totais acima do int64 sem perder precisão', () => {
  const line = {
    id: 'a', description: 'Teste', occurred_on: '2026-01-01', kind: 'expense' as const,
    amount_cents: writeAmount(9223372036854775807n), bill_id: null,
  }
  const result = totals([line, { ...line, id: 'b' }])
  expect(result).toEqual({ income: 0n, expense: 18446744073709551614n, result: -18446744073709551614n })
  expect(formatMoney(result.result)).toBe('−R$\u00a0184.467.440.737.095.516,14')
  expect(formatMoney(-1n)).toBe('−R$\u00a00,01')
  expect(formatMoney(0n)).toBe('R$\u00a00,00')
})
