# Fase 06 · PWA e preparação para publicação

Preparação concluída localmente em 27/12/2026. Não foram executados `git add`, commit, push ou deploy. O Supabase remoto e as migrations foram preservados; não foram criados usuários.

## Entrega

O [manifesto](../public/manifest.webmanifest) define **Meu Financeiro**, nome curto **Financeiro**, identidade estável `/`, início e escopo `/`, idioma pt-BR, modo standalone e cores Dark Finance `#151516`. A orientação continua livre para permitir paisagem. O HTML contém descrição, nomes da aplicação, configuração Apple, favicon SVG/PNG e Apple Touch Icon.

Os cinco PNGs usam exatamente os paths do [símbolo existente](../src/components/brand.tsx) e a cor `#ff783d`, sem texto novo, transparência ou cantos pré-recortados. São 192×192, 512×512, maskable 512×512, Apple 180×180 e favicon 32×32. A marca maskable fica integralmente dentro do círculo seguro de raio 40% da largura. [Gerador determinístico](../scripts/generate-icons.mjs) lê os paths diretamente do componente.

[vercel.json](../vercel.json) declara Vite, build de produção e pasta `dist`, reescrita das rotas sem interceptar arquivos estáticos e headers `no-store`, `no-referrer` e `nosniff`. Node 24.x está fixado como versão principal em `package.json` e no lockfile; a [Vercel suporta essa versão](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

## Rede, cache e pagamentos

Não há service worker, Workbox, plugin PWA, Background Sync, IndexedDB financeiro ou cache de respostas. Os critérios de instalação consultados não exigem introduzir service worker para a instalação pretendida; veja [Chrome](https://web.dev/articles/install-criteria) e [Safari](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html).

O fetch do cliente Supabase força `cache: 'no-store'` para consultas, Auth e RPCs, inclusive pagamentos. O SDK mantém sua persistência de sessão original, necessária à experiência de login existente; tokens de sessão continuam no armazenamento gerenciado por Auth e não são colocados em cache HTTP, Cache Storage ou arquivos publicados. Dados de tela e rascunhos existem apenas na memória normal da página enquanto usados.

A auditoria encontrou intenções de pagamento da Fase 05 em `localStorage`. O código atual remove apenas as chaves legadas com prefixo `meu-financeiro:pagamento:` e mantém o reenvio em memória, isolado por usuário/conta, sem envio automático. A chave de idempotência e a revisão permanecem iguais nos reenvios enquanto a página estiver aberta. Logout/troca de identidade limpa as intenções. Recarregar ou fechar a página encerra essa possibilidade de retomada: consulte a lista atualizada no servidor antes de repetir. As verificações de revisão e de conta já paga no banco continuam válidas e não foram alteradas.

O roteiro local de navegador da Fase 05 foi ajustado para reabrir o diálogo na mesma página, confirmar o reenvio e só então recarregar. A suíte de integração com banco não foi reexecutada nesta fase; os testes novos usam Vitest e uma API simulada com rede externa bloqueada.

## Mobile

Aplicada a skill `mobile-native`. O projeto já possuía `viewport-fit=cover`, `interactive-widget=resizes-content`, `100dvh`, recuos `env(safe-area-inset-*)`, hover limitado a ponteiro preciso, alvos de toque de 44 px, teclado decimal/e-mail e campos com pelo menos 16 px. O tema é exclusivamente escuro, por isso a mesma theme color é adequada em ambas as preferências do sistema.

A única mudança de layout foi `min-h-0` no contêiner rolável do shell, permitindo que ele encolha dentro do viewport flexível sem empurrar o dock para fora. A UI aprovada, a marca, os componentes e a navegação foram preservados. Diálogos mantêm rolagem própria; em 320 px, os controles inferiores ficam acessíveis rolando o diálogo.

## Validações executadas

| Verificação | Resultado |
| --- | --- |
| TypeScript | Aprovado: `npm run typecheck` |
| ESLint | Aprovado sem avisos: `npm run lint` |
| Vitest | 72 testes aprovados em 8 arquivos |
| Produção | `npm run build` aprovado |
| Manifesto/ícones/regras | `npm run validate:release` aprovado; 5 PNGs com dimensões corretas, cópias idênticas em `dist` e metadados presentes |
| Navegador | Manifesto interpretado pelo Chromium/CDP sem erros; PNGs decodificados, opacos e maskable dentro da área segura |
| Rotas | Abertura direta e recarga das 7 rotas; guardas para visitantes; estado de link inválido em redefinição sem código |
| Estáticos | Manifesto/PNG/SVG com MIME correto e 200; ícone inexistente com 404; regras locais reproduzidas em servidor de teste |
| Mobile | 320×568, 390×844, 844×390, 768×1024 e 1366×960; sem overflow horizontal do documento/conteúdo/diálogos nos cenários testados |
| Dock e formulários | Rodapé dentro do viewport, fora da área rolável; campos com fonte mínima de 16 px |
| Armazenamento | Sem service worker ou Cache Storage; nenhuma intenção de pagamento persistida |
| Credenciais | Auditoria dos arquivos candidatos sem achados de segredos nos padrões verificados; `.env.local` ignorado e somente configuração publicável |
| Logs | Sem `console.*`/`debugger` em `src`; relatórios CLI são de validação e não contêm valores de credenciais |

As regras de hospedagem foram inspecionadas por configuração e reproduzidas localmente, não testadas em um deploy real. A análise de segredos é baseada em padrões e não constitui garantia universal. Somente fixtures sintéticas foram usadas nas capturas novas.

## Evidências visuais

| Tela | Captura |
| --- | --- |
| Login, recuperação, redefinição sem código | [Login](capturas/fase06-login-390.png), [recuperação](capturas/fase06-recuperacao-390.png), [redefinição](capturas/fase06-redefinicao-390.png) |
| Painel | [320](capturas/fase06-painel-320.png), [390](capturas/fase06-painel-390.png), [paisagem](capturas/fase06-painel-844.png), [tablet](capturas/fase06-painel-768.png), [desktop](capturas/fase06-painel-1366.png) |
| Formulário | [320](capturas/fase06-formulario-320.png), [390](capturas/fase06-formulario-390.png) |
| Rotas privadas | [Extrato](capturas/fase06-extrato-390.png), [contas](capturas/fase06-contas-390.png), [categorias](capturas/fase06-categorias-390.png) |

Inspeção visual realizada das capturas de painel mobile, contas, formulário compacto e ícone maskable. A automação verifica também as dimensões dos demais cenários.

## Reprodução e próximos passos

O roteiro [de publicação](publicacao.md) documenta Vercel, variáveis, instalação e testes físicos. A [lista do primeiro commit](primeiro-commit.md) relaciona os arquivos recomendados e as exclusões.

`validate:mobile` e o gerador de ícones requerem Chrome e Playwright Core já disponíveis no ambiente de ferramentas. Não foi adicionada dependência ao app. Se o pacote estiver fora da resolução normal do Node, defina `PLAYWRIGHT_CORE_PATH` com seu caminho absoluto e execute:

```sh
node scripts/generate-icons.mjs
npm run validate:mobile
```

O roteiro mobile gera um build temporário com URL/chave fictícias, usa respostas simuladas para leitura, recusa escritas financeiras e bloqueia origens externas. Ele remove seu build temporário ao encerrar. Não inicia nem modifica o Supabase.

Instalação real no Android/iOS, modo standalone efetivo, teclado virtual, gestos, comportamento da status bar e recortes de tela permanecem pendentes em aparelhos físicos. A recuperação por e-mail e o roteamento/headers reais da Vercel precisam de validação no domínio definitivo após uma publicação autorizada.
