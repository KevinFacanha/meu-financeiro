import { afterEach, expect, it, vi } from 'vitest'
import { createAppClient } from './client'

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

it('envia consultas, pagamentos e Auth sem cache HTTP', async () => {
  const request = vi.fn().mockImplementation(async () => new Response('[]', {
    status: 200, headers: { 'Content-Type': 'application/json' },
  }))
  vi.stubGlobal('fetch', request)
  const client = createAppClient({ url: 'http://127.0.0.1:57321', publishableKey: 'sb_publishable_test_fixture' })
  await client.from('transactions').select('id')
  await client.rpc('pay_bill', {})
  await client.auth.resetPasswordForEmail('teste@example.invalid')
  expect(request).toHaveBeenCalledTimes(3)
  for (const [, init] of request.mock.calls) expect(init.cache).toBe('no-store')
  client.auth.stopAutoRefresh()
})
