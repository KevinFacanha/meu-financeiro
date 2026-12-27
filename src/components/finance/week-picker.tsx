import { useRef } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { monday, shiftDate, todayInSaoPaulo, weekLabel } from '@/features/finance/week'

type Props = { first: string; onChange: (first: string) => void }

export function WeekPicker({ first, onChange }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const label = weekLabel(first)
  function select(iso: string) {
    onChange(monday(iso))
    dialog.current?.close()
  }

  return (
    <div className="week">
      <button className="icon" aria-label="Semana anterior" disabled={first <= '1900-01-01'}
        onClick={() => onChange(shiftDate(first, -7))}><ChevronLeft /></button>
      <button className="week-range" aria-haspopup="dialog" aria-label={'Escolher semana, ' + label}
        onClick={event => {
          const sheet = dialog.current
          if (!sheet) return
          sheet.querySelector('form')?.reset()
          sheet.toggleAttribute('data-pointer', event.detail > 0)
          sheet.showModal()
        }}>
        <CalendarDays size={17} /><span aria-live="polite">{label}</span>
      </button>
      <button className="icon" aria-label="Próxima semana" disabled={first >= '2100-12-27'}
        onClick={() => onChange(shiftDate(first, 7))}><ChevronRight /></button>
      <dialog ref={dialog} className="week-sheet" aria-labelledby="week-title"
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close() }}>
        <form onSubmit={event => {
          event.preventDefault()
          select(String(new FormData(event.currentTarget).get('date')))
        }}>
          <div className="section-title">
            <h2 id="week-title">Escolher semana</h2>
            <button className="icon" type="button" aria-label="Fechar" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          <label>Selecione um dia da semana desejada
            <input className="field" type="date" name="date" defaultValue={first}
              min="1900-01-01" max="2100-12-31" required />
          </label>
          <button className="primary-action" type="submit">Ir para a semana</button>
          <button className="text-action" type="button" onClick={() => select(todayInSaoPaulo())}>
            Voltar à semana atual
          </button>
        </form>
      </dialog>
    </div>
  )
}
