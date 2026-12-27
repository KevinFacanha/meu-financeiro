# Publicação e instalação · Meu Financeiro

Preparação concluída em 27/12/2026. Este roteiro descreve ações futuras; não houve publicação, criação de usuários ou alteração do Supabase remoto nesta fase.

## Configuração da Vercel

Quando a publicação for autorizada, importe o repositório e use:

| Opção | Valor |
| --- | --- |
| Framework preset | Vite |
| Root Directory | Raiz deste projeto |
| Node.js | 24.x, declarado em `package.json` |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

O [vercel.json](../vercel.json) encaminha caminhos da SPA para `index.html`. Arquivos com extensão e os diretórios `/assets/` e `/icons/` ficam fora da reescrita: manifesto, scripts, CSS e ícones continuam sendo arquivos estáticos. Um ícone inexistente deve responder 404, sem receber HTML. A regra contempla `/`, `/extrato`, `/contas`, `/categorias`, `/login`, `/recuperar-senha` e `/redefinir-senha`.

Os recursos servidos pela aplicação recebem `Cache-Control: no-store`, `Referrer-Policy: no-referrer` e `X-Content-Type-Options: nosniff`. Nenhum proxy para Supabase ou Function é necessário. A [documentação da Vercel para Vite](https://vercel.com/docs/frameworks/frontend/vite#using-vite-to-make-spas) descreve o fallback de SPA; aqui ele exclui arquivos estáticos explicitamente.

## Variáveis de ambiente

Cadastre as variáveis no projeto da Vercel, no ambiente correto, antes de gerar o build:

| Nome | Conteúdo |
| --- | --- |
| `VITE_SUPABASE_URL` | URL HTTPS do projeto Supabase correspondente |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Somente a chave publicável `sb_publishable_…` desse projeto |

Não copie `.env.local` para o GitHub. O arquivo [.env.example](../.env.example) permanece vazio e é o único modelo versionável. Variáveis `VITE_*` são incorporadas ao JavaScript e ficam visíveis no navegador; não recebem senhas de banco, chaves `service_role`/`sb_secret_…`, access tokens ou refresh tokens. O cliente valida o formato publicável antes de iniciar. Mudar variáveis na Vercel exige novo build/deploy.

Use um Supabase isolado para Preview/Development. Evite que previews apontem para Production. A segurança dos dados continua dependendo de Auth e das políticas RLS existentes. Os builds locais desta fase não comprovam a configuração futura de Production.

## Autenticação no domínio definitivo

Antes da liberação, em uma etapa futura autorizada, o responsável pelo Supabase deve conferir Site URL e autorizar exatamente `https://seu-dominio/redefinir-senha` em Redirect URLs. Não aplique `supabase/config.toml` local ao projeto remoto. Consulte [Redirect URLs do Supabase](https://supabase.com/docs/guides/auth/redirect-urls) e o [guia de autenticação existente](autenticacao.md#configuração-futura-de-production).

O PKCE precisa retornar ao mesmo navegador/origem que iniciou a recuperação. Safari e o aplicativo instalado podem ter armazenamentos distintos: inicie e conclua o fluxo no mesmo contexto. Sem código válido, `/redefinir-senha` apresenta o estado de link inválido ou expirado. Nenhuma configuração remota foi alterada nesta fase.

## Verificações antes e depois da publicação

Localmente, com Node.js 24 e dependências instaladas:

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run validate:release
npm run audit:repository
```

Depois de uma publicação autorizada, confira no domínio HTTPS definitivo:

1. Abra e atualize cada uma das sete rotas acima. Sem sessão, as rotas privadas devem encaminhar a `/login`; com sessão, devem manter a tela correta.
2. Abra `/manifest.webmanifest`, `/icons/icon-192.png`, `/icons/icon-512.png`, `/icons/icon-maskable-512.png`, `/apple-touch-icon.png` e `/favicon.svg`. Confira status 200 e MIME correto; `/icons/inexistente.png` deve responder 404.
3. Em DevTools → Application, confira manifesto, ícones, `start_url: /`, `scope: /` e `display: standalone`. Não deve existir service worker deste aplicativo nem cache de dados em Cache Storage.
4. Em Network, confira `no-store` nos recursos hospedados e nas requisições do cliente ao Supabase. A configuração local da Vercel não altera headers das respostas do serviço remoto.
5. Com uma conta previamente autorizada, valide login, logout e recuperação. Não crie contas em Production como parte deste roteiro sem autorização específica.
6. Faça os testes físicos abaixo e registre aparelho, versão do sistema, navegador e resultado.

## Instalar no Android e iOS

Abra o domínio definitivo por HTTPS. No Chrome do Android, use o menu **Instalar app** ou **Adicionar à tela inicial**, conforme a versão. No Safari do iPhone/iPad, use **Compartilhar → Adicionar à Tela de Início**; se houver a opção **Abrir como App da Web**, mantenha-a ativada. Abra pelo novo ícone e confira que a navegação ocorre no modo standalone.

O nome completo é **Meu Financeiro** e o nome curto é **Financeiro**. O símbolo laranja é o mesmo do cabeçalho, sobre o fundo Dark Finance `#151516`. O sistema operacional aplica sua própria máscara ao ícone. O manifesto oferece PNGs de 192 e 512 px e uma versão maskable de 512 px; o Apple Touch Icon possui 180 px.

Não foi adicionado service worker. Os [critérios atuais de instalação do Chrome](https://web.dev/articles/install-criteria) incluem HTTPS e manifesto com ícones e modo de exibição apropriados; a promoção automática depende também do navegador e de interação. Não se promete banner automático. A configuração Apple segue a [documentação de web apps do Safari](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html).

Instalar não dá acesso offline. Sem internet, a inicialização pode mostrar o erro de rede do navegador e as operações financeiras não podem ser confirmadas. Não há fila de movimentações nem sincronização ao reconectar. A sessão persistida pelo SDK de Auth continua existindo para manter o login; ela não é Cache Storage nem cache de respostas.

## Testes que exigem aparelhos físicos

- Android Chrome e iOS Safari: instalação real, nome/ícone, abertura standalone e retorno após fechar o aplicativo.
- Aparelhos com recortes/home indicator: status bar, margens superior/laterais, dock inferior e diálogos, em retrato e paisagem.
- Teclado virtual: foco, teclado decimal/e-mail, botão Salvar alcançável com rolagem, ausência de zoom involuntário e retorno ao fechar o teclado.
- Toque: feedback de pressionamento, ausência de hover preso, rolagem interna e gestos do sistema.
- Zoom/texto ampliado e dispositivo mais antigo: conteúdo legível e ausência de rolagem horizontal.
- Recuperação de senha por e-mail: abrir o link no contexto correto e verificar os fluxos entre navegador e aplicativo instalado.
- Sem rede: ausência de envio/reenvio automático ao reconectar; reconciliação da lista no servidor antes de repetir uma operação sem confirmação.

A emulação desktop não substitui essas verificações. O primeiro deploy também precisa validar o comportamento real do roteamento e dos headers na Vercel.
