import { act, fireEvent, render, screen } from '@testing-library/react'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { createAuthStore } from '@/features/auth/session'
import { AppRoutes } from './routes'

const first = 'ana@example.invalid'
const second = 'bia@example.invalid'
function session(email = first, seconds = 3600) {
  return { user: { id: email, email }, expires_at: Math.floor(Date.now() / 1000) + seconds } as Session
}

const stores: ReturnType<typeof createAuthStore>[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.dispose()
  vi.useRealTimers()
})

function page(path = '/', initial: Session | null | 'pending' = null) {
  let notify: (event: AuthChangeEvent, session: Session | null) => void
  const sdk = {
    onAuthStateChange(callback: typeof notify) {
      notify = callback
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    },
    signInWithPassword: vi.fn().mockImplementation(async () => {
      notify('SIGNED_IN', session())
      return { error: null }
    }),
    resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
    updateUser: vi.fn().mockResolvedValue({ error: null }),
    exchangeCodeForSession: vi.fn().mockImplementation(async (code: string) => {
      if (code !== 'ok') return { error: {} }
      notify('PASSWORD_RECOVERY', session())
      return { error: null }
    }),
    signOut: vi.fn().mockImplementation(async () => {
      notify('SIGNED_OUT', null)
      return { error: null }
    }),
    getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
  }
  const auth = createAuthStore(sdk as unknown as Parameters<typeof createAuthStore>[0],
    new URL(path, 'http://localhost:5173'))
  stores.push(auth)
  if (initial !== 'pending') notify!('INITIAL_SESSION', initial)
  render(<MemoryRouter initialEntries={[path]}><AppRoutes auth={auth} /></MemoryRouter>)
  const emit = (event: AuthChangeEvent, next: Session | null) => act(() => notify(event, next))
  return { sdk, auth, emit }
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}
function login() {
  fill('E-mail', first)
  fill('Senha', 'teste com espaços ')
  click('Entrar')
}

it.each(['/contas', '/extrato'])('protege a rota %s durante restauração e após logout', async path => {
  const { emit } = page(path, 'pending')
  expect(screen.queryByRole('navigation')).toBeNull()
  emit('INITIAL_SESSION', session())
  expect(await screen.findByRole('navigation')).toBeVisible()
  click('Sair')
  expect(await screen.findByLabelText('E-mail')).toBeVisible()
  expect(screen.queryByRole('navigation')).toBeNull()
})

