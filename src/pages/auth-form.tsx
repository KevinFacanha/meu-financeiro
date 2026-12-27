import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { z } from 'zod'
import type { AuthStore } from '@/features/auth/session'

const email = z.string().trim().pipe(z.email('Informe um e-mail válido.'))
const schema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('login'), email, password: z.string().min(1, 'Informe sua senha.') }),
  z.object({ mode: z.literal('recover'), email }),
  z.object({
    mode: z.literal('reset'),
    password: z.string().min(8, 'Use pelo menos 8 caracteres.'),
    confirmation: z.string(),
  }),
]).refine(data => data.mode !== 'reset' || data.password === data.confirmation, {
  path: ['confirmation'], message: 'As senhas não coincidem.',
})

const copy = {
  login: ['Entrar', 'Entrar', 'Entrando…'],
  recover: ['Recuperar senha', 'Enviar link', 'Enviando…'],
  reset: ['Redefinir senha', 'Salvar nova senha', 'Salvando…'],
} as const

type Props = { mode: keyof typeof copy; auth: AuthStore; expired?: boolean }
type Feedback = { field?: string; message: string }
const connection = 'Não foi possível concluir. Verifique sua conexão e tente novamente.'
const invalid = 'E-mail ou senha inválidos.'
const resetFailure = 'Não foi possível alterar a senha. Tente outra senha ou solicite um novo link.'

export function InvalidLink() {
  return (
    <section className="grid gap-4">
      <h1 className="text-2xl font-semibold">Link inválido ou expirado</h1>
      <p>Solicite outro link e abra-o no mesmo navegador em que fez o pedido.</p>
      <Link className="auth-link" to="/recuperar-senha">Solicitar novo link</Link>
    </section>
  )
}

export function AuthForm({ auth, mode, expired }: Props) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<Feedback>()
  const [title, action, progress] = copy[mode]

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const result = schema.safeParse({ ...Object.fromEntries(new FormData(form)), mode })
    if (!result.success) {
      const issue = result.error.issues[0]!
      const field = String(issue.path[0])
      setError({ field, message: issue.message })
      const input = form.elements.namedItem(field)
      if (input instanceof HTMLInputElement) input.focus()
      return
    }

    setError(undefined)
    setBusy(true)
    const data = result.data
    try {
      if (data.mode === 'login') {
        const { error } = await auth.login(data.email, data.password)
        if (error) setError({ message: !error.status || error.status >= 500 ? connection : invalid })
      } else if (data.mode === 'recover') {
        const { error } = await auth.recover(data.email)
        // Uma resposta específica da conta não deve revelar se o e-mail existe.
        if (error && !error.status) setError({ message: connection })
        else setSent(true)
      } else if (!await auth.reset(data.password)) {
        setError({ message: resetFailure })
      }
    } catch {
      setError({ message: connection })
    } finally {
      setBusy(false)
    }
  }

  function field(name: string, label: string, autoComplete: string) {
    const invalidField = error?.field === name
    return (
      <div>
        <label className="text-sm font-medium" htmlFor={name}>{label}</label>
        <input id={name} name={name} type={name === 'email' ? 'email' : 'password'}
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          enterKeyHint={mode === 'recover' || name === 'confirmation' || (mode === 'login' && name === 'password') ? 'done' : 'next'}
          autoComplete={autoComplete} required className="field" readOnly={busy}
          aria-invalid={invalidField} aria-describedby={invalidField ? 'form-error' : undefined} />
      </div>
    )
  }

  return (
    <section className="grid min-w-0 gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {expired && <p role="status">Sua sessão terminou. Entre novamente.</p>}
      {sent ? (
        <p role="status">Se houver uma conta para esse e-mail, você receberá um link. Abra-o neste mesmo navegador.</p>
      ) : (
        <form noValidate onSubmit={submit} className="grid min-w-0 gap-4" aria-busy={busy}>
          {mode === 'recover' && <p className="text-muted-foreground">Informe o e-mail da sua conta para receber um link de recuperação.</p>}
          {mode !== 'reset' && field('email', 'E-mail', mode === 'login' ? 'username' : 'email')}
          {mode === 'login' && field('password', 'Senha', 'current-password')}
          {mode === 'reset' && (
            <>
              <p className="text-sm text-muted-foreground">Use pelo menos 8 caracteres.</p>
              {field('password', 'Nova senha', 'new-password')}
              {field('confirmation', 'Confirme a nova senha', 'new-password')}
            </>
          )}
          {error && <p id="form-error" role="alert" className="text-sm text-destructive">{error.message}</p>}
          <button className="primary-action" disabled={busy} type="submit">{busy ? progress : action}</button>
        </form>
      )}
      {mode === 'login' && <Link className="auth-link" to="/recuperar-senha">Esqueci minha senha</Link>}
      {mode === 'recover' && <Link className="auth-link" to="/login">Voltar ao login</Link>}
      {mode === 'reset' && (
        <button className="auth-link cursor-pointer" disabled={busy} onClick={async () => {
          setBusy(true)
          if (await auth.logout().catch(() => false)) void navigate('/login', { replace: true })
          else {
            setError({ message: connection })
            setBusy(false)
          }
        }}>Cancelar e sair</button>
      )}
    </section>
  )
}
