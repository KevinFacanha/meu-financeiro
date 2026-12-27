import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { env, stdin } from 'node:process'
import { after, before, describe, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { createClient } from '@supabase/supabase-js'
import { JSDOM } from 'jsdom'
import { createAppClient } from '../../src/services/supabase/client.ts'
import { createAuthStore, resetPath } from '../../src/features/auth/session.ts'

const { URL, AbortSignal } = globalThis
const api = 'http://127.0.0.1:57321'
const mail = 'http://127.0.0.1:57324'
const app = 'http://127.0.0.1:5173'
const project = 'meu_financeiro_01a'
const docker = (...args) => execFileSync('docker', args, {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
}).trim()

async function checkLocal() {
  const endpoint = docker('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}')
  assert.ok(!env.DOCKER_HOST && /^(npipe:\/\/\/\/\.\/pipe\/|unix:\/\/\/)/.test(endpoint))
  for (const [service, port, host] of [['kong', 8000, '57321'], ['db', 5432, '57322'], ['inbucket', 8025, '57324']]) {
    const name = 'supabase_' + service + '_' + project
    const label = docker('inspect', '--format', '{{index .Config.Labels "com.supabase.cli.project"}}', name)
    assert.equal(label, project)
    const ports = JSON.parse(docker('inspect', '--format', '{{json .NetworkSettings.Ports}}', name))
    assert.ok(ports[port + '/tcp'].some(p => p.HostPort === host && ['127.0.0.1', '0.0.0.0'].includes(p.HostIp)))
  }
  assert.ok(!stdin.isTTY, 'Forneça o status local pela entrada padrão.')
  let input = ''
  for await (const chunk of stdin) input += chunk
  let keys
  try { keys = JSON.parse(input.trim()) } catch { throw new Error('Status local inválido.') }
  assert.ok(keys.API_URL === api && keys.MAILPIT_URL === mail &&
    keys.PUBLISHABLE_KEY?.startsWith('sb_publishable_') && keys.SERVICE_ROLE_KEY)
  return keys
}

const request = globalThis.fetch
async function localFetch(url, options = {}) {
  assert.ok([api, mail].includes(new URL(url).origin), 'Destino externo bloqueado')
  return request(url, { ...options, redirect: 'manual', signal: AbortSignal.timeout(10000) })
}

const users = [0, 1].map(() => ({
  email: 'auth-' + randomUUID() + '@example.invalid', password: randomUUID() + 'aA9!',
}))
const [a, b] = users
const nextPassword = randomUUID() + 'aA9!'
const created = []
let admin, client, store, config, messageId
const browser = new JSDOM('', { url: app, pretendToBeVisual: true })
async function openPage(url = app) {
  store?.dispose()
  await client?.auth.dispose()
  browser.reconfigure({ url })
  client = createAppClient(config)
  store = createAuthStore(client.auth, new URL(url))
  await store.ready
  for (let i = 0; i < 100 && store.snapshot().status === 'loading'; i++) await delay(20)
  return store.snapshot()
}

async function recoveryLink() {
  for (let i = 0; i < 30; i++) {
    const inbox = await (await localFetch(mail + '/api/v1/search?query=' + encodeURIComponent('to:' + a.email))).json()
    const message = inbox.messages.find(m => m.To.some(t => t.Address === a.email))
    if (message) {
      messageId = message.ID
      const body = await (await localFetch(mail + '/api/v1/message/' + messageId)).json()
      const link = JSDOM.fragment(body.HTML).querySelector('a[href*="/verify"]')?.getAttribute('href')
      assert.ok(link && new URL(link).origin === api, 'Esperava uma URL de verificação local')
      const redirect = await localFetch(link)
      const callback = redirect.headers.get('location')
      assert.ok(callback && callback.startsWith(app + resetPath + '?') && new URL(callback).searchParams.has('code'),
        'Esperava retorno PKCE para a página local')
      return callback
    }
    await delay(200)
  }
  throw new Error('Mensagem local não recebida.')
}

describe('Auth local • SDK e sessão da aplicação', { concurrency: false }, () => {
  before(async () => {
    const keys = await checkLocal()
    globalThis.fetch = localFetch
    globalThis.window = browser.window
    globalThis.document = browser.window.document
    Object.defineProperty(globalThis, 'localStorage', { value: browser.window.localStorage, configurable: true })
    config = { url: api, publishableKey: keys.PUBLISHABLE_KEY }
    admin = createClient(api, keys.SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: randomUUID() },
    }).auth
    for (const user of users) {
      const result = await admin.admin.createUser({ ...user, email_confirm: true })
      assert.ok(!result.error && result.data.user, 'Falha ao criar fixture local')
      created.push(result.data.user.id)
    }
  })

  after(async () => {
    store?.dispose()
    await client?.auth.dispose()
    const removed = await Promise.all(created.map(id => admin.admin.deleteUser(id)))
    await admin?.dispose()
    browser.window.close()
    if (messageId) {
      const deletion = await localFetch(mail + '/api/v1/messages', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ IDs: [messageId] }),
      })
      assert.ok(deletion.ok, 'Falha ao limpar a mensagem de teste')
    }
    assert.ok(removed.every(r => !r.error), 'Falha ao remover fixtures')
    if (created.length) {
      assert.ok(created.every(id => /^[a-f0-9-]{36}$/.test(id)))
      const ids = created.map(id => "'" + id + "'").join(',')
      assert.equal(docker('exec', 'supabase_db_' + project, 'psql', '-XqAt', '-U', 'postgres', '-c',
        'select count(*) from auth.users where id in (' + ids + ')'), '0')
    }
  })

  it('inicia sem sessão e rejeita senha incorreta', async () => {
    assert.equal((await openPage()).status, 'guest')
    assert.ok((await store.login(a.email, randomUUID())).error)
    assert.equal(store.snapshot().status, 'guest')
  })
  it('autentica com a chave publicável', async () => {
    assert.ok(!(await store.login(a.email, a.password)).error)
    assert.equal(store.snapshot().user?.id, created[0])
  })
  it('restaura a sessão em outro cliente e renova pelo SDK', async () => {
    assert.equal((await openPage()).user?.id, created[0])
    assert.ok(!(await client.auth.refreshSession()).error)
    assert.equal(store.snapshot().user?.id, created[0])
  })
  it('sai, recarrega e troca de usuário sem reaproveitar a identidade', async () => {
    assert.ok(await store.logout())
    assert.equal((await openPage()).status, 'guest')
    assert.ok(!(await store.login(b.email, b.password)).error)
    assert.equal(store.snapshot().user?.id, created[1])
    assert.ok(await store.logout())
  })
  it('envia ao Mailpit e troca o código PKCE pelo evento de recuperação', async () => {
    assert.ok(!(await store.recover(a.email)).error, 'Falha no envio local')
    const state = await openPage(await recoveryLink())
    assert.equal(state.status, 'recovery')
    assert.equal(state.user.id, created[0])
  })
  it('redefine, rejeita a senha antiga e aceita a nova', async () => {
    assert.ok(await store.reset(nextPassword))
    assert.equal(store.snapshot().status, 'active')
    assert.ok(await store.logout())
    assert.ok((await store.login(a.email, a.password)).error)
    assert.ok(!(await store.login(a.email, nextPassword)).error)
    assert.ok(await store.logout())
  })
  it('recusa um código inválido e impede redefinição sem recuperação', async () => {
    assert.equal((await openPage(app + resetPath + '?code=' + randomUUID())).status, 'guest')
    assert.equal(await store.reset(randomUUID()), false)
  })
  it('ao expirar, uma sessão revogada no servidor volta ao login', async t => {
    assert.ok(!(await store.login(b.email, b.password)).error)
    const expiry = (await client.auth.getSession()).data.session.expires_at
    const other = createClient(api, config.publishableKey, {
      auth: { storageKey: randomUUID(), persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    try {
      assert.ok(!(await other.auth.signInWithPassword(b)).error)
      assert.ok(!(await other.auth.signOut({ scope: 'global' })).error)
      // O SDK pode manter o acesso ainda válido após uma falha de renovação
      // antecipada. Avançar só o relógio do cliente até o vencimento real.
      assert.ok((await client.auth.refreshSession()).error)
      t.mock.method(Date, 'now', () => (expiry + 1) * 1000)
      assert.ok((await client.auth.getSession()).error)
      assert.deepEqual(store.snapshot(), { status: 'guest', expired: true })
    } finally {
      await other.auth.dispose()
    }
  })
})
