# Fase 05 · Contas e pagamentos

Registro histórico da Fase 05. A [Fase 06](fase-06.md) substituiu a persistência de intenções de pagamento por memória da página. A retomada após recarga descrita abaixo pertence à versão anterior; o reenvio atual exige manter a página aberta. Após recarregar, consulte o estado atualizado no servidor.

A tela **Contas** permite cadastrar, consultar, editar e excluir contas da sessão autenticada. Descrição e valor são obrigatórios. Vencimento, categoria de saída e observação são opcionais. O seletor de situação usa os estados **Pendente**, **Paga** e **Vencida** da view `bill_statuses`. Há também um filtro para contas sem vencimento.

## Regra do card Contas da semana

A semana vai de segunda a domingo, inclusive, no calendário de São Paulo. Cada conta entra uma única vez, de acordo com seu estado atual.

| Estado da view | Data que determina a semana |
| --- | --- |
| Pendente ou vencida | Vencimento |
| Paga | Data efetiva do pagamento, inclusive quando o vencimento está em outra semana |
| Em aberto e sem vencimento | Disponível em **Todos os períodos** e no filtro **Sem vencimento** |

Por exemplo, uma conta com vencimento na sexta e paga na segunda seguinte passa a aparecer na semana da segunda. Ao desfazer, volta a valer o vencimento. O card reflete a situação na consulta, inclusive ao navegar por semanas anteriores. Tocar nele abre a mesma semana em **Contas**. A navegação principal abre **Todos os períodos**.

## Registro e integridade

- **Já paguei esta conta** salva o cadastro e abre o formulário **Marcar como paga**. O usuário vê a confirmação do cadastro antes de confirmar o pagamento. A data sugerida é hoje em São Paulo e pode ser alterada antes do primeiro envio.
- O navegador guarda o identificador da conta, a revisão, a data e a chave de idempotência antes de chamar `pay_bill`. O registro fica associado ao usuário e à conta no armazenamento local. Depois de uma falha de comunicação, **Reenviar registro** repete os quatro argumentos. Se a página for fechada, **Conferir registro** permite retomar a operação no mesmo navegador.
- O aplicativo interpreta os recibos `paid`, `replayed` e `undone`. Um conflito apresenta a recusa do banco e atualiza a lista. O desfazimento exige confirmação e envia o ID do pagamento e a revisão que o usuário viu ao abrir o formulário.
- Uma conta paga permite editar descrição, observação e vencimento. Para mudar valor, categoria ou excluir a conta, o usuário precisa desfazer o pagamento. Edição e exclusão conferem proprietário e revisão. As despesas vinculadas são protegidas também no extrato.
- Os indicadores de entradas, saídas e resultado usam as movimentações realizadas. O saldo **Falta pagar** é a soma das contas em aberto no período da consulta. Valores e revisões trafegam como strings decimais. Os cálculos monetários usam centavos em `bigint`.

## Validação em 27/12/2026

| Verificação | Resultado |
| --- | --- |
| TypeScript e build Vite de produção | Aprovados |
| ESLint | Aprovado com zero avisos |
| Vitest | 70 testes aprovados em 7 arquivos |
| HTTP financeiro | 28 testes aprovados no Supabase local |
| HTTP de autenticação | 8 testes aprovados com Auth e Mailpit locais |
| Fluxo de interface | Chromium com emulação móvel a 390 × 844 e 320 × 568 e desktop a 1366 × 960 |

No navegador, a primeira tentativa de registrar R$ 420,35 foi interrompida antes de chegar à RPC. A conta cadastrada continuou acessível, com zero saídas. Na segunda tentativa, o banco registrou a saída e o navegador perdeu a resposta. Após recarregar a página, a terceira tentativa enviou os mesmos argumentos e recebeu `replayed`. O extrato e o painel mostraram uma única saída de R$ 420,35 na data efetiva escolhida.

A confirmação de desfazimento também ficou aberta enquanto outra sessão desfez o pagamento e registrou um novo. O envio atrasado recebeu conflito e o teste conferiu que o ID do novo pagamento continuava ativo. Uma confirmação atualizada desfez esse pagamento. O extrato ficou vazio e o indicador de saídas voltou a R$ 0,00.

O fluxo conferiu ainda as restrições de edição da conta paga, edição de metadados, cancelamento e confirmação de exclusão, conta vencida, conta sem vencimento e conflito ao tentar pagar uma revisão antiga. Após editar uma conta em aberto para R$ 90.071.992.547.409,93, a leitura do banco retornou exatamente `9007199254740993` centavos. A suíte HTTP também verificou isolamento entre usuários e o limite de `bigint`.

## Capturas

| Tela | Mobile | Desktop |
| --- | --- | --- |
| Contas com os três estados | [390 px](capturas/fase05-contas-390.png) | [1366 px](capturas/fase05-contas-1366.png) |
| Cadastro | [390 px](capturas/fase05-cadastro-390.png) | [1366 px](capturas/fase05-cadastro-1366.png) |
| Dashboard semanal | [390 px](capturas/fase05-painel-390.png) | [1366 px](capturas/fase05-painel-1366.png) |
| Extrato após pagamento | [390 px](capturas/fase05-extrato-390.png) | |
| Falha de comunicação e reenvio | [390 px](capturas/fase05-reenvio-390.png) | |
| Confirmação de desfazimento | [390 px](capturas/fase05-desfazer-390.png) | |
| Conflito e valor de alta precisão | [320 px](capturas/fase05-precisao-320.png) | |

## Reprodução

A validação visual cria um build temporário com URL e chave publicável locais. O roteiro verifica o projeto Docker e a porta, restringe as requisições do navegador às origens locais e remove os dados do usuário de teste ao encerrar. Requer Node.js 24, Playwright Core e Chrome, além dos serviços locais de Auth e PostgREST. Se Playwright Core estiver instalado fora do projeto, defina `PLAYWRIGHT_CORE_PATH` com o caminho do pacote. O projeto utiliza a instância `meu_financeiro_01a` em `127.0.0.1:57321`.

Com o Supabase CLI no PATH e a instância local em execução, os comandos de validação são

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
supabase status -o json 2>$null | node supabase/tests/http-local.mjs
supabase status -o json 2>$null | node supabase/tests/auth-local.mjs
supabase status -o json 2>$null | node supabase/tests/bills-browser-local.mjs
```

## Pendências

A emulação verificou a largura da página, do conteúdo rolável e dos diálogos nas capturas. Teclado virtual, gestos e áreas seguras em aparelhos físicos iOS e Android ainda precisam de validação. A fase de publicação na Vercel aguarda autorização.
