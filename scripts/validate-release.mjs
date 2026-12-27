import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const manifest = JSON.parse(await readFile('dist/manifest.webmanifest', 'utf8'))
assert.equal(manifest.name, 'Meu Financeiro')
assert.equal(manifest.short_name, 'Financeiro')
for (const key of ['id', 'start_url', 'scope']) assert.equal(manifest[key], '/')
assert.equal(manifest.display, 'standalone')
assert.equal(manifest.theme_color, '#151516')
assert.equal(manifest.background_color, '#151516')
assert.equal(manifest.prefer_related_applications, false)
assert.equal(manifest.lang, 'pt-BR')
assert.deepEqual(manifest.icons.map(icon => [icon.sizes, icon.purpose]), [
  ['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable'],
])
const files = [...manifest.icons.map(icon => [icon.src, Number(icon.sizes.split('x')[0])]),
  ['/apple-touch-icon.png', 180], ['/favicon-32.png', 32]]
for (const [file, size] of files) {
  const source = await readFile(resolve('public', '.' + file))
  const built = await readFile(resolve('dist', '.' + file))
  assert.deepEqual(source, built)
  assert.equal(built.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(built.readUInt32BE(16), size)
  assert.equal(built.readUInt32BE(20), size)
}
const html = await readFile('dist/index.html', 'utf8')
for (const href of ['/manifest.webmanifest', '/favicon.svg', '/favicon-32.png', '/apple-touch-icon.png']) {
  assert.ok(html.includes(`href="${href}"`))
  await readFile(resolve('dist', '.' + href))
}
assert.ok(html.includes('viewport-fit=cover'))
assert.ok(html.includes('interactive-widget=resizes-content'))
assert.ok(!/user-scalable=no|maximum-scale=1/.test(html))
const config = JSON.parse(await readFile('vercel.json', 'utf8'))
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
assert.deepEqual(pkg.dependencies, lock.packages[''].dependencies)
assert.deepEqual(pkg.devDependencies, lock.packages[''].devDependencies)
assert.deepEqual(pkg.engines, lock.packages[''].engines)
assert.equal(config.framework, 'vite')
assert.equal(config.outputDirectory, 'dist')
const rewrite = new RegExp('^' + config.rewrites[0].source + '$')
for (const path of ['/', '/login', '/recuperar-senha', '/redefinir-senha', '/extrato', '/contas', '/categorias']) {
  assert.ok(rewrite.test(path), path)
}
for (const path of ['/assets/app.js', '/icons/icon-192.png', '/manifest.webmanifest', '/favicon.svg', '/apple-touch-icon.png', '/icons/missing.png']) {
  assert.ok(!rewrite.test(path), path)
}
assert.ok(config.headers[0].headers.some(header => header.key === 'Cache-Control' && header.value === 'no-store'))
const assets = await readdir('dist/assets')
for (const asset of assets.filter(file => file.endsWith('.js'))) {
  const js = await readFile(resolve('dist/assets', asset), 'utf8')
  assert.ok(!/serviceWorker\.register|caches\.open|workbox/.test(js), asset)
}
console.log('Manifesto, 5 PNGs, metadados, regras de 7 rotas e exclusões estáticas: OK. Sem registro de service worker.')
