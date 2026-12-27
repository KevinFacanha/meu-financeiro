import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { env, stdin } from 'node:process'
import { after, before, describe, it } from 'node:test'
import { createClient } from '@supabase/supabase-js'

import { readAmount, readTotal, sumCents, writeTotal } from '../../src/domain/money.ts'
import {
  amountPayload, billColumns, billRow, financialRow, newPaymentIntent,
  paymentReceipt, transactionColumns, undoPaymentArgs,
} from '../../src/services/supabase/finance.ts'

const { URL, fetch, AbortSignal } = globalThis
const project = 'meu_financeiro_01a'
const origin = 'http://127.0.0.1:57321'
const db = 'supabase_db_' + project
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const date = '2026-01-12'
const later = '2026-01-13'
const bill = { description: 'Energia', ...amountPayload(4321n), due_on: '2020-01-01' }
const entry = { description: 'Diária', ...amountPayload(123n), kind: 'expense', occurred_on: date }

function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

async function localKeys() {
  const endpoint = docker('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}')
  assert.ok(!env.DOCKER_HOST && /^(npipe:\/\/\/\/\.\/pipe\/|unix:\/\/\/)/.test(endpoint))
  for (const [name, port, host] of [['kong', 8000, '57321'], ['db', 5432, '57322']]) {
    const container = 'supabase_' + name + '_' + project
    const label = docker('inspect', '--format', '{{index .Config.Labels "com.supabase.cli.project"}}', container)
    assert.equal(label, project)
    const ports = JSON.parse(docker('inspect', '--format', '{{json .NetworkSettings.Ports}}', container))
    assert.ok(ports[port + '/tcp'].some(p => p.HostPort === host && ['0.0.0.0', '127.0.0.1'].includes(p.HostIp)))
  }
  if (stdin.isTTY) throw new Error('Passe o JSON do status local pela entrada padrão.')
  let input = ''
  for await (const chunk of stdin) input += chunk
  let keys
  try {
    keys = JSON.parse(input.trim())
  } catch {
    throw new Error('Status local ausente ou inválido.')
  }
  assert.ok(keys.API_URL === origin && keys.ANON_KEY && keys.SERVICE_ROLE_KEY)
  return keys
}

function client(key) {
  return createClient(origin, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      async fetch(url, options) {
        assert.ok(new URL(url).origin === origin)
        return fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(15000) })
      },
    },
  })
}

async function ok(request) {
  const { error, data, status } = await request
  if (error) throw new Error(`Falha na API (${status}, ${error.code ?? 'sem código'})`)
  return data
}

async function denied(request, code) {
  const { error, status } = await request
  assert.ok(status >= 400 && status < 500, `Esperava recusa, HTTP ${status}`)
  assert.equal(error?.code, code)
}

const columns = table => table === 'bills' ? billColumns : table === 'transactions' ? transactionColumns : '*'
async function insert(api, table, row) {
  const data = await ok(api.from(table).insert(row).select(columns(table)).single())
  if (table === 'bills') return billRow.parse(data)
  if (table === 'transactions') return financialRow.parse(data)
  return data
}
const pay = (api, intent) => api.rpc('pay_bill', intent)
const undo = (api, id, payment, revision) =>
  api.rpc('undo_bill_payment', undoPaymentArgs(id, payment, revision))
const state = (api, id) => ok(api.from('bill_statuses').select().eq('bill_id', id).single())
const payments = (api, id) => ok(api.from('transactions').select(transactionColumns).eq('bill_id', id))
const getBill = async (api, id) => billRow.parse(await ok(api.from('bills').select(billColumns).eq('id', id).single()))
const receipt = async request => paymentReceipt.parse(await ok(request))

async function rejected(request, status, message, code = 'PT' + status) {
  const response = await request
  assert.equal(response.status, status)
  assert.equal(response.error?.code, code)
  if (message) assert.equal(response.error.message, message)
  assert.equal(response.data, null)
  return response.error
}

// Os IDs são escolhidos antes da criação para permitir limpeza até após perda de resposta.
const owners = [randomUUID(), randomUUID()]
let anon, a, b, anonKey

