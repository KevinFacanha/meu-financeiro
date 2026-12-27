import { CircleAlert, Clock3, ListChecks, LoaderCircle } from 'lucide-react'
import type { WeeklyView } from '@/features/finance/weekly-view'

export function ListState({ view, empty, subject }: {
  view: WeeklyView
  empty: string
  subject: string
}) {
  if (view.status === 'error') {
    return (
      <div className="list-state">
        <CircleAlert className="text-destructive" />
        <p role="alert">Não foi possível carregar {subject}.</p>
        <button className="text-action" onClick={view.retry}>Tentar novamente</button>
      </div>
    )
  }
  if (view.status === 'loading') {
    return <div role="status" className="list-state"><LoaderCircle />Carregando {subject}…</div>
  }
  return view.status === 'ready'
    ? <div className="list-state"><ListChecks /><p>{empty}</p></div>
    : <div className="list-state"><Clock3 /><p>A consulta de {subject} ainda não está disponível.</p></div>
}
