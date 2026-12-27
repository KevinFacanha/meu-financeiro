import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { ZodError } from 'zod'
import { BillConflict, deleteBill, payBill, saveBill, undoBill } from '@/services/supabase/bills'
import type { Category } from '@/services/supabase/ledger'
import type { Bill } from '@/features/finance/weekly-view'
import { finishPayment, pendingPayment, preparePayment } from '@/features/finance/payment-retry'
import { dateLabel, todayInSaoPaulo } from '@/features/finance/week'
import { Amount } from './weekly-summary'
import { readAmount } from '@/domain/money'

export type BillAction = { type: 'create' }
  | { type: 'pay'; bill: Pick<Bill, 'id' | 'revision' | 'description' | 'amount_cents'> }
  | { type: 'edit' | 'undo' | 'delete'; bill: Bill }

const titles = { create: 'Nova conta', edit: 'Editar conta', pay: 'Marcar como paga',
  undo: 'Desfazer pagamento?', delete: 'Excluir conta?' }

export function BillDialog({ initial, user, categories, hidden, close, refresh, done }: {
  initial: BillAction; user: string; categories: Category[]; hidden: boolean; close: () => void
  refresh: () => void; done: (message: string, conflict?: boolean) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [action, setAction] = useState(initial)
  const bill = action.type === 'create' ? undefined : action.bill
  const editing = action.type === 'edit' ? action.bill : undefined
  const [created, setCreated] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(() => initial.type === 'pay' ? pendingPayment(user, initial.bill.id) : null)
  const formMode = action.type === 'create' || action.type === 'edit'
  const paid = editing?.status === 'paid'
  const value = bill?.amount_cents.padStart(3, '0')
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  async function submit(form: FormData) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      if (action.type === 'create' || action.type === 'edit') {
        const saved = await saveBill(user, editing, form)
        if (action.type === 'create' && form.has('alreadyPaid')) {
          setCreated(true)
          setAction({ type: 'pay', bill: saved })
          refresh()
        } else done(bill ? 'Conta atualizada.' : 'Conta cadastrada.')
      } else if (action.type === 'delete') {
        await deleteBill(user, action.bill)
        done('Conta excluída.')
      } else if (action.type === 'undo') {
        await undoBill(user, action.bill)
        done('Pagamento desfeito. A saída foi removida do extrato.')
      } else {
        const date = retry?.p_paid_on ?? String(form.get('paid_on'))
        let intent
        try {
          intent = retry ?? preparePayment(user, action.bill.id, date, action.bill.revision)
        } catch {
          setError('Não foi possível preparar o registro. Confira a data e tente novamente.')
          return
        }
        setRetry(intent)
        if (!retry && (intent.p_paid_on !== date || intent.p_expected_revision !== action.bill.revision)) {
          setError('Há um registro anterior sem confirmação. Confira a data antes de reenviar.')
          return
        }
        try {
          const receipt = await payBill(user, intent)
          finishPayment(user, intent)
          done(receipt.status === 'replayed' ? 'Pagamento já registrado. O reenvio foi confirmado.' : 'Pagamento registrado no extrato.')
        } catch (cause) {
          if (cause instanceof BillConflict) finishPayment(user, intent)
          throw cause
        }
      }
    } catch (cause) {
      if (cause instanceof BillConflict) {
        done(cause.message + ' Confira a lista atualizada.', true)
      } else if (action.type === 'pay') {
        const detail = cause instanceof Error && !(cause instanceof TypeError) && !(cause instanceof ZodError)
          ? cause.message : 'Não foi possível confirmar o recibo.'
        setError(detail + ' A conta está cadastrada. Use o reenvio para conferir o registro. Se recarregar ou sair, consulte a lista atualizada antes de repetir.')
      } else if (action.type === 'create' && cause instanceof Error && cause.message.startsWith('Não foi possível confirmar')) {
        done('Cadastro sem confirmação. Confira a lista antes de cadastrar novamente.', true)
      } else {
        setError(cause instanceof Error ? cause.message : 'Operação sem confirmação. Consulte a conta antes de repetir.')
      }
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="week-sheet" aria-labelledby="bill-title"
    onCancel={event => { event.preventDefault(); if (!lock.current) close() }}>
    <form key={action.type} onSubmit={event => { event.preventDefault(); void submit(new FormData(event.currentTarget)) }}>
      <div className="section-title"><h2 id="bill-title">{titles[action.type]}</h2>
        <button type="button" className="icon" aria-label="Fechar" disabled={busy} onClick={close}><X /></button></div>
      {created && <p role="status" className="text-income">Conta cadastrada. Agora confirme o pagamento.</p>}
      {formMode ? <fieldset className="editor-fields" disabled={busy}>
        <label>Descrição<input name="description" required className="field" defaultValue={bill?.description} /></label>
        <label>Valor em reais<input name="amount" inputMode="decimal" className="field" required disabled={paid}
          placeholder="0,00" defaultValue={value && value.slice(0, -2) + ',' + value.slice(-2)} /></label>
        <label>Vencimento <small>(opcional)</small><input type="date" name="due_on" min="0001-01-01" max="9999-12-31" className="field"
          defaultValue={editing?.due_on ?? ''} /></label>
        <label>Categoria <small>(opcional)</small><select name="category" disabled={paid} className="field"
          defaultValue={editing?.category_id ?? ''}><option value="">Sem categoria</option>
          {categories.filter(c => c.kind === 'expense' && (c.is_active || c.id === editing?.category_id))
            .map(c => <option key={c.id} value={c.id}>{c.name}{!c.is_active && ' (arquivada)'}</option>)}</select></label>
        {paid && <p className="text-sm text-muted-foreground">Para alterar o valor ou a categoria, desfaça o pagamento.</p>}
        <label>Observação <small>(opcional)</small><textarea name="notes" className="field" rows={2}
          defaultValue={editing?.notes ?? ''} /></label>
        {action.type === 'create' && <label className="bill-checkbox"><input type="checkbox" name="alreadyPaid" />
          Já paguei esta conta</label>}
      </fieldset> : bill && <>
        <p><strong>{bill.description}</strong><br /><Amount cents={readAmount(bill.amount_cents)} hidden={hidden} /></p>
        {action.type === 'pay' && <>
          <label>Data do pagamento<input type="date" name="paid_on" className="field" key={retry?.p_idempotency_key ?? 'new'}
            min="0001-01-01" max="9999-12-31" required disabled={busy || !!retry}
            defaultValue={retry?.p_paid_on ?? todayInSaoPaulo()} /></label>
          <p className="text-sm text-muted-foreground">{retry ? 'O reenvio usa a mesma data e a mesma chave do registro anterior.'
            : 'Registre aqui um pagamento que você já fez. O aplicativo não movimenta dinheiro.'}</p></>}
        {action.type === 'delete' && <p>A conta será excluída da sua lista.</p>}
        {action.type === 'undo' && <p>A saída registrada em {dateLabel(action.bill.paid_on!, { dateStyle: 'short' })} será removida do extrato. A conta voltará a ficar em aberto.</p>}
      </>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <button type="submit" className="primary-action" disabled={busy}>{busy ? 'Aguarde…' :
        action.type === 'pay' ? retry ? 'Reenviar registro' : 'Marcar como paga' : action.type === 'undo' ? 'Confirmar desfazimento' :
        action.type === 'delete' ? 'Confirmar exclusão' : action.type === 'edit' ? 'Salvar alterações' : 'Cadastrar conta'}</button>
      {action.type === 'edit' && !paid && <button type="button" className="text-action text-destructive" disabled={busy}
        onClick={() => { setAction({ type: 'delete', bill: action.bill }); setError('') }}>Excluir conta</button>}
      {!formMode && <button type="button" className="text-action" disabled={busy} onClick={close}>Cancelar</button>}
    </form>
  </dialog>
}
