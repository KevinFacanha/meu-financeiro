import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { env, stdin } from 'node:process'
import { URL, fileURLToPath } from 'node:url'
import { build, preview } from 'vite'
import { createClient } from '@supabase/supabase-js'

const api = 'http://127.0.0.1:57321'
const project = 'meu_financeiro_01a'
const db = 'supabase_db_' + project
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
assert.ok(!env.DOCKER_HOST && /^(npipe:|unix:)/.test(docker('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}')))
assert.equal(docker('inspect', '--format', '{{index .Config.Labels "com.supabase.cli.project"}}', db), project)
assert.match(docker('port', 'supabase_kong_' + project, '8000/tcp'), /:57321\b/)
let input = ''
for await (const part of stdin) input += part
const keys = JSON.parse(input.trim())
assert.equal(keys.API_URL, api)
assert.ok(keys.PUBLISHABLE_KEY.startsWith('sb_publishable_') && keys.SERVICE_ROLE_KEY)

env.VITE_SUPABASE_URL = api
env.VITE_SUPABASE_PUBLISHABLE_KEY = keys.PUBLISHABLE_KEY
const outDir = await mkdtemp(join(tmpdir(), 'financeiro-05-'))
const require = createRequire(import.meta.url)
const { chromium } = require(env.PLAYWRIGHT_CORE_PATH || 'playwright-core')
const options = { auth: { persistSession: false, autoRefreshToken: false }, global: {
  fetch(url, init) { assert.equal(new URL(url).origin, api); return globalThis.fetch(url, { ...init, redirect: 'error' }) },
} }
const admin = createClient(api, keys.SERVICE_ROLE_KEY, options)
const client = createClient(api, keys.PUBLISHABLE_KEY, options)
const id = randomUUID()
const email = 'contas-' + id.slice(0, 8) + '@example.invalid'
const password = randomUUID() + 'aA9!'
const shot = (name, width) => fileURLToPath(new URL('../../docs/capturas/fase05-' + name + '-' + width + '.png', import.meta.url))
const ok = async request => {
  const { data, error } = await request
  assert.ok(!error, error?.message)
  return data
}