it('não pressupõe saldo, lista vazia ou escrita antes da integração', () => {
  page('/', session())
  expect(screen.getByRole('heading', { name: 'Resultado da semana' })).toBeVisible()
  expect(screen.getAllByText('Valor indisponível')).toHaveLength(3)
  expect(screen.queryByText(/R\$|Nenhuma movimentação/)).toBeNull()
  expect(screen.getByRole('button', { name: 'Nova entrada' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Nova saída' })).toBeDisabled()
})

it('mantém semana e privacidade entre rotas e descarta ambas na troca de usuário', async () => {
  const { emit } = page('/', session())
  const range = () => screen.getByRole('button', { name: /Escolher semana/ }).textContent
  const current = range()
  click('Próxima semana')
  const next = range()
  expect(next).not.toBe(current)
  click('Ocultar valores')
  expect(screen.getAllByText('Valor oculto')).toHaveLength(3)
  fireEvent.click(screen.getByRole('link', { name: 'Ver todas' }))
  expect(await screen.findByRole('heading', { name: 'Extrato' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'Extrato' })).toHaveAttribute('aria-current', 'page')
  expect(range()).toBe(next)
  expect(screen.getByRole('button', { name: 'Mostrar valores' })).toBeVisible()
  emit('SIGNED_IN', session(second))
  expect(range()).toBe(current)
  expect(screen.getByRole('button', { name: 'Ocultar valores' })).toBeVisible()
})

it('não mostra conteúdo privado nem login durante a restauração', async () => {
  const { emit } = page('/', 'pending')
  expect(screen.getByRole('status')).toHaveTextContent('Verificando')
  expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  emit('INITIAL_SESSION', session())
  expect(await screen.findByText(first)).toBeVisible()
})

it('protege a raiz e permite login, sem opção de cadastro', async () => {
  const { sdk } = page()
  await screen.findByRole('heading', { name: 'Entrar' })
  expect(screen.queryByText(/cadastro/i)).not.toBeInTheDocument()
  login()
  expect(await screen.findByText(first)).toBeVisible()
  expect(sdk.signInWithPassword).toHaveBeenCalledWith({ email: first, password: 'teste com espaços ' })
})

it.each(['/login', '/recuperar-senha', '/redefinir-senha'])(
  'redireciona a sessão normal de %s para a conta', async path => {
    page(path, session())
    expect(await screen.findByText(first)).toBeVisible()
    expect(screen.queryByLabelText('Nova senha')).toBeNull()
  },
)

it('mantém a página 404 e o retorno seguro', async () => {
  page('/inexistente')
  expect(screen.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible()
  fireEvent.click(screen.getByRole('link', { name: 'Voltar ao início' }))
  expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeVisible()
})

it('valida com Zod, indica o campo, move o foco e não chama o SDK', () => {
  const { sdk } = page('/login')
  fill('E-mail', 'inválido')
  click('Entrar')
  expect(screen.getByLabelText('E-mail')).toHaveFocus()
  expect(screen.getByRole('alert')).toHaveTextContent('Informe um e-mail válido')
  fill('E-mail', first)
  click('Entrar')
  expect(screen.getByLabelText('Senha')).toHaveFocus()
  expect(sdk.signInWithPassword).not.toHaveBeenCalled()
})

it.each(['Invalid login credentials', 'Email not confirmed'])('oculta erros de conta (%s)', async message => {
  const { sdk } = page('/login')
  sdk.signInWithPassword.mockResolvedValue({ error: { status: 400, message } })
  login()
  expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha inválidos.')
  expect(screen.queryByText(message)).toBeNull()
})

it('trata falha de conexão sem exibir detalhes internos', async () => {
  const { sdk } = page('/login')
  sdk.signInWithPassword.mockRejectedValue(new Error('interno'))
  login()
  expect(await screen.findByRole('alert')).toHaveTextContent('conexão')
  expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled()
})

it('bloqueia envio duplicado e não reutiliza a senha ao trocar de formulário', async () => {
  const { sdk } = page('/login')
  sdk.signInWithPassword.mockReturnValue(new Promise(() => {}))
  login()
  expect(screen.getByRole('button', { name: 'Entrando…' })).toBeDisabled()
  fireEvent.click(screen.getByRole('link', { name: 'Esqueci minha senha' }))
  fireEvent.click(await screen.findByRole('link', { name: 'Voltar ao login' }))
  expect(await screen.findByLabelText('Senha')).toHaveValue('')
})

it.each([null, { status: 400, message: 'User not found' }, { status: 500, message: 'Email not authorized' }])(
  'recuperação com mensagem neutra e retorno na origem da aplicação (%j)', async error => {
    const { sdk } = page('/recuperar-senha')
    sdk.resetPasswordForEmail.mockResolvedValue({ error })
    fill('E-mail', ' ' + first + ' ')
    click('Enviar link')
    expect(await screen.findByRole('status')).toHaveTextContent('Se houver uma conta')
    expect(sdk.resetPasswordForEmail).toHaveBeenCalledWith(first, {
      redirectTo: 'http://localhost:5173/redefinir-senha',
    })
  },
)

it.each(['', '?code=expirado', '#error=access_denied'])('nega redefinição sem recuperação válida (%s)', async suffix => {
  const { sdk } = page('/redefinir-senha' + suffix)
  expect(await screen.findByRole('heading', { name: /Link inválido/ })).toBeVisible()
  expect(sdk.updateUser).not.toHaveBeenCalled()
})

it('valida a confirmação e conclui a redefinição somente após PASSWORD_RECOVERY', async () => {
  const { sdk, auth } = page('/redefinir-senha?code=ok')
  await auth.ready
  fill('Nova senha', 'exemplo novo')
  fill('Confirme a nova senha', 'diferente')
  click('Salvar nova senha')
  expect(screen.getByRole('alert')).toHaveTextContent('não coincidem')
  expect(sdk.updateUser).not.toHaveBeenCalled()
  fill('Confirme a nova senha', 'exemplo novo')
  click('Salvar nova senha')
  expect(await screen.findByText('Senha atualizada com sucesso.')).toBeVisible()
  expect(sdk.updateUser).toHaveBeenCalledWith({ password: 'exemplo novo' })
})

it('mantém o formulário e permite cancelar após erro de redefinição', async () => {
  const { sdk, auth } = page('/redefinir-senha?code=ok')
  await auth.ready
  sdk.updateUser.mockResolvedValue({ error: {} })
  fill('Nova senha', 'exemplo novo')
  fill('Confirme a nova senha', 'exemplo novo')
  click('Salvar nova senha')
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível alterar')
  click('Cancelar e sair')
  expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeVisible()
})

it('logout remove a identidade sem indicar expiração', async () => {
  const { sdk } = page('/', session())
  click('Sair')
  expect(await screen.findByLabelText('E-mail')).toHaveValue('')
  expect(sdk.signOut).toHaveBeenCalledWith({ scope: 'local' })
  expect(screen.queryByText(first)).toBeNull()
  expect(screen.queryByRole('status')).toBeNull()
})

it('descarta identidade e estado privado ao trocar de usuário', async () => {
  const { sdk, emit } = page('/', session())
  sdk.signOut.mockResolvedValue({ error: {} })
  click('Sair')
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível sair')
  emit('SIGNED_IN', session(second))
  expect(screen.getByText(second)).toBeVisible()
  expect(screen.queryByText(first)).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('mostra a expiração assíncrona e descarta uma restauração atrasada', async () => {
  const { emit } = page('/', session())
  emit('SIGNED_OUT', null)
  emit('INITIAL_SESSION', session())
  expect(await screen.findByText(/Sua sessão terminou/)).toBeVisible()
  expect(screen.queryByText(first)).toBeNull()
})

it('não abre a área privada com sessão já expirada', async () => {
  page('/', session(first, -5))
  expect(await screen.findByText(/Sua sessão terminou/)).toBeVisible()
  expect(screen.queryByText(first)).toBeNull()
})

it('renovação adia a expiração e sessão não renovada sai da tela', async () => {
  vi.useFakeTimers()
  const { sdk, emit, auth } = page('/', session(first, 5))
  emit('TOKEN_REFRESHED', session(first, 30))
  await act(() => vi.advanceTimersByTimeAsync(6000))
  expect(sdk.getSession).not.toHaveBeenCalled()
  await act(() => vi.advanceTimersByTimeAsync(30000))
  expect(auth.snapshot()).toEqual({ status: 'guest', expired: true })
  expect(screen.queryByText(first)).toBeNull()
})

it('renovação durante a recuperação mantém a redefinição para o mesmo usuário', async () => {
  vi.useFakeTimers()
  const { sdk, emit, auth } = page('/redefinir-senha?code=ok')
  await auth.ready
  emit('TOKEN_REFRESHED', session(first, 5))
  sdk.getSession.mockImplementation(async () => {
    emit('TOKEN_REFRESHED', session())
    return { data: { session: session() }, error: null }
  })
  await act(() => vi.advanceTimersByTimeAsync(6000))
  expect(auth.snapshot().status).toBe('recovery')
  expect(screen.getByLabelText('Nova senha')).toBeVisible()
})
