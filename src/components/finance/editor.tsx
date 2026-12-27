import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { monday, todayInSaoPaulo } from '@/features/finance/week'
import type { Movement } from '@/features/finance/weekly-view'
import { removeMovement, saveCategory, saveMovement, type Category, type Kind } from '@/services/supabase/ledger'

export type Editor = { type: 'movement'; kind: Kind; item?: Movement }
  | { type: 'category'; kind: Kind; item?: Category }

export function FinanceEditor({ editor, categories, user, first, close, saved }: {
  first: string
  editor: Editor; categories: Category[]; user: string; close: () => void; saved: (message: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const movement = editor.type === 'movement' ? editor.item : undefined
  const category = editor.type === 'category' ? editor.item : undefined
  const direction = editor.kind === 'income' ? 'entrada' : 'saída'
  const title = editor.type === 'category' ? (category ? 'Editar categoria' : 'Categoria de ' + direction)
    : (movement ? 'Editar ' : 'Nova ') + direction
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  const value = movement?.amount_cents.padStart(3, '0')
  const today = todayInSaoPaulo()
  async function submit(data: FormData) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      let message: string
      if (editor.type === 'category') {
        await saveCategory(user, editor.kind, confirm && category ? category.name : String(data.get('name')), category?.id, confirm)
        message = confirm ? 'Categoria arquivada.' : 'Categoria salva.'
      } else if (confirm && movement) {
        await removeMovement(user, movement.id)
        message = 'Movimentação excluída.'
      } else {
        await saveMovement(user, movement?.id, editor.kind, data)
        message = editor.kind === 'income' ? 'Entrada salva.' : 'Saída salva.'
      }
      saved(message)
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message :
        'Não foi possível concluir. Confira sua conexão e consulte o extrato antes de repetir.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const destructive = category ? 'Arquivar categoria' : 'Excluir movimentação'
  return <dialog ref={dialog} className="week-sheet" aria-labelledby="editor-title"
    onCancel={event => { event.preventDefault(); if (!lock.current) close() }}>
    <form onSubmit={event => { event.preventDefault(); void submit(new FormData(event.currentTarget)) }}>
      <div className="section-title"><h2 id="editor-title">{confirm ? destructive + '?' : title}</h2>
        <button className="icon" type="button" aria-label="Fechar" disabled={busy} onClick={close}><X /></button></div>
      <fieldset hidden={confirm} disabled={confirm || busy} className="editor-fields">
        {editor.type === 'category' ? <label>Nome da categoria<input name="name" className="field" required
          maxLength={100} defaultValue={category?.name} /></label> : <>
          <label>Valor em reais<input className="field" name="amount" inputMode="decimal" placeholder="0,00"
            required defaultValue={value && value.slice(0, -2) + ',' + value.slice(-2)} /></label>
          <label>Descrição<input name="description" className="field" required defaultValue={movement?.description} /></label>
          <label>Data<input type="date" className="field" name="date" required min="1900-01-01" max="2100-12-31"
            defaultValue={movement?.occurred_on ?? (monday(today) === first ? today : first)} /></label>
          <label>Categoria<select className="field" name="category" defaultValue={movement?.category_id ?? ''}>
            <option value="">Sem categoria</option>
            {categories.filter(c => c.kind === editor.kind && (c.is_active || c.id === movement?.category_id))
              .map(c => <option key={c.id} value={c.id}>{c.name}{!c.is_active && ' (arquivada)'}</option>)}
          </select></label>
          <label>Observação <small>(opcional)</small><textarea name="notes" className="field" rows={2}
            defaultValue={movement?.notes ?? ''} /></label>
        </>}
      </fieldset>
      {confirm && <p>{category ? 'Os registros existentes continuarão associados a ' + category.name + '.'
        : 'Excluir “' + movement?.description + '” do extrato?'}</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <button type="submit" className="primary-action" disabled={busy}>{busy ? 'Aguarde…' : confirm ? 'Confirmar' : 'Salvar'}</button>
      {editor.item && <button className="text-action" type="button" disabled={busy}
        onClick={() => { setError(''); setConfirm(!confirm) }}>{confirm ? 'Cancelar' : destructive}</button>}
    </form>
  </dialog>
}
