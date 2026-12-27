# Fase 03B · Consolidação Dark Finance

A aplicação usa a proposta A nas rotas privadas e públicas. O seletor e os arquivos de exploração foram removidos após a comparação com o original. O [guia de design](../DESIGN.md) registra os tokens e as decisões visuais.

## Capturas do build local

O acesso usou uma conta temporária no Supabase local. Os traços representam valores indisponíveis. A aplicação não consulta registros financeiros nesta fase.

| Tela | Celular 390 × 844 | Desktop 1366 × 960 |
| --- | --- | --- |
| Painel | [Início](capturas/inicio-390.png) | [Início](capturas/inicio-1366.png) |
| Extrato | [Extrato](capturas/extrato-390.png) | [Extrato](capturas/extrato-1366.png) |
| Contas | [Contas](capturas/contas-390.png) | [Contas](capturas/contas-1366.png) |
| Login | [Entrar](capturas/login-390.png) | [Entrar](capturas/login-1366.png) |
| Recuperação | [Recuperar senha](capturas/recuperacao-390.png) | [Recuperar senha](capturas/recuperacao-1366.png) |
| Redefinição | [Redefinir senha](capturas/redefinicao-390.png) | [Redefinir senha](capturas/redefinicao-1366.png) |

Também foram registrados [320 × 568](capturas/inicio-320.png), [tablet](capturas/inicio-768.png), [paisagem](capturas/inicio-844.png), [escolha da semana](capturas/semana-390.png) e [erro de validação no login](capturas/erro-login.png).

As montagens de [carregamento](capturas/estado-carregando.png), [erro](capturas/estado-erro.png) e [listas vazias](capturas/estado-vazio.png) exercitam os componentes isoladamente com o CSS do build. O zero na última captura pertence exclusivamente ao teste de uma consulta concluída sem registros. Essas montagens não têm rotas na aplicação.

## Arquivos e componentes

| Arquivo ou grupo | Mudança |
| --- | --- |
| `index.html`, `src/index.css`, `src/finance.css` | Viewport, tema, mapeamento Tailwind e estilos responsivos |
| `src/main.tsx`, `src/app/routes.tsx` | Inicialização visual, área privada e layout de acesso |
| `src/app/app-shell.tsx` | AppShell, AppHeader, Navigation e contexto da semana |
| `src/pages/home-page.tsx` | HomePage e DetailPage para as três rotas protegidas |
| `src/pages/auth-form.tsx`, `src/pages/not-found-page.tsx` | Campos, teclado, links e ações no tema escuro |
| `src/components/brand.tsx`, `src/components/auth-layout.tsx` | Brand, Engraving e AuthLayout com Card |
| `src/components/finance/week-picker.tsx`, `weekly-summary.tsx` | WeekPicker, WeeklySummary, Amount e EntryActions |
| `src/components/finance/movements.tsx`, `bills.tsx`, `list-state.tsx` | Movements, MovementRow, BillSummary, BillList, BillsPanel e ListState |
| `src/features/finance/week.ts`, `weekly-view.ts` | Semana civil, tipos de apresentação, totais e formatação |
| `src/app/routes.test.tsx`, `src/components/finance/finance.test.tsx`, `src/features/finance/weekly-view.test.ts` | Regressões de acesso e testes financeiros de apresentação |
| `README.md`, `DESIGN.md`, `docs/autenticacao.md`, `docs/fase-03b.md`, `docs/capturas/` | Orientação de uso, especificação, inventário e evidências |
| `prototypes/semana/` | Remoção da superfície temporária, amostras, seletor, variantes e capturas anteriores |

## Validação local

- TypeScript com `npm run typecheck`, ESLint com `npm run lint`, 68 testes em seis arquivos com `npm test` e produção com `npm run build`.
- Oito testes de integração em `supabase/tests/auth-local.mjs` com Docker, Auth e Mailpit locais. Cobrem credenciais, renovação, restauração, troca de usuário, saída, PKCE, redefinição, link inválido e revogação. O SDK emitiu o aviso de múltiplas instâncias já descrito no [roteiro de autenticação](autenticacao.md). As contas temporárias e mensagens de teste foram removidas.
- Chromium automatizado com Playwright em 320 × 568, 360 × 740, 375 × 812, 390 × 844, 412 × 915, 430 × 932, 768 × 1024, 844 × 390, 568 × 320, 900 × 700, 1024 × 768 e 1366 × 960. Medições de largura no painel a cada pixel de 320 a 430. Conferência de áreas de toque, rolagem e acesso ao último item acima da barra.
- Navegação por links e teclado, foco visível, abertura com Enter, fechamento com Escape, retorno do foco, mudança de semana na virada de ano, redução de movimento, texto ampliado a 200% e altura reduzida com o campo de data focado. O endereço antigo da exploração leva à página de rota inexistente.
- axe-core no painel, extrato, contas e formulários em 320, 390 e 1366 px, no seletor de semana e nos estados isolados de lista. Também foram avaliadas descrições longas e somas acima de int64. Proporções calculadas dos tokens em repouso de 17,04 para texto principal sobre o fundo, 6,04 para texto auxiliar na superfície elevada, 6,75 para texto na ação principal, 8,75 para entradas e 7,02 para saídas no resumo.
- As verificações automatizadas não substituem o uso com leitor de tela e em aparelho físico. Ainda é necessário observar teclado virtual, recortes reais, gestos, zoom por pinça e barras do navegador em iOS e Android.

## Pendências para a próxima fase

1. Implementar uma camada de leitura por sessão e período. Obter movimentações por data de realização, contas por vencimento e situação paga pelo vínculo real, mesmo quando o pagamento ocorrer em outra semana. Definir onde apresentar contas sem vencimento. Tratar paginação e descarte de respostas antigas antes de publicar uma semana completa.
2. Conectar os estados de leitura, erro e nova tentativa. Validar os dados com os contratos existentes, incluindo centavos e revisão em texto. Não deduzir um saldo zero de uma falha de rede.
3. Integrar cadastro, edição e exclusão de movimentações e contas, categorias e detalhes. Habilitar ações somente quando puderem concluir a operação e exibir os erros reais.
4. Integrar pagamento e desfazimento respeitando revisão, idempotência e identificador do pagamento. Atualizar os componentes a partir de uma confirmação consistente e testar isolamento entre usuários.
5. Repetir os fluxos em aparelhos físicos. A Fase 03B termina antes dessas integrações e de qualquer publicação.
