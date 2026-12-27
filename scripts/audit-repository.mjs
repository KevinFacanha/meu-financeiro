import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
const files = [...new Set((git('ls-files', '-z') + git('ls-files', '--others', '--exclude-standard', '-z')).split('\0').filter(Boolean))]
const forbidden = /(^|\/)(node_modules|dist|coverage|\.aws|\.codex|\.agents|\.temp|\.branches|\.vercel|test-results|playwright-report)(\/|$)|(^|\/)\.env(?!\.example$)|\.(log|har|trace|tsbuildinfo)$/
const findings = []
for (const file of files) {
  if (forbidden.test(file)) findings.push({ file, reason: 'arquivo local/gerado' })
  if (!/\.(tsx?|m?js|json|md|toml|sql|html|css|webmanifest)$|(^|\/)\.env\.example$/.test(file)) continue
  let text = await readFile(file, 'utf8')
  // Fixture pública existente: testa preservação de espaços na senha, sem conta real.
  if (file === 'src/app/routes.test.tsx' || file === 'scripts/audit-repository.mjs') {
    text = text.replaceAll('teste com espaços ', 'fixture')
  }
  const patterns = [
    /sb_secret_[A-Za-z0-9_-]{10,}/, /sbp_[A-Za-z0-9]{20,}/,
    /sb_publishable_[A-Za-z0-9_-]{30,}/,
    /(?:ghp_|github_pat_)[A-Za-z0-9_]{20,}/, /AKIA[A-Z0-9]{16}/,
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
    /(?:postgres(?:ql)?:\/\/)[^\s:@/]+:[^\s@]+@/,
    /(?:password|senha|service_role_key|access_token|refresh_token)\s*[:=]\s*['"][^'"\r\n]{16,}['"]/i,
    /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  ]
  if (patterns.some(pattern => pattern.test(text))) findings.push({ file, reason: 'possível segredo; revisar sem imprimir valor' })
}
for (const file of ['.env.local', 'node_modules/', 'dist/', 'supabase/.temp/project-ref', 'supabase/.branches/', '.agents/', 'skills-lock.json']) {
  assert.ok(git('check-ignore', file).trim(), file)
}
const model = await readFile('.env.example', 'utf8')
assert.equal(model.replaceAll('\r\n', '\n').trim(), 'VITE_SUPABASE_URL=\nVITE_SUPABASE_PUBLISHABLE_KEY=')
// O conteúdo local nunca é impresso nem incluído no relatório.
const local = await readFile('.env.local', 'utf8').catch(error => {
  if (error.code === 'ENOENT') return ''
  throw error
})
const keys = local.split(/\r?\n/).filter(line => line.trim() && !line.startsWith('#')).map(line => line.split('=')[0].trim())
const unexpected = keys.filter(key => !['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY'].includes(key))
if (unexpected.length) findings.push({ file: '.env.local (ignorado)', reason: 'variáveis extras precisam de revisão' })
const values = Object.fromEntries(local.split(/\r?\n/).filter(line => line.includes('=') && !line.startsWith('#')).map(line => {
  const separator = line.indexOf('=')
  return [line.slice(0, separator).trim(), line.slice(separator + 1).trim().replace(/^['"]|['"]$/g, '')]
}))
if (local && !/^sb_publishable_[A-Za-z0-9_-]+$/.test(values.VITE_SUPABASE_PUBLISHABLE_KEY ?? '')) {
  findings.push({ file: '.env.local (ignorado)', reason: 'chave não está no formato publicável esperado' })
}
if (local) {
  const localUrl = new URL(values.VITE_SUPABASE_URL)
  assert.ok(!localUrl.username && !localUrl.password, 'A URL local não deve conter credenciais.')
}
console.log(JSON.stringify({ candidateFiles: files.length, ignoredLocalEnvironment: true, findings }, null, 2))
assert.equal(findings.length, 0, 'Revisar os arquivos indicados. Nenhum valor secreto foi impresso.')
