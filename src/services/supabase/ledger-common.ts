import { getSupabase } from './client'
import { amountPayload } from './finance'

// A contagem vem na mesma resposta da página. Uma semana só fica pronta após a última página.
export async function pages<T>(read: (offset: number) => PromiseLike<{
  data: T[] | null; error: unknown; count: number | null
}>) {
  const rows: T[] = []
  while (true) {
    const { data, error, count } = await read(rows.length)
    if (error || !data || count === null) throw error ?? new Error('Consulta incompleta')
    rows.push(...data)
    if (rows.length >= count) return rows
    if (!data.length) throw new Error('Página incompleta')
  }
}

// Fixar o token da sessão que abriu o formulário também vincula o proprietário do INSERT.
export async function writer(user: string) {
  const db = getSupabase()
  const { data: { session } } = await db.auth.getSession()
  if (session?.user.id !== user) throw new Error('Sua sessão mudou. Abra o formulário novamente.')
  return { db, token: 'Bearer ' + session.access_token }
}

export function entryFields(data: FormData) {
  const description = String(data.get('description') ?? '').trim()
  if (!description) throw new Error('Informe uma descrição.')
  const value = String(data.get('amount') ?? '').trim()
  if (!/^\d{1,17}([,.]\d{1,2})?$/.test(value)) throw new Error('Informe o valor com até duas casas decimais.')
  const [whole, fraction = ''] = value.split(/[,.]/)
  const cents = BigInt(whole + fraction.padEnd(2, '0'))
  if (cents < 1n || cents > 9223372036854775807n) throw new Error('Valor fora do intervalo permitido.')
  return { description, ...amountPayload(cents),
    category_id: String(data.get('category') ?? '') || null, notes: String(data.get('notes') ?? '').trim() || null }
}
