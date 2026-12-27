import { createClient } from '@supabase/supabase-js'
import { readSupabaseConfig } from './config.ts'

export function createAppClient({ url, publishableKey } = readSupabaseConfig()) {
  return createClient(url, publishableKey, {
    // Inclui Auth, consultas e RPCs: nenhuma resposta privada entra no cache HTTP.
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
    auth: {
      storageKey: 'meu-financeiro:' + new URL(url).host,
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      // Só o fluxo de recuperação pode consumir códigos de retorno.
      detectSessionInUrl: false,
    },
  })
}

let client: ReturnType<typeof createAppClient> | undefined

export function getSupabase() {
  return client ??= createAppClient()
}
