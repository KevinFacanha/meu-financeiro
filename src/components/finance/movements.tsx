import { useState } from 'react'
import {
  ArrowDownLeft, ArrowUpRight, Banknote, BriefcaseBusiness, CarFront, ChevronRight, Coffee,
  Droplets, HeartPulse, ReceiptText, ShoppingBasket, Smartphone, Utensils, Wifi, Zap,
} from 'lucide-react'
import type { DashboardContext } from '@/app/app-shell'
import { Pencil } from 'lucide-react'
import { Link } from 'react-router'
import { readAmount } from '@/domain/money'
import { dayLabel, todayInSaoPaulo } from '@/features/finance/week'
import type { Movement } from '@/features/finance/weekly-view'
import { ListState } from './list-state'
import { Amount, type FinanceProps } from './weekly-summary'

const filters = { all: 'Todas', income: 'Entradas', expense: 'Saídas' } as const
const categoryIcons = new Map([
  ['Trabalho', <BriefcaseBusiness />], ['Alimentação', <Utensils />], ['Mercado', <ShoppingBasket />],
  ['Transporte', <CarFront />], ['Saúde', <HeartPulse />], ['Café', <Coffee />], ['Recebimento', <Banknote />],
  ['Internet', <Wifi />], ['Energia', <Zap />], ['Água', <Droplets />], ['Celular', <Smartphone />],
])

export function MovementRow({ item, hidden, edit }: { item: Movement; hidden: boolean; edit?: () => void }) {
  const incoming = item.kind === 'income'
  const icon = categoryIcons.get(item.category ?? '') ??
    (item.bill_id ? <ReceiptText /> : incoming ? <ArrowDownLeft /> : <ArrowUpRight />)
  return (
    <li className={'finance-row ' + item.kind}>
      <span className="category-icon" data-category={item.category}>{icon}</span>
      <span>{item.description}
        <small>
          {incoming ? 'Entrada' : 'Saída'}
          {item.bill_id ? ' · Conta paga' : item.category && ' · ' + item.category}
        </small>
      </span>
      <b><Amount sign={incoming ? '+ ' : '− '} cents={readAmount(item.amount_cents)} hidden={hidden} /></b>
      {edit && !item.bill_id && <button className="icon" aria-label={'Editar ' + item.description} onClick={edit}><Pencil size={17} /></button>}
    </li>
  )
}

export function Movements({ view, hidden, preview = false, categories = [], openEditor }: FinanceProps & Partial<Pick<DashboardContext, 'categories' | 'openEditor'>> & { preview?: boolean }) {
  const [filter, setFilter] = useState<keyof typeof filters>('all')
  const [category, setCategory] = useState('all')
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(30)
  const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR')
  const needle = normalize(search.trim())
  let matches = 0
  const days = new Map<string, Movement[]>()
  if (view.status === 'ready') {
    for (const item of view.movements) {
      if (filter !== 'all' && filter !== item.kind) continue
      if (category !== 'all' && category !== (item.category_id ?? 'none')) continue
      if (!normalize(item.description).includes(needle)) continue
      matches++
      if (matches > (preview ? 5 : limit)) continue
      const rows = days.get(item.occurred_on) ?? []
      rows.push(item)
      days.set(item.occurred_on, rows)
    }
  }
  const today = todayInSaoPaulo()
  const dates = Array.from(days.keys()).sort().reverse()
  return (
    <section className="movements">
      {preview ? (
        <div className="section-title">
          <h2>Movimentações</h2>
          <Link className="text-action" to="/extrato">Ver todas <ChevronRight size={15} /></Link>
        </div>
      ) : view.status === 'ready' && (
        <><div className="ledger-search">
          <label>Buscar por descrição<input type="search" className="field" value={search}
            onChange={event => { setSearch(event.target.value); setLimit(30) }} /></label>
          <label>Categoria<select className="field" value={category} onChange={event => { setCategory(event.target.value); setLimit(30) }}>
            <option value="all">Todas as categorias</option><option value="none">Sem categoria</option>
            {categories.filter(c => filter === 'all' || filter === c.kind).map(c =>
              <option key={c.id} value={c.id}>{c.name} · {c.kind === 'income' ? 'Entrada' : 'Saída'}{!c.is_active && ' (arquivada)'}</option>)}
          </select></label>
        </div><div className="filters" role="group" aria-label="Filtrar movimentações">
          {(Object.keys(filters) as Array<keyof typeof filters>).map(key =>
            <button key={key} aria-pressed={filter === key} onClick={() => { setFilter(key); setCategory('all'); setLimit(30) }}>{filters[key]}</button>
          )}
        </div></>
      )}
      {!days.size && <ListState view={view} subject="movimentações"
        empty={filter === 'all' && category === 'all' && !needle ? 'Nenhuma movimentação nesta semana.' : 'Nenhuma movimentação com este filtro.'} />}
      {dates.map(date => {
        const Heading = preview ? 'h3' : 'h2'
        return (
          <div key={date} className="day-group">
            <Heading>{dayLabel(date, today)}</Heading>
            <ul>{days.get(date)!.map(item => <MovementRow key={item.id} item={item} hidden={hidden} edit={!preview && openEditor ? () => openEditor({ type: 'movement', kind: item.kind, item }) : undefined} />)}</ul>
          </div>
        )
      })}
      {!preview && matches > limit && <button className="text-action" onClick={() => setLimit(limit + 30)}>Carregar mais</button>}
    </section>
  )
}