async function paidFixture({ api, category }) {
  const account = await insert(api, 'bills', { ...bill, category_id: category.id })
  const intent = newPaymentIntent(account.id, date, account.revision)
  const first = await receipt(pay(api, intent))
  assert.equal(first.status, 'paid')
  assert.equal(first.revision, '2')
  assert.equal(first.paid_on, date)
  assert.equal(first.amount_cents, bill.amount_cents)
  assert.equal(first.bill_id, account.id)
  return { api, id: account.id, paid: first.payment_id, intent, first }
}

async function prepare(admin, key, id) {
  const email = 'http-' + id + '@example.invalid'
  const password = randomUUID() + 'aA9!'
  const created = await ok(admin.createUser({ id, email, password, email_confirm: true }))
  assert.ok(created.user.id === id)
  const api = client(key)
  const { session } = await ok(api.auth.signInWithPassword({ email, password }))
  assert.ok(session?.access_token.split('.').length === 3 && session.user.id === id)
  const category = await insert(api, 'categories', { name: 'Casa', kind: 'expense' })
  const transaction = await insert(api, 'transactions', { ...entry, category_id: category.id })
  const account = await insert(api, 'bills', { ...bill, category_id: category.id })
  return { api, id, category, transaction, account }
}

function cleanup() {
  // service_role não tem DELETE nas tabelas. Limpar somente estes dois UUIDs locais.
  assert.ok(owners.every(id => uuid.test(id)))
  const ids = owners.map(id => "'" + id + "'").join(',')
  const events = `(payload->>'action' = 'login' and payload->>'actor_id' in (${ids}))
    or (payload->>'action' = 'user_signedup' and payload->'traits'->>'user_id' in (${ids}))`
  const result = docker('exec', db, 'psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres', '-c', `
    begin;
    set local lock_timeout = '10s';
    delete from public.transactions where user_id in (${ids});
    delete from public.bills where user_id in (${ids});
    delete from public.categories where user_id in (${ids});
    delete from auth.users where id in (${ids});
    delete from auth.audit_log_entries where ${events};
    select (select count(*) from auth.users where id in (${ids}))
         + (select count(*) from auth.audit_log_entries where ${events})
         + (select count(*) from auth.identities where user_id in (${ids}))
         + (select count(*) from auth.sessions where user_id in (${ids}))
         + (select count(*) from auth.refresh_tokens where user_id in (${ids}))
         + (select count(*) from finance_private.payment_intents where user_id in (${ids}))
         + (select count(*) from public.transactions where user_id in (${ids}))
         + (select count(*) from public.bills where user_id in (${ids}))
         + (select count(*) from public.categories where user_id in (${ids}));
    commit;`)
  assert.equal(result, '0', 'Restaram fixtures locais')
}

