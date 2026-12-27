# Primeiro commit · inventário recomendado

Inventário de 141 arquivos em 27/12/2026. O repositório ainda não possui arquivos rastreados; esta lista foi obtida por inspeção somente leitura. Nenhum arquivo foi adicionado ao índice e nenhum commit ou push foi executado.

Inclua o código, lockfile, configuração, ícones, documentação e testes abaixo. As capturas documentam as fases e somam aproximadamente 2,3 MB; podem acompanhar o primeiro commit como evidências. `src/hooks/.gitkeep` preserva uma pasta reservada vazia. Os placeholders redundantes de `domain` e `features`, que já têm código, foram removidos.

## Exclusões auditadas

- `.env.local`, `.env`, demais `.env.*` e `*.local`: ignorados. Somente `.env.example` vazio é recomendado.
- `node_modules/`, `dist/`, `dist-ssr/`, `.vite/`, `coverage/`, `*.tsbuildinfo` e `*.log`: ignorados.
- `supabase/.temp/` e `supabase/.branches/`: ignorados, inclusive informações de vinculação e caches da CLI. Não copie esses diretórios.
- `.vercel/`, `.aws/`, `.codex/`, `.agents/`, `skills-lock.json`, arquivos de IDE/sistema e resultados Playwright/HAR/trace: ignorados como configuração local ou artefatos de ferramentas.
- O relatório de auditoria não imprime valores de credenciais. Há fixtures públicas e senhas sintéticas nos testes; não são contas reais. Referências a service role em testes locais leem valores apenas em tempo de execução.
- Não foram encontrados segredos nos padrões examinados. O modelo de ambiente está vazio e o ambiente local contém somente URL e chave publicável. Essa inspeção não substitui uma revisão humana de alterações futuras.
- As migrations existentes entram como código do banco; não foram modificadas nem aplicadas remotamente.

## Conferir novamente antes de versionar

```sh
git status --short
git ls-files --cached --others --exclude-standard
git check-ignore .env.local node_modules/ dist/ supabase/.temp/project-ref .agents/
npm run audit:repository
```

Esses comandos são de leitura e validação. Revise o inventário se novos arquivos forem criados. O procedimento de publicação está em [publicacao.md](publicacao.md).

## Raiz

```text
.env.example
.gitignore
DESIGN.md
README.md
components.json
eslint.config.js
index.html
package-lock.json
package.json
tsconfig.app.json
tsconfig.json
tsconfig.node.json
vercel.json
vite.config.ts
```

## Aplicação

```text
src/app/app-shell.tsx
src/app/routes.test.tsx
src/app/routes.tsx
src/components/auth-layout.tsx
src/components/brand.tsx
src/components/finance/bill-dialog.tsx
src/components/finance/bills.tsx
src/components/finance/editor.tsx
src/components/finance/finance.test.tsx
src/components/finance/list-state.tsx
src/components/finance/movements.tsx
src/components/finance/week-picker.tsx
src/components/finance/weekly-summary.tsx
src/components/ui/card.tsx
src/config/regional.ts
src/domain/money.test.ts
src/domain/money.ts
src/features/auth/session.ts
src/features/finance/bills.test.ts
src/features/finance/payment-retry.ts
src/features/finance/use-week.ts
src/features/finance/week.ts
src/features/finance/weekly-view.test.ts
src/features/finance/weekly-view.ts
src/finance.css
src/hooks/.gitkeep
src/index.css
src/main.tsx
src/pages/auth-form.tsx
src/pages/bills-page.tsx
src/pages/categories-page.tsx
src/pages/home-page.tsx
src/pages/not-found-page.tsx
src/services/supabase/bills.ts
src/services/supabase/client.test.ts
src/services/supabase/client.ts
src/services/supabase/config.test.ts
src/services/supabase/config.ts
src/services/supabase/finance.test.ts
src/services/supabase/finance.ts
src/services/supabase/ledger-common.ts
src/services/supabase/ledger.ts
src/test/setup.ts
src/types/env.d.ts
```

## PWA e ferramentas

```text
public/apple-touch-icon.png
public/favicon-32.png
public/favicon.svg
public/icons/icon-192.png
public/icons/icon-512.png
public/icons/icon-maskable-512.png
public/manifest.webmanifest
scripts/audit-repository.mjs
scripts/generate-icons.mjs
scripts/validate-mobile.mjs
scripts/validate-release.mjs
```

## Supabase local e migrations existentes

```text
supabase/.gitignore
supabase/config.toml
supabase/migrations/20261224143000_financial_model.sql
supabase/migrations/20261224143100_bill_payments.sql
supabase/migrations/20261224143200_payment_hardening.sql
supabase/tests/auth-local.mjs
supabase/tests/bills-browser-local.mjs
supabase/tests/concurrency.mjs
supabase/tests/database/01_schema.test.sql
supabase/tests/database/02_isolation_and_crud.test.sql
supabase/tests/database/03_payments.test.sql
supabase/tests/database/04_hardening.test.sql
supabase/tests/http-local.mjs
```

## Documentação e evidências

```text
docs/autenticacao.md
docs/banco-de-dados.md
docs/capturas/contas-1366.png
docs/capturas/contas-390.png
docs/capturas/erro-login.png
docs/capturas/estado-carregando.png
docs/capturas/estado-erro.png
docs/capturas/estado-vazio.png
docs/capturas/extrato-1366.png
docs/capturas/extrato-390.png
docs/capturas/fase04-extrato-1366.png
docs/capturas/fase04-extrato-390.png
docs/capturas/fase04-formulario-1366.png
docs/capturas/fase04-formulario-390.png
docs/capturas/fase04-painel-1366.png
docs/capturas/fase04-painel-390.png
docs/capturas/fase05-cadastro-1366.png
docs/capturas/fase05-cadastro-390.png
docs/capturas/fase05-contas-1366.png
docs/capturas/fase05-contas-390.png
docs/capturas/fase05-desfazer-390.png
docs/capturas/fase05-extrato-390.png
docs/capturas/fase05-painel-1366.png
docs/capturas/fase05-painel-390.png
docs/capturas/fase05-precisao-320.png
docs/capturas/fase05-reenvio-390.png
docs/capturas/fase06-categorias-390.png
docs/capturas/fase06-contas-390.png
docs/capturas/fase06-extrato-390.png
docs/capturas/fase06-formulario-320.png
docs/capturas/fase06-formulario-390.png
docs/capturas/fase06-login-390.png
docs/capturas/fase06-painel-1366.png
docs/capturas/fase06-painel-320.png
docs/capturas/fase06-painel-390.png
docs/capturas/fase06-painel-768.png
docs/capturas/fase06-painel-844.png
docs/capturas/fase06-recuperacao-390.png
docs/capturas/fase06-redefinicao-390.png
docs/capturas/inicio-1366.png
docs/capturas/inicio-320.png
docs/capturas/inicio-390.png
docs/capturas/inicio-768.png
docs/capturas/inicio-844.png
docs/capturas/login-1366.png
docs/capturas/login-390.png
docs/capturas/recuperacao-1366.png
docs/capturas/recuperacao-390.png
docs/capturas/redefinicao-1366.png
docs/capturas/redefinicao-390.png
docs/capturas/semana-390.png
docs/fase-03b.md
docs/fase-04.md
docs/fase-05.md
docs/fase-06.md
docs/hardening-01b-2.md
docs/primeiro-commit.md
docs/publicacao.md
docs/testes-http-locais-01b-1.md
```

