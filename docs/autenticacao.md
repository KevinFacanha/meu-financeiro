# Autenticação · Fase 02

## Desenvolvimento local

Use Node.js 24, Docker local em modo Linux e Supabase CLI 3.8.0. O projeto Docker chama-se `meu_financeiro_01a`. Confira o contexto, a propriedade do volume, as portas 57320–57324 e o firewall. O Docker pode publicar essas portas em todas as interfaces do computador. Proteja-as contra acesso externo, inclusive a caixa de e-mail de teste.

Com as dependências instaladas, execute na raiz em PowerShell. O primeiro comando de inicialização pode baixar imagens. O redirecionamento evita imprimir credenciais do CLI.

```powershell
docker context show
npx.cmd --yes supabase@3.8.0 start -x realtime,storage-api,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor *> $null
if ($LASTEXITCODE) { throw 'Falha ao iniciar o Supabase local.' }
```

O `.env.local` desta máquina foi configurado com os dados públicos do Docker local. Para uma instalação nova, crie esse arquivo ao lado de `package.json` usando `.env.example` como modelo. O arquivo contém apenas duas linhas. O valor da segunda abaixo é ilustrativo.

```dotenv
VITE_SUPABASE_URL=http://127.0.0.1:57321
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_substituir_pela_chave_local
```

É possível criar o arquivo sem imprimir o status completo, que contém segredos. Este exemplo recusa sobrescrita.

```powershell
if (Test-Path .env.local) { throw 'Já existe .env.local.' }
$localApi = npx.cmd --offline --yes supabase@3.8.0 status -o json 2>$null |
  ConvertFrom-Json | Select-Object API_URL,PUBLISHABLE_KEY
if ($localApi.API_URL -cne 'http://127.0.0.1:57321' -or $localApi.PUBLISHABLE_KEY -cnotmatch '^sb_publishable_[A-Za-z0-9_-]+$') {
  throw 'Confira a instância e a chave publicável locais.'
}
@("VITE_SUPABASE_URL=$($localApi.API_URL)", "VITE_SUPABASE_PUBLISHABLE_KEY=$($localApi.PUBLISHABLE_KEY)") |
  Set-Content -Encoding ascii -Path .env.local
git check-ignore .env.local
```

