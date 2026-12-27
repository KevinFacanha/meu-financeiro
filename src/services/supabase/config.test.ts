import { afterEach, expect, it, vi } from 'vitest'
import { ZodError } from 'zod'
import { readSupabaseConfig } from './config'

afterEach(() => vi.unstubAllEnvs())

it.each(['http://example.invalid', 'https://usuario@example.invalid', 'https://example.invalid/api'])(
  'rejeita origem insegura ou com caminho em %s', url => {
    vi.stubEnv('VITE_SUPABASE_URL', url)
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_exemplo')
    expect(readSupabaseConfig).toThrow(ZodError)
  },
)

it('aceita o gateway HTTP somente local e rejeita chave privilegiada', () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:57321')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_secret_invalida')
  expect(readSupabaseConfig).toThrow(ZodError)
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_exemplo')
  expect(readSupabaseConfig().url).toBe('http://127.0.0.1:57321')
})

it('detecta configuração ausente quando solicitada', () => {
  vi.stubEnv('VITE_SUPABASE_URL', undefined)
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', undefined)
  expect(readSupabaseConfig).toThrow(ZodError)
})

it('rejeita uma chave fora do formato público previsto', () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.invalid')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'formato-invalido')
  expect(readSupabaseConfig).toThrow(ZodError)
})

it('lê as variáveis públicas sem iniciar uma conexão', () => {
  const url = 'https://example.invalid'
  const publishableKey = 'sb_publishable_exemplo'
  vi.stubEnv('VITE_SUPABASE_URL', url)
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', publishableKey)
  expect(readSupabaseConfig()).toEqual({ url, publishableKey })
})
