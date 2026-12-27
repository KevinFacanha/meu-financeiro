import { z } from 'zod'

const publicConfig = z.object({
  url: z.url({ protocol: /^https?$/ }).pipe(z.string().refine(value => {
    const url = new URL(value)
    return !url.username && !url.password && !url.search && !url.hash &&
      url.pathname === '/' && (url.protocol === 'https:' ||
        ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  })),
  publishableKey: z.string().trim().regex(/^sb_publishable_[A-Za-z0-9_-]+$/),
})

export function readSupabaseConfig() {
  return publicConfig.parse({
    url: import.meta.env.VITE_SUPABASE_URL,
    publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  })
}
