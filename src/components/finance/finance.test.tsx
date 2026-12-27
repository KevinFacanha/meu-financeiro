import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { writeAmount } from '@/domain/money'
import type { WeeklyView } from '@/features/finance/weekly-view'
import { BillsPanel, BillSummary } from './bills'
import { Movements } from './movements'
import { WeeklySummary } from './weekly-summary'

const base = { id: 'a', description: 'Teste', amount_cents: writeAmount(123n) }
const ready: WeeklyView = {
  status: 'ready',
  movements: [
    { ...base, occurred_on: '2025-01-01', kind: 'income', bill_id: null },
    { ...base, id: 'b', occurred_on: '2025-01-02', kind: 'expense', bill_id: 'a' },
  ],
  bills: [
    { ...base, due_on: '2025-01-02', status: 'paid', payment_id: 'x', paid_on: '2025-01-01', revision: '2', category_id: null, notes: null },
    { ...base, id: 'b', due_on: '2025-01-03', status: 'pending', payment_id: null, paid_on: null, revision: '1', category_id: null, notes: null },
  ],
}

it('distingue listas vazias, carregamento, falha e nova tentativa', () => {
  const retry = vi.fn()
  const { rerender } = render(<Movements view={{ status: 'loading' }} hidden={false} />)
  expect(screen.getByRole('status')).toHaveTextContent('Carregando')
  rerender(<Movements view={{ status: 'error', retry }} hidden={false} />)
  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível')
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
  expect(retry).toHaveBeenCalledOnce()
  const empty: WeeklyView = { status: 'ready', bills: [], movements: [] }
  rerender(<><Movements view={empty} hidden={false} /><BillsPanel view={empty} hidden={false} weekly open={vi.fn()} user="a" /></>)
  expect(screen.getByText('Nenhuma conta nesta semana.')).toBeVisible()
  expect(screen.getByText('Nenhuma movimentação nesta semana.')).toBeVisible()
  expect(screen.queryByText('Tudo pago')).toBeNull()
})

it('agrupa em ordem decrescente, identifica o tipo e filtra sem alterar o total', () => {
  render(<><WeeklySummary view={ready} hidden={false} /><Movements view={ready} hidden={false} /></>)
  expect(screen.getByText('R$ 0')).toBeVisible()
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Saída · Conta paga')
  expect(screen.getByText('Entrada')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Saídas' }))
  expect(screen.queryByText('Entrada')).toBeNull()
  expect(screen.getByText('R$ 0')).toBeVisible()
})

it('mostra estados e ações das contas e oculta todos os valores', () => {
  const { container } = render(<MemoryRouter>
    <WeeklySummary view={ready} hidden />
    <Movements view={ready} hidden />
    <BillSummary view={ready} />
    <BillsPanel view={ready} hidden weekly open={vi.fn()} user="a" />
  </MemoryRouter>)
  expect(screen.getByText('1 paga')).toBeVisible()
  expect(screen.getByText('1 pendente')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Marcar como paga' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Desfazer pagamento' })).toBeVisible()
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(container).not.toHaveTextContent('R$')
  expect(screen.getAllByText('Valor oculto')).toHaveLength(8)
})
