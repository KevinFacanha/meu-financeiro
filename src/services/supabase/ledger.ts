import { z } from 'zod'
import { financialRow, transactionColumns } from './finance'
import { pages, writer, entryFields } from './ledger-common'
import { getSupabase } from './client'
import { shiftDate } from '@/features/finance/week'
import { readBills } from './bills'

const kindSchema = z.enum(['income', 'expense'])
const categorySchema = z.object({ id: z.uuid(), name: z.string(), kind: kindSchema, is_active: z.boolean() })
const movementSchema = financialRow.extend({
  description: z.string(), occurred_on: z.iso.date(), kind: kindSchema,
  bill_id: z.uuid().nullable(), category_id: z.uuid().nullable(), notes: z.string().nullable(),
})
export type Category = z.infer<typeof categorySchema>
export type Kind = Category['kind']

export type BillScope = 'all' | 'week' | 'none'

export async function readWeek(user: string, first: string, signal: AbortSignal, billScope: BillScope) {
  const db = getSupabase()
  const [rows, categoryRows] = await Promise.all([
    pages(offset => db.from('transactions').select(transactionColumns, { count: 'exact' })
      .eq('user_id', user).gte('occurred_on', first).lte('occurred_on', shiftDate(first, 6))
      .order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).order('id')
      .range(offset, offset + 249).abortSignal(signal)),
    pages(offset => db.from('categories').select('id,name,kind,is_active', { count: 'exact' })
      .eq('user_id', user).order('name').order('id').range(offset, offset + 249).abortSignal(signal)),
  ])
  const categories = categorySchema.array().parse(categoryRows)
  const names = new Map(categories.map(item => [item.id, item.name]))
  const movements = movementSchema.array().parse(rows).map(item => ({
    ...item, category: item.category_id ? names.get(item.category_id) : undefined,
  }))
  const bills = billScope === 'none' ? [] : await readBills(user, signal, billScope === 'all' ? undefined : {
    first, last: shiftDate(first, 6), paidIds: movements.flatMap(row => row.bill_id ? [row.bill_id] : []),
  })
  return { movements, categories, bills }
}

export async function saveMovement(user: string, id: string | undefined, kind: Kind, data: FormData) {
  const row = { ...entryFields(data), kind, occurred_on: String(data.get('date')) }
  const { db, token } = await writer(user)
  const table = db.from('transactions')
  const query = id ? table.update(row).eq('user_id', user).eq('id', id).is('bill_id', null) : table.insert(row)
  await query.select('id').single().setHeader('Authorization', token).throwOnError()
}

export async function removeMovement(user: string, id: string) {
  const { db, token } = await writer(user)
  await db.from('transactions').delete().eq('user_id', user).eq('id', id).is('bill_id', null)
    .select('id').single().setHeader('Authorization', token).throwOnError()
}

export async function saveCategory(user: string, kind: Kind, name: string, id?: string, archive = false) {
  const { db, token } = await writer(user)
  const table = db.from('categories')
  const row = { kind, name: name.trim() }
  if (!row.name) throw new Error('Informe o nome da categoria.')
  const query = id ? table.update(archive ? { is_active: false } : row).eq('user_id', user).eq('id', id)
    : table.insert(row)
  const { error } = await query.select('id').single().setHeader('Authorization', token)
  if (error?.code === '23505') throw new Error('Já existe uma categoria deste tipo com esse nome.')
  if (error) throw error
}
