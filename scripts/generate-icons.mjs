// Exportação determinística dos mesmos paths de src/components/brand.tsx.
// Requer Playwright Core disponível no ambiente, sem adicioná-lo ao app.
import { createRequire } from 'node:module'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { env } from 'node:process'

const require = createRequire(import.meta.url)
const { chromium } = require(env.PLAYWRIGHT_CORE_PATH || 'playwright-core')
const brand = await readFile('src/components/brand.tsx', 'utf8')
const paths = [...brand.split('export function Engraving')[0].matchAll(/<path d="([^"]+)"/g)].map(match => match[1])
if (paths.length !== 2) throw new Error('Revise a exportação: o símbolo da marca mudou.')
await mkdir('public/icons', { recursive: true })
const browser = await chromium.launch({ channel: env.BROWSER_CHANNEL || 'chrome', headless: true })
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 })
  for (const [file, size, maskable] of [
    ['icons/icon-192.png', 192, false], ['icons/icon-512.png', 512, false],
    ['icons/icon-maskable-512.png', 512, true], ['apple-touch-icon.png', 180, false], ['favicon-32.png', 32, false],
  ]) {
    const box = maskable ? 64 : 48
    const inset = (box - 36) / 2
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<style>html,body{margin:0;width:100%;height:100%;overflow:hidden}svg{display:block;width:100%;height:100%}</style>
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}">
      <path fill="#151516" d="M0 0h${box}v${box}H0z"/>
      <g fill="#ff783d" transform="translate(${inset} ${inset})">${paths.map(d => `<path d="${d}"/>`).join('')}</g></svg>`)
    await page.screenshot({ path: resolve('public', file), animations: 'disabled' })
  }
} finally { await browser.close() }
