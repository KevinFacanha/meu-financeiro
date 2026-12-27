# Meu Financeiro

Aplicativo web de finanças pessoais para uso principalmente no celular.
A Fase 02 inclui [autenticação com Supabase, recuperação e testes locais](docs/autenticacao.md).
A Fase 03B consolida a [identidade Dark Finance](DESIGN.md) no painel, no extrato,
nas contas e na autenticação. Veja as [capturas e a validação](docs/fase-03b.md) e o
[banco local, as migrations e os testes de integridade](docs/banco-de-dados.md).

## Desenvolvimento

Ambiente validado com Node.js 24.11.1 e npm 11.6.2. Na raiz do projeto, em uma instalação nova, execute

```sh
npm ci
npm run dev
```

Com as dependências já instaladas, basta `npm run dev`. Abra o endereço local indicado pelo
Vite, normalmente [http://localhost:5173](http://localhost:5173). Encerre com `Ctrl+C`.

Antes do primeiro acesso, siga a [configuração local](docs/autenticacao.md#desenvolvimento-local).
Sem configuração válida, a aplicação informa a indisponibilidade da autenticação.
A rota `/` exige sessão e encaminha visitantes para `/login`.

| Comando | Finalidade |
| --- | --- |
| `npm run typecheck` | Verificar os projetos TypeScript da aplicação e das ferramentas |
| `npm run lint` | Executar ESLint sem tolerar avisos |
| `npm test` | Rodar a suíte Vitest sem acessar o Supabase |
| `npm run test:watch` | Reexecutar testes durante a edição |
| `npm run build` | Verificar tipos e gerar a versão de produção em `dist/` |
| `npm run preview` | Servir o último build localmente |
| `npm run validate:release` | Conferir manifesto, PNGs, metadados e regras de hospedagem após o build |
| `npm run audit:repository` | Auditar candidatos ao commit e exclusões sem revelar valores de credenciais |
| `npm run validate:mobile` | Inspecionar mobile com API simulada; requer Playwright Core e Chrome no ambiente |
| `npm ls --depth=0` | Conferir as versões diretas instaladas |

## Arquitetura

Aplicação de página única com React e Vite. O TypeScript usa `strict` e configurações
separadas para o navegador e o arquivo de configuração do Vite. O alias `@/` aponta para
`src/` no TypeScript, Vite, Vitest e shadcn/ui.

| Local | Responsabilidade |
| --- | --- |
| `src/main.tsx` e `src/app/` | Inicialização, BrowserRouter e rotas declarativas |
| `src/pages/` | Composição das páginas por rota |
| `src/components/ui/` | Componentes locais do shadcn/ui, começando por Card |
| `src/index.css` | Tailwind CSS, variáveis de tema e foco de teclado |
| `src/config/` | Localidade pt-BR, moeda BRL e fuso America/Sao_Paulo |
| `src/features/auth/` | Sessão e ações de autenticação |
| `src/features/finance/` | Calendário civil, tipos de apresentação e formatação monetária |
| `src/components/finance/` e `src/finance.css` | Resumo, movimentações, contas, seletor de semana e estados |
| `src/domain/` | Regras de negócio independentes de React e de serviços externos |
| `src/services/supabase/` | Configuração, cliente reutilizável e contratos de dados |
| `src/hooks/` e `src/types/` | Hooks compartilhados e tipos comuns |
| `src/test/` | Configuração do Vitest, jsdom e React Testing Library |
| `supabase/migrations/` | Modelo financeiro, políticas RLS e operações de pagamento |
| `supabase/tests/` | Integração de Auth, HTTP, pgTAP e concorrência locais |

As pastas reservadas usam `.gitkeep` até receberem código. Os testes ficam junto ao
código testado. Os testes de rotas usam MemoryRouter e consultam elementos por seu
papel e nome acessível. Para componentes novos, use `npx shadcn add <componente>`
e revise os arquivos gerados em `src/components/ui/`.

A interface parte de telas pequenas, com largura fluida, título semântico e foco visível.
As semanas vão de segunda-feira a domingo no horário de São Paulo. A apresentação usa
a configuração regional e preserva centavos inteiros.

## Ambiente e Supabase

Use `.env.example` como modelo para `.env.local` na raiz do projeto.

- `VITE_SUPABASE_URL` recebe a URL do projeto.
- `VITE_SUPABASE_PUBLISHABLE_KEY` recebe somente a chave publicável.

Variáveis `VITE_*` podem ser lidas pelo navegador. Mantenha senhas, tokens de acesso e
chaves privilegiadas fora da aplicação web. O Git ignora arquivos de ambiente e
permite versionar o modelo vazio.

`readSupabaseConfig()` valida as variáveis com Zod antes da criação do cliente único.
O [guia da Fase 02](docs/autenticacao.md) descreve as duas contas, URLs de retorno e testes.

Para validar o banco, siga o [roteiro da Fase 01B-2](docs/banco-de-dados.md#execução-local).
Ele usa Docker e Supabase CLI em um projeto local isolado. O comando `npm test` executa
apenas o Vitest. A suíte de banco é independente. O [relatório da Fase 01B-2](docs/hardening-01b-2.md) registra os contratos de pagamento e transporte de centavos, os testes HTTP com Auth local e a reconstrução do banco.

## Limites da fase

A [Fase 04](docs/fase-04.md) integra entradas, saídas e categorias ao painel semanal
e ao extrato. O extrato permite editar e excluir lançamentos manuais, buscar por
descrição e filtrar por tipo e categoria. A Fase 05 integra contas, registro e
desfazimento de pagamentos. A regra semanal, os resultados dos testes locais e as
capturas estão no [relatório da Fase 05](docs/fase-05.md).

A Fase 06 prepara a instalação na tela inicial e a hospedagem com `vercel.json`.
Consulte o [relatório de validação](docs/fase-06.md), as [instruções de publicação](docs/publicacao.md)
e a [lista de arquivos para o primeiro commit](docs/primeiro-commit.md).
A aplicação depende da internet e não registra service worker nem sincronização offline.
