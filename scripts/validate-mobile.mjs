// Validação isolada: build com configuração fictícia, API simulada e rede externa bloqueada.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import { env } from 'node:process'
import { build } from 'vite'

const require = createRequire(import.meta.url)
const { chromium } = require(env.PLAYWRIGHT_CORE_PATH || 'playwright-core')
const api = 'http://127.0.0.1:57321'
env.VITE_SUPABASE_URL = api
env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_browser_fixture'
const outDir = await mkdtemp(join(tmpdir(), 'financeiro-06-'))
const config = JSON.parse(await readFile('vercel.json', 'utf8'))
const rewrite = new RegExp('^' + config.rewrites[0].source + '$')
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' }
let browser, server
const errors = []
let reads = 0
try {
  await build({ build: { outDir }, logLevel: 'error' })
  // Reproduz as regras locais. A plataforma Vercel ainda precisa de smoke test após publicação.
  server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname
    const file = resolve(outDir, '.' + (rewrite.test(path) ? '/index.html' : path))
    if (!file.startsWith(outDir + sep)) { response.writeHead(403).end(); return }
    try {
      const body = await readFile(file)
      response.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream',
        ...Object.fromEntries(config.headers[0].headers.map(header => [header.key, header.value])) }).end(body)
    } catch { response.writeHead(404).end() }
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  const origin = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({ channel: env.BROWSER_CHANNEL || 'chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  const billId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  const categoryId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  let authenticated = false
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin === origin) return route.continue()
    if (url.origin !== api) return route.abort()
    // Não permite nenhuma escrita financeira durante a inspeção.
    assert.equal(route.request().method(), 'GET')
    reads++
    const tables = {
      transactions: [{ id, amount_cents: '125050', description: 'Entrada de demonstração', occurred_on: today,
        kind: 'income', bill_id: null, category_id: null, notes: null }],
      categories: [{ id: categoryId, name: 'Casa', kind: 'expense', is_active: true }],
      bills: [{ id: billId, revision: '1', description: 'Conta de demonstração', amount_cents: '19875',
        due_on: today, category_id: categoryId, notes: null }],
      bill_statuses: [{ bill_id: billId, status: 'pending', payment_id: null, paid_on: null }],
    }
    const data = tables[url.pathname.split('/').at(-1)]
    assert.ok(data, url.pathname)
    return route.fulfill({ status: 200, headers: { 'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': origin, 'Access-Control-Expose-Headers': 'Content-Range',
      'Content-Range': `0-${data.length - 1}/${data.length}`, 'Cache-Control': 'no-store' }, body: JSON.stringify(data) })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(({ api, id }) => {
    if (sessionStorage.getItem('fixture-active') !== 'yes') return
    localStorage.setItem('meu-financeiro:' + new URL(api).host, JSON.stringify({
      access_token: 'fixture-access', refresh_token: 'fixture-refresh', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
      user: { id, email: 'demo@example.invalid', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' },
    }))
    localStorage.setItem('meu-financeiro:pagamento:legado:conta', 'legacy-fixture')
  }, { api, id })
  await mkdir('docs/capturas', { recursive: true })
  async function fits(label) {
    const sizes = await page.evaluate(() => {
      const root = document.documentElement
      const scroll = document.querySelector('.app-scroll')
      const dialog = document.querySelector('dialog[open]')
      return { width: root.clientWidth, full: root.scrollWidth, scrollWidth: scroll?.clientWidth,
        scrollFull: scroll?.scrollWidth, dialogWidth: dialog?.clientWidth, dialogFull: dialog?.scrollWidth }
    })
    assert.ok(sizes.full <= sizes.width + 1, label + ': documento')
    if (sizes.scrollWidth) assert.ok(sizes.scrollFull <= sizes.scrollWidth + 1, label + ': conteúdo')
    if (sizes.dialogWidth) assert.ok(sizes.dialogFull <= sizes.dialogWidth + 1, label + ': diálogo')
  }
  async function shot(label, width = 390) {
    await fits(label)
    await page.screenshot({ path: `docs/capturas/fase06-${label}-${width}.png` })
  }
  for (const [path, heading, label] of [
    ['/login', 'Entrar', 'login'], ['/recuperar-senha', 'Recuperar senha', 'recuperacao'],
    ['/redefinir-senha', 'Link inválido ou expirado', 'redefinicao'],
  ]) {
    const response = await page.goto(origin + path)
    assert.equal(response.status(), 200)
    await page.getByRole('heading', { name: heading, exact: true }).waitFor()
    await page.reload()
    await page.getByRole('heading', { name: heading, exact: true }).waitFor()
    await shot(label)
  }
  for (const path of ['/', '/extrato', '/contas', '/categorias']) {
    await page.goto(origin + path)
    await page.getByRole('heading', { name: 'Entrar', exact: true }).waitFor()
    assert.ok(page.url().endsWith('/login'))
  }
  await page.goto(origin + '/login')
  const cdp = await context.newCDPSession(page)
  const appManifest = await cdp.send('Page.getAppManifest')
  assert.equal(appManifest.errors.length, 0)
  assert.equal(JSON.parse(appManifest.data).display, 'standalone')
  // Decodifica os PNGs no navegador e confere a área segura circular e a opacidade.
  await page.evaluate(async () => {
    for (const file of ['/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png', '/apple-touch-icon.png', '/favicon-32.png']) {
      const img = new Image(); img.src = file; await img.decode()
      const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height
      const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0)
      const { data } = ctx.getImageData(0, 0, img.width, img.height)
      let ink = 0
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] !== 255) throw new Error(file + ': transparência')
        if (data[i] > 60) {
          ink++
          const x = (i / 4) % img.width + .5 - img.width / 2
          const y = Math.floor(i / 4 / img.width) + .5 - img.height / 2
          if (file.includes('maskable') && Math.hypot(x, y) > img.width * .4) throw new Error('Símbolo fora da área segura')
        }
      }
      if (!ink) throw new Error(file + ': vazio')
    }
  })
  for (const [path, type] of [['/manifest.webmanifest', 'application/manifest+json'], ['/icons/icon-192.png', 'image/png'], ['/favicon.svg', 'image/svg+xml']]) {
    const response = await context.request.get(origin + path)
    assert.equal(response.status(), 200)
    assert.equal(response.headers()['content-type'], type)
    assert.equal(response.headers()['cache-control'], 'no-store')
  }
  assert.equal((await context.request.get(origin + '/icons/missing.png')).status(), 404)
  authenticated = true
  await page.evaluate(() => sessionStorage.setItem('fixture-active', 'yes'))
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [768, 1024], [1366, 960]]) {
    await page.setViewportSize({ width, height })
    await page.goto(origin + '/')
    await page.locator('.finance-row').filter({ hasText: 'Entrada de demonstração' }).waitFor()
    await page.reload()
    try {
      await page.locator('.finance-row').filter({ hasText: 'Entrada de demonstração' }).waitFor()
    } catch (error) {
      console.log({ route: new URL(page.url()).pathname, reads, errors, page: await page.locator('body').innerText() })
      throw error
    }
    await shot('painel', width)
    const geometry = await page.evaluate(() => {
      const footer = document.querySelector('.app-footer').getBoundingClientRect()
      const scroll = document.querySelector('.app-scroll').getBoundingClientRect()
      return { bottom: footer.bottom, top: footer.top, scrollBottom: scroll.bottom, height: innerHeight }
    })
    assert.ok(geometry.bottom <= geometry.height + 1 && geometry.scrollBottom <= geometry.top + 1)
    if (width === 390 || width === 320) {
      await page.getByRole('button', { name: 'Nova entrada' }).click()
      await page.getByRole('dialog').waitFor()
      await shot('formulario', width)
      assert.ok(await page.getByRole('dialog').locator('input').evaluateAll(inputs => inputs.every(input => parseFloat(getComputedStyle(input).fontSize) >= 16)))
      const save = page.getByRole('button', { name: 'Salvar', exact: true })
      await save.scrollIntoViewIfNeeded()
      const box = await save.boundingBox()
      assert.ok(box && box.y >= 0 && box.y + box.height <= height + 1, 'Salvar alcançável pela rolagem do diálogo')
      await page.getByRole('button', { name: 'Fechar' }).click()
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  for (const [path, label] of [['/extrato', 'extrato'], ['/contas', 'contas'], ['/categorias', 'categorias']]) {
    await page.goto(origin + path)
    await page.locator('.app-footer').waitFor()
    await page.getByText('Carregando…', { exact: true }).waitFor({ state: 'hidden' })
    await page.reload()
    await page.getByText('Carregando…', { exact: true }).waitFor({ state: 'hidden' })
    await shot(label)
  }
  const storage = await page.evaluate(async () => ({
    keys: Object.keys(localStorage), caches: await caches.keys(), workers: (await navigator.serviceWorker.getRegistrations()).length,
  }))
  assert.deepEqual(storage.keys, ['meu-financeiro:127.0.0.1:57321'])
  assert.deepEqual(storage.caches, [])
  assert.equal(storage.workers, 0)
  assert.ok(authenticated && reads > 0)
  assert.deepEqual(errors, [])
  console.log('Chromium: 7 rotas diretas/recarga, guardas, 5 viewports, diálogos, dock, PNGs opacos, maskable e manifesto CDP OK. Nenhum acesso remoto. Sem cache SW. Standalone real e teclado virtual em aparelho pendentes.')
} finally {
  await browser?.close()
  if (server) await new Promise(done => server.close(done))
  await rm(outDir, { recursive: true, force: true })
}
