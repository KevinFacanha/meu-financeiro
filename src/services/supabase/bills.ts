import { z } from 'zod'
import { billInPeriod, type Bill } from '@/features/finance/weekly-view'
import { getSupabase } from './client'
import { billColumns, billRow, paymentReceipt, undoPaymentArgs, type PaymentIntent } from './finance'
import { entryFields, pages, writer } from './ledger-common'

const details = billRow.extend({
  description: z.string(), due_on: z.iso.date().nullable(),
  category_id: z.uuid().nullable(), notes: z.string().nullable(),
})
const state = z.discriminatedUnion('status', [
  z.object({ status: z.literal('paid'), bill_id: z.uuid(), payment_id: z.uuid(), paid_on: z.iso.date() }),
  z.object({ status: z.enum(['pending', 'overdue']), bill_id: z.uuid(), payment_id: z.null(), paid_on: z.null() }),
])

type Period = { first: string; last: string; paidIds: string[] }

// Lotes pequenos também limitam o tamanho da URL do PostgREST.
async function byIds<T>(ids: string[], read: (batch: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = []
  for (let i = 0; i < ids.length; i += 50) {
    const { data, error } = await read(ids.slice(i, i + 50))
    if (error || !data) throw error ?? new Error('Consulta incompleta.')
    rows.push(...data)
  }
  return rows
}

export async function readBills(user: string, signal: AbortSignal, period?: Period): Promise<Bill[]> {
  const db = getSupabase()
  const table = () => db.from('bills').select(billColumns, { count: 'exact' }).eq('user_id', user)
  const rows = await pages(offset => {
    const query = table()
    if (period) query.gte('due_on', period.first).lte('due_on', period.last)
    return query.order('due_on', { nullsFirst: false }).order('id').range(offset, offset + 249).abortSignal(signal)
  })
  const accounts = new Map(details.array().parse(rows).map(row => [row.id, row]))
  if (period) {
    const missing = [...new Set(period.paidIds)].filter(id => !accounts.has(id))
    const additional = await byIds(missing, ids => table().in('id', ids).abortSignal(signal))
    for (const account of details.array().parse(additional)) accounts.set(account.id, account)
  }
  const statuses = state.array().parse(await byIds([...accounts.keys()], ids =>
    db.from('bill_statuses').select('bill_id,status,payment_id,paid_on')
      .eq('user_id', user).in('bill_id', ids).abortSignal(signal)))
  const byBill = new Map(statuses.map(row => [row.bill_id, row]))
  const result = [...accounts.values()].map(account => {
    const status = byBill.get(account.id)
    if (!status) throw new Error('A lista de contas mudou. Atualize a consulta.')
    return { ...account, ...status }
  })
  return period ? result.filter(bill => billInPeriod(bill, period.first, period.last)) : result
}

export class BillConflict extends Error {}

function checkError(error: { code: string; message: string } | null) {
  if (!error) return
  const reasons: Record<string, string> = {
    'Stale bill revision': 'A conta mudou desde que você abriu o formulário.',
    'Payment is not current': 'O pagamento selecionado já não é o atual.',
    'Bill already paid': 'Esta conta já tem um pagamento.',
    'Payment was undone': 'Este pagamento já foi desfeito.',
    'Payment is no longer active': 'Este pagamento já não está ativo.',
    'Idempotency key mismatch': 'A chave de reenvio pertence a outra operação.',
  }
  if (['PT404', 'PGRST116'].includes(error.code)) throw new BillConflict('A conta foi alterada ou já não está disponível.')
  if (error.code === '23503') throw new BillConflict('O vínculo com a categoria ou o pagamento mudou.')
  if (error.code === 'PT409') throw new BillConflict(reasons[error.message] ?? 'O banco recusou a operação por conflito.')
  if (error.code === 'PT400') throw new BillConflict('O banco recusou os dados do pagamento.')
  if (error.code === '42501') throw new Error('Sua sessão não tem permissão para esta operação.')
  throw new Error('Não foi possível confirmar a operação. Confira sua conexão.')
}

export async function saveBill(user: string, existing: Bill | undefined, form: FormData) {
  const description = String(form.get('description') ?? '').trim()
  if (!description) throw new Error('Informe uma descrição.')
  const row = {
    ...(existing?.status === 'paid' ? {} : entryFields(form)),
    description, notes: String(form.get('notes') ?? '').trim() || null,
    due_on: String(form.get('due_on') ?? '') || null,
  }
  const { db, token } = await writer(user)
  const table = db.from('bills')
  const query = existing ? table.update(row).eq('user_id', user).eq('id', existing.id)
    .eq('revision', existing.revision) : table.insert(row)
  const { data, error } = await query.select(billColumns).single().setHeader('Authorization', token)
  checkError(error)
  return details.parse(data)
}

export async function deleteBill(user: string, bill: Bill) {
  const { db, token } = await writer(user)
  const { error } = await db.from('bills').delete().eq('user_id', user).eq('id', bill.id)
    .eq('revision', bill.revision).select('id').single().setHeader('Authorization', token)
  checkError(error)
}

export async function payBill(user: string, intent: PaymentIntent) {
  const { db, token } = await writer(user)
  const { data, error } = await db.rpc('pay_bill', intent).setHeader('Authorization', token)
  checkError(error)
  const receipt = paymentReceipt.parse(data)
  if (receipt.status === 'undone' || receipt.bill_id !== intent.p_bill_id || receipt.paid_on !== intent.p_paid_on)
    throw new Error('O recibo recebido não confirmou este pagamento.')
  return receipt
}

export async function undoBill(user: string, bill: Bill) {
  if (!bill.payment_id) throw new BillConflict('Nenhum pagamento selecionado.')
  const { db, token } = await writer(user)
  const args = undoPaymentArgs(bill.id, bill.payment_id, bill.revision)
  const { data, error } = await db.rpc('undo_bill_payment', args).setHeader('Authorization', token)
  checkError(error)
  const receipt = paymentReceipt.parse(data)
  if (receipt.status !== 'undone' || receipt.payment_id !== args.p_payment_id || receipt.bill_id !== bill.id)
    throw new Error('O recibo recebido não confirmou o desfazimento.')
  return receipt
}
