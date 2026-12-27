import { Link, useOutletContext } from 'react-router'
import { ChevronLeft, Pencil, Plus } from 'lucide-react'
import type { DashboardContext } from '@/app/app-shell'
import { ListState } from '@/components/finance/list-state'

export function CategoriesPage() {
  const { categories, openEditor, view } = useOutletContext<DashboardContext>()
  return <main className="wrap detail-page">
    <div className="section-title justify-start"><Link className="icon" to="/extrato" aria-label="Voltar ao extrato"><ChevronLeft /></Link>
      <h1>Categorias</h1></div>
    {view.status === 'ready' ? (['income', 'expense'] as const).map(kind => {
      const group = categories.filter(item => item.kind === kind)
      return <section key={kind} className="sub-panel mt-3">
        <div className="section-title"><h2>{kind === 'income' ? 'Entradas' : 'Saídas'}</h2>
          <button className="text-action" onClick={() => openEditor({ type: 'category', kind })}>
            <Plus size={17} />Adicionar</button></div>
        {!group.length && <p className="text-muted-foreground py-3">Nenhuma categoria de {kind === 'income' ? 'entrada' : 'saída'}.</p>}
        <ul>{group.map(item => <li className="finance-row" key={item.id}><span>{item.name}
          {!item.is_active && <small>Arquivada</small>}</span>
          {item.is_active && <button className="icon" aria-label={'Editar ' + item.name}
            onClick={() => openEditor({ type: 'category', kind, item })}><Pencil size={17} /></button>}</li>)}</ul>
      </section>
    }) : <ListState view={view} subject="categorias" empty="" />}
  </main>
}