describe('Meu Financeiro • HTTP local', { concurrency: false }, () => {
  let started = false
  before(async () => {
    const keys = await localKeys()
    anonKey = keys.ANON_KEY
    anon = client(anonKey)
    const admin = client(keys.SERVICE_ROLE_KEY).auth.admin
    started = true
    a = await prepare(admin, keys.ANON_KEY, owners[0])
    b = await prepare(admin, keys.ANON_KEY, owners[1])
  })
  after(() => { if (started) cleanup() })

  it('confirma duas sessões distintas com o servidor Auth', async () => {
    assert.notEqual(a.id, b.id)
    for (const { api, id } of [a, b]) {
      const { user } = await ok(api.auth.getUser())
      assert.ok(user.id === id && user.role === 'authenticated')
    }
  })

  for (const [table, field] of [['categories', 'category'], ['transactions', 'transaction'], ['bills', 'account']]) {
    it(table + ' • cadastro, leitura e isolamento nos dois sentidos', async () => {
      for (const [self, other] of [[a, b], [b, a]]) {
        const row = self[field]
        assert.equal(row.user_id, self.id)
        const rows = await ok(self.api.from(table).select(columns(table)).in('id', [row.id, other[field].id]))
        assert.deepEqual(rows, [row])
        const patch = table === 'categories' ? { name: 'Outro' } : amountPayload(9n)
        const foreign = other[field].id
        assert.deepEqual(await ok(self.api.from(table).update(patch).eq('id', foreign).select(columns(table))), [])
        assert.deepEqual(await ok(self.api.from(table).delete().eq('id', foreign).select(columns(table))), [])
      }
    })

    it(table + ' • dono, ID e auditoria protegidos', async () => {
      const row = table === 'categories' ? { name: 'Extra', kind: 'expense' } : table === 'bills' ? bill : entry
      await denied(a.api.from(table).insert({ ...row, user_id: b.id }), '42501')
      for (const patch of [{ user_id: b.id }, { id: randomUUID() }, { created_at: date }, { updated_at: date }]) {
        await denied(a.api.from(table).update(patch).eq('id', a[field].id), '42501')
      }
    })
  }

  it('nega leitura, escrita e RPCs sem sessão', async () => {
    for (const table of ['categories', 'transactions', 'bills', 'bill_statuses']) {
      await denied(anon.from(table).select(columns(table)), '42501')
    }
    await denied(anon.from('bills').insert(bill), '42501')
    await denied(pay(anon, newPaymentIntent(a.account.id, date, '1')), '42501')
    await denied(undo(anon, a.account.id, randomUUID(), '1'), '42501')
  })

  it('recusa referências a categorias de outro dono', async () => {
    for (const [table, row, id] of [['bills', bill, a.account.id], ['transactions', entry, a.transaction.id]]) {
      const patch = { category_id: b.category.id }
      await denied(a.api.from(table).insert({ ...row, ...patch }), '23503')
      await denied(a.api.from(table).update(patch).eq('id', id), '23503')
    }
  })

  it('mantém as funções internas fora da Data API', async () => {
    const args = { ...newPaymentIntent(a.account.id, date, '1'), p_action: 'pay', p_payment_id: null }
    for (const api of [anon, a.api]) {
      for (const [fn, params] of [['change_payment', args], ['set_audit_times', {}], ['advance_bill_revision', {}]]) {
        await denied(api.rpc(fn, params), 'PGRST202')
        await denied(api.schema('finance_private').rpc(fn, params), 'PGRST106')
      }
    }
  })

  it('isola a view antes e depois da quitação, inclusive com IDs conhecidos', async () => {
    const ids = [a.account.id, b.account.id]
    for (const self of [a, b]) {
      const rows = await ok(self.api.from('bill_statuses').select().in('bill_id', ids))
      assert.deepEqual(rows, [{ bill_id: self.account.id, user_id: self.id, status: 'overdue', paid_on: null, payment_id: null }])
    }
    const { payment_id: paid } = await receipt(pay(b.api, newPaymentIntent(b.account.id, date, '1')))
    assert.match(paid, uuid)
    assert.deepEqual(await state(b.api, b.account.id), {
      bill_id: b.account.id, user_id: b.id, status: 'paid', payment_id: paid, paid_on: date,
    })
    assert.deepEqual(await ok(a.api.from('bill_statuses').select().eq('bill_id', b.account.id)), [])
    assert.deepEqual(await ok(a.api.from('bill_statuses').select().eq('payment_id', paid)), [])
    assert.deepEqual(await payments(a.api, b.account.id), [])
  })

  it('bloqueia as duas assinaturas antigas sem efeitos', async () => {
    const { api, id, paid } = await paidFixture(a)
    await rejected(api.rpc('pay_bill', { p_bill_id: id, p_paid_on: date }), 404, null, 'PGRST202')
    await rejected(api.rpc('undo_bill_payment', { p_bill_id: id, p_payment_id: paid }), 404, null, 'PGRST202')
    assert.equal((await state(api, id)).payment_id, paid)
    const pending = await insert(api, 'bills', bill)
    await rejected(api.rpc('pay_bill', { p_bill_id: pending.id, p_paid_on: date }), 404, null, 'PGRST202')
    assert.deepEqual(await payments(api, pending.id), [])
  })

  it('HTTP 404 idêntico para conta alheia e inexistente nas duas operações', async () => {
    const { id, paid, intent } = await paidFixture(b)
    const missing = randomUUID()
    const errors = []
    for (const target of [id, missing]) {
      errors.push(await rejected(pay(a.api, { ...intent, p_bill_id: target }), 404, 'Bill not found'))
      errors.push(await rejected(undo(a.api, target, paid, '2'), 404, 'Bill not found'))
    }
    for (const error of errors) assert.deepEqual(error, errors[0])
    assert.equal((await state(b.api, id)).payment_id, paid)
  })

  it('não permite gravar revisão nem ler o histórico', async () => {
    await denied(a.api.from('bills').insert({ ...bill, revision: '99' }), '42501')
    await denied(a.api.from('bills').update({ revision: '99' }).eq('id', a.account.id), '42501')
    for (const api of [anon, a.api, b.api]) {
      await denied(api.from('payment_intents').select(), 'PGRST205')
      await denied(api.schema('finance_private').from('payment_intents').select(), 'PGRST106')
    }
  })

  it('recusa vínculo direto de movimentação própria ou alheia', async () => {
    for (const id of [a.account.id, b.account.id]) {
      await denied(a.api.from('transactions').insert({
        ...entry, amount_cents: bill.amount_cents, bill_id: id, category_id: a.category.id,
      }), '42501')
      await denied(a.api.from('transactions').update({ bill_id: id }).eq('id', a.transaction.id), '42501')
    }
  })

  it('repete só a intenção original e mantém uma única saída integral com a data real', async () => {
    const { api, account: { id, revision } } = a
    const intent = newPaymentIntent(id, date, revision)
    const first = await receipt(pay(api, intent))
    assert.equal(first.status, 'paid')
    assert.equal(first.paid_on, date)
    assert.deepEqual(await receipt(pay(api, intent)), { ...first, status: 'replayed' })
    for (const changes of [{ p_paid_on: later }, { p_expected_revision: '2' }]) {
      await rejected(pay(api, { ...intent, ...changes }), 409, 'Idempotency key mismatch')
    }
    await rejected(pay(api, newPaymentIntent(id, later, first.revision)), 409, 'Bill already paid')
    assert.equal((await state(api, id)).paid_on, date)
    const rows = await payments(api, id)
    assert.equal(rows.length, 1)
    const [row] = rows
    assert.equal(row.id, first.payment_id)
    assert.equal(row.kind, 'expense')
    assert.equal(row.amount_cents, bill.amount_cents)
    assert.equal(row.category_id, a.category.id)
    assert.equal(row.occurred_on, date)
  })

  it('vincula a chave à conta e permite a mesma chave para outro usuário', async () => {
    const { intent, paid } = await paidFixture(a)
    const other = await insert(a.api, 'bills', bill)
    await rejected(pay(a.api, { ...intent, p_bill_id: other.id }), 409, 'Idempotency key mismatch')
    assert.deepEqual(await payments(a.api, other.id), [])
    const own = await insert(b.api, 'bills', bill)
    const second = await receipt(pay(b.api, { ...intent, p_bill_id: own.id }))
    assert.notEqual(second.payment_id, paid)
    assert.equal(second.bill_id, own.id)
    assert.equal((await receipt(pay(a.api, intent))).payment_id, paid)
  })

  it('envios HTTP simultâneos confirmam um pagamento e um desfazimento', async () => {
    const { api } = a
    const { id, revision } = await insert(api, 'bills', bill)
    const intent = newPaymentIntent(id, date, revision)
    const results = await Promise.all([receipt(pay(api, intent)), receipt(pay(api, intent))])
    assert.deepEqual(results.map(row => row.status).sort(), ['paid', 'replayed'])
    const [first, second] = results
    assert.equal(first.payment_id, second.payment_id)
    assert.equal((await payments(api, id)).length, 1)
    const cancel = () => undo(api, id, first.payment_id, first.revision)
    const responses = await Promise.all([cancel(), cancel()])
    assert.deepEqual(responses.map(row => row.status).sort(), [200, 409])
    assert.equal(responses.find(row => row.error).error.code, 'PT409')
    assert.equal(paymentReceipt.parse(responses.find(row => row.data).data).status, 'undone')
    assert.deepEqual(await payments(api, id), [])
    await rejected(pay(api, intent), 409, 'Payment was undone')
  })

  it('impede alteração de valor e categoria e exclusão da conta paga', async () => {
    const { api, id } = await paidFixture(a)
    const account = await getBill(api, id)
    const other = await insert(api, 'categories', { name: 'Outra', kind: 'expense' })
    for (const patch of [amountPayload(100n), { category_id: null }, { category_id: other.id }]) {
      await denied(api.from('bills').update(patch).eq('id', id), '23503')
    }
    await denied(api.from('bills').delete().eq('id', id), '23503')
    assert.deepEqual(await getBill(api, id), account)
  })

  it('permite editar metadados da conta e preserva a descrição original da saída', async () => {
    const { api, id } = await paidFixture(a)
    const patch = { description: 'Nova descrição', notes: 'Revisada', due_on: null }
    assert.deepEqual(await ok(api.from('bills').update(patch).eq('id', id)
      .select('description,notes,due_on').single()), patch)
    assert.equal((await payments(api, id))[0].description, bill.description)
    assert.equal((await state(api, id)).status, 'paid')
  })

  it('filtra UPDATE e DELETE diretos da saída e recusa desvinculação', async () => {
    const { api, id } = await paidFixture(a)
    const [row] = await payments(api, id)
    const patch = { notes: 'Alterada', ...amountPayload(1n), occurred_on: later }
    assert.deepEqual(await ok(api.from('transactions').update(patch).eq('id', row.id).select(transactionColumns)), [])
    assert.deepEqual(await ok(api.from('transactions').delete().eq('id', row.id).select(transactionColumns)), [])
    await denied(api.from('transactions').update({ bill_id: null }).eq('id', row.id), '42501')
    assert.deepEqual(await payments(api, id), [row])
  })

  it('bloqueia reenvio após desfazer e após nova quitação, inclusive desfazimento atrasado', async () => {
    const { api, id, paid, intent, first } = await paidFixture(a)
    const removed = await receipt(undo(api, id, paid, first.revision))
    assert.deepEqual(removed, { ...first, status: 'undone', revision: '3' })
    await rejected(undo(api, id, paid, first.revision), 409, 'Stale bill revision')
    await rejected(undo(api, id, paid, removed.revision), 409, 'Payment is not current')
    await rejected(pay(api, intent), 409, 'Payment was undone')
    assert.equal((await state(api, id)).status, 'overdue')
    assert.deepEqual(await payments(api, id), [])
    const next = newPaymentIntent(id, later, removed.revision)
    const second = await receipt(pay(api, next))
    assert.notEqual(second.payment_id, paid)
    assert.equal(second.paid_on, later)
    await rejected(pay(api, intent), 409, 'Payment was undone')
    await rejected(undo(api, id, paid, first.revision), 409, 'Stale bill revision')
    await rejected(undo(api, id, paid, second.revision), 409, 'Payment is not current')
    assert.equal((await state(api, id)).payment_id, second.payment_id)
    assert.equal((await payments(api, id)).length, 1)
  })

  it('reenvio após desfazer e editar não recria a despesa nem aceita intenção desatualizada', async () => {
    const { api, id, paid, intent } = await paidFixture(a)
    const removed = await receipt(undo(api, id, paid, '2'))
    const stale = newPaymentIntent(id, date, removed.revision)
    const edited = billRow.parse(await ok(api.from('bills').update(amountPayload(9000n))
      .eq('id', id).select(billColumns).single()))
    assert.equal(edited.revision, '4')
    await rejected(pay(api, intent), 409, 'Payment was undone')
    await rejected(pay(api, stale), 409, 'Stale bill revision')
    await rejected(pay(api, { ...intent, p_expected_revision: edited.revision }), 409, 'Idempotency key mismatch')
    assert.deepEqual(await payments(api, id), [])
    const second = await receipt(pay(api, newPaymentIntent(id, date, edited.revision)))
    assert.notEqual(second.payment_id, paid)
    assert.equal(second.amount_cents, '9000')
    assert.equal((await payments(api, id))[0].amount_cents, '9000')
  })

  it('HTTP 400 para datas inválidas antes e depois de pagar e antes de consultar o dono', async () => {
    const { api } = a
    const { id } = await insert(api, 'bills', bill)
    const intent = newPaymentIntent(id, date, '1')
    const invalid = async () => {
      for (const p_paid_on of ['infinity', '-infinity', '2026-02-29', 'today', '', null]) {
        await rejected(pay(api, { ...intent, p_paid_on }), 400, 'Invalid payment arguments')
      }
    }
    await invalid()
    await rejected(pay(b.api, { ...intent, p_paid_on: 'infinity' }), 400, 'Invalid payment arguments')
    assert.deepEqual(await payments(api, id), [])
    const first = await receipt(pay(api, intent))
    await invalid()
    assert.equal((await state(api, id)).payment_id, first.payment_id)
    assert.equal((await state(api, id)).paid_on, date)
  })

  it('HTTP 400 para argumentos nulos, revisão inválida e chave malformada', async () => {
    const { api, id, intent } = await paidFixture(a)
    for (const patch of [{ p_bill_id: null }, { p_expected_revision: '0' }, { p_expected_revision: null },
      { p_idempotency_key: null }, { p_idempotency_key: '00000000-0000-0000-0000-000000000000' }]) {
      await rejected(pay(api, { ...intent, ...patch }), 400)
    }
    await rejected(pay(api, { ...intent, p_idempotency_key: 'erro' }), 400, null, '22P02')
    await rejected(api.rpc('undo_bill_payment', {
      p_bill_id: id, p_payment_id: null, p_expected_revision: '2',
    }), 400)
  })

  it('soma centavos exatos acima do limite seguro JS e acima de int64', async () => {
    for (const [value, extra, expected] of [
      [9007199254740991n, 2n, '9007199254740993'],
      [9223372036854775807n, 9223372036854775807n, '18446744073709551614'],
    ]) {
      const ids = await ok(a.api.from('transactions').insert(
        [value, extra].map(cents => ({ ...entry, ...amountPayload(cents) })),
      ).select('id'))
      const rows = await ok(a.api.from('transactions').select(transactionColumns).in('id', ids.map(row => row.id)))
      assert.equal(rows.length, 2)
      const total = sumCents(rows.map(row => readAmount(financialRow.parse(row).amount_cents)))
      assert.equal(writeTotal(total), expected)
      assert.equal(readTotal(expected), total)
    }
  })

  for (const [table, row] of [['bills', bill], ['transactions', entry]]) {
    it(table + ' • ida e volta exata em escrita, leitura e atualização', async () => {
      for (const amount of ['9007199254740991', '9007199254740993', '9223372036854775807']) {
        const created = await insert(a.api, table, { ...row, ...amountPayload(readAmount(amount)) })
        assert.equal(created.amount_cents, amount)
        // Controle negativo da auditoria. Inspecionar o JSON numérico bruto sem decodificá-lo.
        const { session } = await ok(a.api.auth.getSession())
        const raw = await fetch(origin + '/rest/v1/' + table + '?select=amount_cents&id=eq.' + created.id, {
          headers: { apikey: anonKey, Authorization: 'Bearer ' + session.access_token },
          redirect: 'error', signal: AbortSignal.timeout(15000),
        })
        assert.equal(raw.status, 200)
        assert.equal((await raw.text()).match(/"amount_cents"\s*:\s*(\d+)/)?.[1], amount)
        const stored = financialRow.parse(await ok(a.api.from(table)
          .select(columns(table)).eq('id', created.id).single()))
        assert.equal(stored.amount_cents, amount)
        const updated = await ok(a.api.from(table).update(amountPayload(readAmount(stored.amount_cents)))
          .eq('id', created.id).select('exact:amount_cents::text').single())
        assert.equal(updated.exact, amount)
        if (table === 'bills') {
          const current = await getBill(a.api, stored.id)
          const result = await receipt(pay(a.api, newPaymentIntent(current.id, date, current.revision)))
          assert.equal(result.amount_cents, amount)
          assert.equal((await payments(a.api, stored.id))[0].amount_cents, amount)
        }
      }
    })
  }
})