let server, browser, created = false
try {
  await build({ build: { outDir }, logLevel: 'error' })
  server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' })
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch({ channel: env.BROWSER_CHANNEL || 'chrome' })
  await ok(admin.auth.admin.createUser({ id, email, password, email_confirm: true }))
  created = true
  await ok(client.auth.signInWithPassword({ email, password }))
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  const shift = days => new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10)
  const category = await ok(client.from('categories').insert({ name: 'Casa', kind: 'expense' }).select('id').single())
  await ok(client.from('bills').insert([
    { description: 'Energia', amount_cents: '19875', due_on: shift(-1) },
    { description: 'Internet', amount_cents: '9990', due_on: today },
  ]))
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await context.route('**/*', route => [api, origin].includes(new URL(route.request().url()).origin)
    ? route.continue() : route.abort())
  const page = await context.newPage()
  const button = (name, root = page) => root.getByRole('button', { name, exact: true })
  const row = description => page.getByRole('listitem').filter({ hasText: description })
  const dialog = page.getByRole('dialog')
  const login = async target => {
    await target.goto(origin)
    await target.getByLabel('E-mail').fill(email)
    await target.getByLabel('Senha', { exact: true }).fill(password)
    await button('Entrar', target).click()
    await target.getByRole('link', { name: 'Contas', exact: true }).click()
    await button('Nova conta', target).waitFor()
  }
  const capture = async (target, name, width) => {
    const overflow = await target.evaluate(() => {
      const { document } = globalThis
      const areas = [document.documentElement, ...document.querySelectorAll('.app-scroll, main, dialog[open]')]
      return areas.some(el => el.scrollWidth > el.clientWidth + 1)
    })
    assert.equal(overflow, false, 'Rolagem horizontal em ' + name + ' ' + width)
    await target.screenshot({ path: shot(name, width), animations: 'disabled' })
  }
  const account = name => ok(client.from('bills').select('id,revision::text,amount_cents::text')
    .eq('description', name).single())
  await login(page)
  await button('Nova conta').click()
  await dialog.getByLabel('Descrição').fill('Condomínio')
  await dialog.getByLabel('Valor em reais').fill('420,35')
  await dialog.getByLabel('Categoria').selectOption(category.id)
  await dialog.getByLabel('Observação').fill('Cota mensal')
  await dialog.getByLabel('Já paguei esta conta').check()
  await capture(page, 'cadastro', 390)
  await button('Cadastrar conta').click()
  await dialog.getByText('Conta cadastrada. Agora confirme o pagamento.').waitFor()
  assert.equal(await dialog.getByLabel('Data do pagamento').inputValue(), today)
  const paidOn = shift(-((new Date(today).getUTCDay() + 6) % 7))
  await dialog.getByLabel('Data do pagamento').fill(paidOn)
  const calls = []
  const rpc = '**/rest/v1/rpc/pay_bill'
  await page.route(rpc, async route => {
    calls.push(route.request().postDataJSON())
    if (calls.length === 1) { await route.abort('failed'); return }
    const reply = await route.fetch()
    assert.equal(reply.status(), 200)
    if (calls.length === 2) await route.abort('failed')
    else await route.fulfill({ response: reply })
  })
  await button('Marcar como paga', dialog).click()
  await dialog.getByRole('alert').waitFor()
  assert.equal((await ok(client.from('bills').select('id').eq('description', 'Condomínio'))).length, 1)
  assert.equal((await ok(client.from('transactions').select('id'))).length, 0)
  await capture(page, 'reenvio', 390)
  await button('Reenviar registro', dialog).click()
  await dialog.getByRole('alert').waitFor()
  // A Fase 06 conserva o reenvio apenas na página aberta, sem persistência offline.
  await button('Fechar', dialog).click()
  await button('Conferir registro', row('Condomínio')).click()
  assert.equal(await dialog.getByLabel('Data do pagamento').inputValue(), paidOn)
  await button('Reenviar registro').click()
  await page.getByText('Pagamento já registrado. O reenvio foi confirmado.').waitFor()
  assert.equal(calls.length, 3)
  assert.deepEqual(calls[0], calls[1])
  assert.deepEqual(calls[1], calls[2])
  await page.unroute(rpc)
  await page.reload()
  await button('Desfazer pagamento', row('Condomínio')).waitFor()
  const condo = await account('Condomínio')
  assert.equal(condo.amount_cents, '42035')
  const linked = async () => ok(client.from('transactions').select('id,occurred_on,amount_cents::text').eq('bill_id', condo.id))
  assert.deepEqual((await linked()).map(({ occurred_on, amount_cents }) => [occurred_on, amount_cents]), [[paidOn, '42035']])
  await page.getByLabel('Mostrar contas').selectOption('undated')
  assert.equal(await page.getByRole('listitem').count(), 1)
  await button('Editar', row('Condomínio')).click()
  assert.ok(await dialog.getByLabel('Valor em reais').isDisabled() && await dialog.getByLabel('Categoria').isDisabled())
  await dialog.getByLabel('Observação').fill('Recibo arquivado')
  await button('Salvar alterações').click()
  await page.getByText('Conta atualizada.').waitFor()
  await page.getByLabel('Mostrar contas').selectOption('all')
  await row('Energia').getByText('Vencida', { exact: true }).waitFor()
  await capture(page, 'contas', 390)
  await page.getByRole('link', { name: 'Início', exact: true }).click()
  await page.getByText('1 paga', { exact: true }).waitFor()
  await page.getByText('1 pendente', { exact: true }).waitFor()
  assert.match(await page.locator('.totals .expense dd').innerText(), /420,35/)
  await capture(page, 'painel', 390)
  await page.getByRole('link', { name: 'Extrato', exact: true }).click()
  await row('Condomínio').waitFor()
  assert.equal(await row('Condomínio').getByRole('button').count(), 0)
  await capture(page, 'extrato', 390)

  // Um segundo contexto usa mouse e viewport de desktop.
  const desktop = await browser.newContext({ viewport: { width: 1366, height: 960 } })
  await desktop.route('**/*', route => [api, origin].includes(new URL(route.request().url()).origin)
    ? route.continue() : route.abort())
  const wide = await desktop.newPage()
  await login(wide)
  await wide.getByRole('listitem').filter({ hasText: 'Condomínio' }).waitFor()
  await capture(wide, 'contas', 1366)
  await button('Nova conta', wide).click()
  await capture(wide, 'cadastro', 1366)
  await button('Fechar', wide).click()
  await wide.getByRole('link', { name: 'Início', exact: true }).click()
  await wide.getByText('1 paga', { exact: true }).waitFor()
  await capture(wide, 'painel', 1366)

  await page.getByRole('link', { name: 'Contas', exact: true }).click()
  await button('Desfazer pagamento', row('Condomínio')).click()
  await capture(page, 'desfazer', 390)
  await button('Cancelar', dialog).click()
  assert.equal((await linked()).length, 1)
  await button('Desfazer pagamento', row('Condomínio')).click()
  // O usuário mantém a confirmação aberta enquanto outra sessão desfaz e paga novamente.
  const current = await account('Condomínio')
  const undone = await ok(client.rpc('undo_bill_payment', { p_bill_id: condo.id,
    p_payment_id: (await linked())[0].id, p_expected_revision: current.revision }))
  const newer = await ok(client.rpc('pay_bill', { p_bill_id: condo.id, p_paid_on: today,
    p_idempotency_key: randomUUID(), p_expected_revision: undone.revision }))
  await button('Confirmar desfazimento', dialog).click()
  await page.getByRole('alert').filter({ hasText: 'A conta mudou' }).waitFor()
  assert.equal((await linked())[0].id, newer.payment_id)
  await button('Desfazer pagamento', row('Condomínio')).click()
  await button('Confirmar desfazimento', dialog).click()
  await page.getByText('Pagamento desfeito. A saída foi removida do extrato.').waitFor()
  assert.equal((await linked()).length, 0)
  await page.getByRole('link', { name: 'Extrato', exact: true }).click()
  await page.getByText('Nenhuma movimentação nesta semana.').waitFor()
  await page.getByRole('link', { name: 'Início', exact: true }).click()
  await page.getByText('0 pagas', { exact: true }).waitFor()
  assert.match(await page.locator('.totals .expense dd').innerText(), /R\$\s*0,00/)
  await page.getByRole('link', { name: /^Contas da semana/ }).click()
  await row('Internet').waitFor()
  assert.equal(await row('Condomínio').count(), 0)
  await button('Todos os períodos').click()
  await button('Editar', row('Condomínio')).click()
  await dialog.getByLabel('Valor em reais').fill('90071992547409,93')
  await button('Salvar alterações').click()
  await page.getByText('Conta atualizada.').waitFor()
  assert.equal((await account('Condomínio')).amount_cents, '9007199254740993')
  await button('Marcar como paga', row('Condomínio')).click()
  await ok(client.from('bills').update({ notes: 'Revisada em outra sessão' }).eq('id', condo.id))
  await button('Marcar como paga', dialog).click()
  await page.getByRole('alert').filter({ hasText: 'A conta mudou' }).waitFor()
  assert.equal((await linked()).length, 0)
  await page.setViewportSize({ width: 320, height: 568 })
  await row('Condomínio').waitFor()
  await capture(page, 'precisao', 320)
  await button('Editar', row('Condomínio')).click()
  await button('Excluir conta', dialog).click()
  await button('Cancelar', dialog).click()
  assert.equal((await account('Condomínio')).id, condo.id)
  await button('Editar', row('Condomínio')).click()
  await button('Excluir conta', dialog).click()
  await button('Confirmar exclusão', dialog).click()
  await page.getByText('Conta excluída.').waitFor()
  assert.deepEqual(await ok(client.from('bills').select('id').eq('id', condo.id)), [])
  globalThis.console.log('Fluxos da Fase 05 e capturas Chromium aprovados em 320, 390 e 1366 px.')
} finally {
  await browser?.close()
  await server?.close()
  if (created) {
    const sql = `begin;
      delete from public.transactions where user_id = '${id}';
      delete from public.bills where user_id = '${id}';
      delete from public.categories where user_id = '${id}';
      delete from auth.users where id = '${id}';
      delete from auth.audit_log_entries where payload->>'actor_id' = '${id}' or payload->'traits'->>'user_id' = '${id}';
      select count(*) from auth.users where id = '${id}';
      commit;`
    assert.equal(docker('exec', db, 'psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres', '-c', sql), '0')
  }
  await rm(outDir, { recursive: true, force: true })
}