Inicie com `npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort`. Abra [o login local](http://127.0.0.1:5173/login). Reinicie o Vite após alterar as variáveis. A conta precisa existir no Auth da instância configurada. O teste automático cria e remove as próprias contas.

O navegador recebe os valores `VITE_*` no build. Use apenas a chave publicável correspondente à URL. Nunca inclua chaves secretas, de administração, JWTs, senhas do banco ou credenciais SMTP. O Git ignora `.env.local`. O build produzido com as variáveis locais aponta para o Docker. Para produção, gere outro build com as variáveis do ambiente correto.

## Fluxo da aplicação

| Rota | Comportamento |
| --- | --- |
| `/login` | E-mail e senha. Sessões ativas vão para `/`. |
| `/recuperar-senha` | Solicitação com resposta neutra sobre a existência da conta. |
| `/redefinir-senha` | Troca do código PKCE por sessão de recuperação, nova senha e confirmação. |
| `/`, `/extrato`, `/contas` | Painel semanal, extrato e contas com identidade e saída da sessão atual. Visitantes vão para `/login`. |

O cliente único usa persistência e renovação do SDK. A assinatura de [eventos de Auth](https://supabase.com/docs/reference/javascript/auth-onauthstatechange) começa antes da renderização. O estado da interface guarda somente identificador, e-mail e estado de apresentação. A troca de identidade desmonta as rotas anteriores. A tela de espera bloqueia o conteúdo privado durante a restauração e a revalidação no vencimento. Revogar a renovação no servidor pode manter o acesso existente até expirar. O controle de acesso aos dados continua a cargo da RLS.

O fluxo de [recuperação de senha](https://supabase.com/docs/guides/auth/passwords) usa `resetPasswordForEmail`, `exchangeCodeForSession`, o evento `PASSWORD_RECOVERY` e `updateUser`. Abra o link no **mesmo navegador, perfil e dispositivo** que iniciou a solicitação, usando a mesma origem. O [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) depende do verificador gerenciado pelo SDK. O código é removido da URL após o processamento. Um link expirado, já usado ou aberto sem o verificador exige um novo pedido. Conclua a troca sem recarregar o formulário de redefinição. O modo de recuperação fica apenas em memória. Se a sessão já tiver sido restaurada como sessão comum, saia e solicite outro link.

A nova senha deve ter pelo menos oito caracteres e cumprir a política do servidor. Depois da alteração, a sessão permanece autenticada. O botão Sair usa o escopo local do SDK, sem encerrar as sessões de outros dispositivos.

## Integração local

Com o projeto local iniciado, execute as verificações na raiz.

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npx.cmd --offline --yes supabase@3.8.0 status -o json 2>$null | node supabase/tests/auth-local.mjs
npm.cmd run build
```

O teste de integração é separado do Vitest. O status vai diretamente para a entrada padrão do Node. O script verifica contexto, labels e portas do Docker, aceita apenas o gateway local e o [Mailpit local](http://127.0.0.1:57324) e impede redirecionamentos de rede automáticos. O cliente administrativo existe apenas no processo de teste para provisionar e remover duas contas aleatórias. O cliente da aplicação usa a chave publicável. A limpeza remove a mensagem criada e verifica a ausência dos usuários temporários. Logs operacionais do Docker e do Auth podem permanecer.

A suíte cobre credenciais inválidas, login, restauração e renovação, logout e troca de conta, recuperação real via Mailpit, redefinição, link inválido e revogação no servidor. Para o vencimento, somente o relógio do processo de teste é adiantado. O SDK pode avisar sobre múltiplas instâncias no mesmo navegador simulado ao recriar o cliente. Cada instância anterior é descartada antes da próxima.

Se iniciou a instância exclusivamente para testar, pare preservando o volume.

```powershell
npx.cmd --offline --yes supabase@3.8.0 stop --project-id meu_financeiro_01a
```

## Configuração futura de Production

Nenhuma destas operações foi aplicada na Fase 02. Antes de liberar o acesso, confirme a organização Dazh e o projeto [financas-pessoal](https://supabase.com/dashboard/project/axvuhseelmxombonwlwg), ref `axvuhseelmxombonwlwg`. Não envie o `config.toml` local para o projeto hospedado.

1. Em Authentication, nas [configurações de cadastro](https://supabase.com/docs/guides/auth/general-configuration), desative **Allow new users to sign up** e mantenha desativadas as entradas anônimas. Mantenha o provedor de e-mail e senha ativo. A ausência de cadastro na tela, sozinha, não bloqueia chamadas à API de cadastro.
2. Configure [SMTP próprio](https://supabase.com/docs/guides/auth/auth-smtp) para entrega às duas pessoas. O serviço padrão restringe destinatários à equipe do projeto. Não conceda acesso administrativo à organização para resolver essa restrição. Preserve o link de confirmação do Supabase no modelo de recuperação.
3. Em Authentication → URL Configuration, defina **Site URL** com a origem HTTPS definitiva da aplicação. Em **Redirect URLs**, autorize o caminho exato de retorno da tabela abaixo. Substitua o domínio de exemplo pelo domínio efetivo. Evite curingas amplos e não autorize domínios de terceiros. Veja [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).
4. Na Vercel, quando a publicação for autorizada, defina as duas variáveis públicas do projeto correspondente no ambiente Production. Configure a [reescrita de SPA do Vite](https://vercel.com/docs/frameworks/frontend/vite) de `/(.*)` para `/index.html` e valide a abertura direta das três rotas de autenticação. Use credenciais de ambiente isolado em previews.
5. Em Authentication → Users → Add user → Create new user, crie individualmente as duas contas com e-mails distintos e previamente verificados pelos responsáveis. Use uma senha aleatória forte e diferente por conta. Só use a opção de confirmação administrativa para endereços já validados. Não compartilhe senhas nem credenciais administrativas. Cada pessoa deve iniciar **Esqueci minha senha** no próprio navegador para definir a senha pessoal. O fluxo implementado é de recuperação, não de convite.
6. Em uma validação futura autorizada, confirme dois identificadores distintos no Auth, login individual, logout, recuperação e recusa de cadastro externo. Preserve as políticas RLS. As contas são usuários da aplicação, sem necessidade de acesso ao Dashboard.

| Ambiente | URL de retorno |
| --- | --- |
| Supabase local | `http://127.0.0.1:5173/redefinir-senha` |
| Supabase local, origem alternativa | `http://localhost:5173/redefinir-senha` |
| Vercel Production, exemplo | `https://seu-projeto.vercel.app/redefinir-senha` |

O desenvolvimento local já usa as duas URLs do `config.toml`. Para um futuro projeto hospedado de desenvolvimento, cadastre a origem de desenvolvimento utilizada na respectiva lista de URLs. Não é preciso liberar localhost em Production para executar a suíte local.
