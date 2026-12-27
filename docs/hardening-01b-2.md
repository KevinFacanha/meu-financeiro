# Fase 01B-2 · Validação financeira local

**24/12/2026 · APROVADO PARA IMPLANTAÇÃO REMOTA**

Parecer técnico sobre as três migrations e o consumidor testados localmente. Qualquer acesso ao destino hospedado depende de autorização explícita. O [relatório 01B-1](testes-http-locais-01b-1.md) conserva as observações históricas sobre o contrato substituído.

## Correção dos cinco achados

| Achado | Correção verificada |
| --- | --- |
| P1 · reenvio recriava despesa cancelada | Histórico privado por usuário e UUID, preservado após desfazer e excluir a conta. Reenvio cancelado retorna 409, inclusive após editar o valor ou pagar novamente. |
| P2 · perda de centavos no JavaScript | Escrita decimal em texto, projeção explícita, validação Zod e domínio `bigint`. Testes incluem 9007199254740993 e 9223372036854775807 em contas, movimentações e recibos. |
| P2 · outra data aceita na repetição | Chave vinculada à data, conta e revisão originais. Alterar qualquer um desses parâmetros gera 409. O recibo inclui a data efetiva. |
| P3 · data inválida aceita conforme o estado | Validação anterior à consulta da conta, do histórico e da saída. Datas inexistentes, infinitas, relativas ou nulas geram 400. |
| P3 · erro 500 para conta ausente ou alheia | As duas RPCs retornam 404 com o mesmo objeto de erro nas duas situações. A saída do proprietário permanece intacta. |

## Contrato e conflitos

As assinaturas definitivas e a [ordem dos bloqueios](banco-de-dados.md#ordem-dos-bloqueios-e-da-validação) estão no manual do banco. O contrato HTTP usa POST em `/rest/v1/rpc/pay_bill` e `/rest/v1/rpc/undo_bill_payment`. Exemplo de primeira intenção e recibo ilustrativo, com a revisão enviada e recebida como texto decimal.

```json
{
  "p_bill_id": "ccfa79ce-dbe5-49f3-baca-34acd191ca10",
  "p_paid_on": "2026-01-12",
  "p_idempotency_key": "df71f6b5-60c6-4144-a8f8-a02875b616b6",
  "p_expected_revision": "1"
}
```

```json
{
  "status": "paid",
  "bill_id": "ccfa79ce-dbe5-49f3-baca-34acd191ca10",
  "payment_id": "19053880-5a4d-47b5-bcc2-b633ccbbdbd0",
  "paid_on": "2026-01-12",
  "amount_cents": "9007199254740993",
  "revision": "2"
}
```

O consumidor gera UUID v4 com `crypto.randomUUID()` ao criar a intenção. Reenvia os quatro campos originais mesmo quando já recebeu uma revisão mais recente. Para desfazer, envia `p_bill_id`, `p_payment_id` e `p_expected_revision` da conta atual. O recibo de desfazimento identifica a saída removida. A revisão do recibo sempre reflete a conta no momento da operação, inclusive em reenvio após editar metadados.

| Situação | HTTP e resultado |
| --- | --- |
| Conta aberta, intenção nova e revisão atual | 200 `paid` com uma saída integral |
| Reenvio idêntico, pagamento ativo | 200 `replayed` com o mesmo ID e data, sem escrita |
| Mesma chave e outra data, conta própria ou revisão | 409 `PT409`, parâmetros incompatíveis |
| Chave de pagamento desfeito, enquanto a conta existir | 409 `PT409`, inclusive após nova quitação |
| Chave nova após desfazer, revisão atual | 200 `paid` com outro ID |
| Conta já paga e chave nova, ou revisão desatualizada | 409 `PT409` |
| Desfazer o pagamento atual na revisão atual | 200 `undone` |
| Desfazer de novo, ID antigo ou revisão antiga | 409 `PT409`, sem excluir outro pagamento |
| Argumento nulo, revisão não positiva, chave zero ou data inválida | 400 `PT400` |
| UUID malformado | 400 `22P02` no conversor PostgreSQL |
| Conta excluída, ausente ou de terceiro, argumentos válidos | 404 `PT404`, mensagem `Bill not found` |
| Assinaturas antigas de dois parâmetros | 404 `PGRST202` na resolução da função, sem alteração |
| Anônimo | Acesso negado com `42501` |

Apenas intenções confirmadas consomem chaves. Em erro, a reserva e as demais mudanças são revertidas. A PK é `(user_id, idempotency_key)` e o ID de pagamento é único. O registro conserva os parâmetros, centavos, ID e horários. Os identificadores de conta e de movimentação são históricos, sem FK que impeça a exclusão após cancelamento. A exclusão efetiva do usuário Auth remove o histórico por cascata. As FKs públicas continuam restringindo a remoção de usuários com dados financeiros. Pagamentos preexistentes não recebem chaves inventadas. Podem ser desfeitos por ID e revisão e não podem ser reproduzidos pela assinatura antiga.

## Centavos

Use `amountPayload` para escritas, `billColumns` e `transactionColumns` para leituras e retornos de escritas. Valide os resultados com `billRow`, `financialRow` e `paymentReceipt`. `readAmount` e `writeAmount` aceitam o intervalo positivo de int64. `readTotal` e `writeTotal` aceitam totais assinados, incluindo zero, sem limitar a int64. Agregações SQL futuras devem projetar `coalesce(sum(...), 0)::text`. A soma local de 9007199254740991 e 2 resulta em 9007199254740993. Dois máximos de int64 somados produzem 18446744073709551614, inclusive com sinal negativo no teste SQL de despesas.

O acesso direto às colunas originais continua disponível sob RLS. Clientes externos que pedirem JSON numérico sem cast ainda podem arredondar. A suíte HTTP confere os dígitos brutos sem decodificar o número e exercita o caminho tipado com `::text`. Não converter números já arredondados para `bigint`. O transporte novo recusa números JSON.

## Evidências e segurança

| Verificação | Execução final |
| --- | --- |
| Atualização do volume existente, PostgreSQL 17.12 | Apenas `20261224143200` aplicada em 57322 |
| Reconstrução isolada em 58322 | Três versões aplicadas em ordem em volume novo |
| pgTAP | 130/130 em cada banco, distribuídos em 29, 37, 39 e 25 |
| Concorrência SQL | 8/8 com duas sessões e espera constatada por `pg_blocking_pids` |
| HTTP com Kong, PostgREST e Auth local | 28/28, dois usuários com senha e JWT, anônimo e chamadas simultâneas |
| Vitest | 31/31, incluindo 24 casos monetários, 2 do transporte e 5 anteriores |
| Lint SQL em `public` e `finance_private` | Sem avisos ou erros em ambos os bancos |
| TypeScript, ESLint e build Vite | Aprovados, sem avisos do ESLint |

Total de **197 testes distintos**. A repetição de pgTAP no banco reconstruído não foi somada. A atualização foi precedida de uma simulação transacional com pagamento legado no máximo de int64, aplicação da terceira migration, desfazimento, nova quitação e rollback. O volume original estava sem dados financeiros. A suíte pgTAP forçou erro na inserção da saída após reservar a chave e confirmou rollback. As disputas cobrem a mesma chave, chaves diferentes, contas diferentes, dois cancelamentos, pagamento seguido de cancelamento, repetição durante cancelamento e ambas as ordens entre edição e pagamento.

- Os dumps de esquema de `public` e `finance_private` coincidiram linha a linha, removidos apenas os delimitadores aleatórios de restrição do pg_dump. Foram 894 linhas, 29 constraints validadas e 13 índices válidos e prontos nos dois bancos.
- As três tabelas públicas mantêm RLS e as 12 políticas. A view `bill_statuses` continua `security_invoker=true`, somente leitura, com JOIN pelo proprietário e pela conta. Consultas cruzadas por ID da conta e por ID do pagamento não retornaram linhas.
- O histórico está com RLS, sem políticas e sem privilégios diretos para os papéis da API. O PostgREST em execução expôs apenas `public`. Acesso ao esquema privado retornou `PGRST106`. Nenhuma assinatura antiga permaneceu no catálogo.
- As cinco funções usam caminho de busca vazio. Somente `change_payment` executa como proprietário `postgres`. O definer usa SQL estático, valida a identidade, filtra pelo dono e não aceita combinações ambíguas. Os gatilhos não são executáveis pelos clientes. Os testes de catálogo verificam os privilégios efetivos, inclusive os herdados de PUBLIC.
- Após a limpeza, ficaram zeradas as três tabelas públicas, o histórico, usuários, identidades, sessões, refresh tokens e auditoria de Auth. A instância temporária foi descartada e a original foi parada preservando o volume atualizado. Os serviços dos outros projetos continuaram ativos.

## Reprodução local

Use Node 24, Docker local e CLI Supabase 3.8.0. Confira o projeto `meu_financeiro_01a` e as portas 57320–57322. Rode na raiz com o CLI em cache. A saída de status contém segredos locais e deve ir diretamente ao teste.

```powershell
$env:SUPABASE_TELEMETRY_DISABLED = '1'
$env:SUPABASE_STACK = 'meu_financeiro_01a'
npx.cmd --offline --yes supabase@3.8.0 start -x realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor *> $null
if ($LASTEXITCODE) { throw 'Falha ao iniciar a instância local' }
npx.cmd --offline --yes supabase@3.8.0 migration up --local
npx.cmd --offline --yes supabase@3.8.0 migration list --local
npx.cmd --offline --yes supabase@3.8.0 db lint --local --schema public,finance_private --fail-on warning
npx.cmd --offline --yes supabase@3.8.0 test db --local
node supabase/tests/concurrency.mjs
npx.cmd --offline --yes supabase@3.8.0 status -o json 2>$null | node supabase/tests/http-local.mjs
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

Para reconstruir, crie um diretório temporário novo. Copie apenas `supabase/config.toml`, `supabase/migrations` e `supabase/tests/database` conservando os caminhos. Na cópia, use outro `project_id` sem contêineres ou volumes existentes e defina `SUPABASE_STACK` com esse mesmo nome. A execução usou `meu_financeiro_01b2_check_7c92` e trocou o prefixo de portas 5732 por 5832 após conferir disponibilidade. Inicie a partir da cópia com o comando reduzido do [manual](banco-de-dados.md#execução-local). Verifique a aplicação das três versões no log e repita listagem, pgTAP e lint na cópia. Para comparar, execute `pg_dump -U postgres -d postgres -s -n public -n finance_private` em cada contêiner de banco. Use `stop --project-id` com o ID exato de cada instância iniciada pelo teste. Preserve o volume original.

## Arquivos e limites

- Criados em `supabase/` — [terceira migration](../supabase/migrations/20261224143200_payment_hardening.sql) e [04_hardening.test.sql](../supabase/tests/database/04_hardening.test.sql).
- Criados em `src/` — `domain/money.ts`, `domain/money.test.ts`, `services/supabase/finance.ts` e `services/supabase/finance.test.ts`.
- Atualizados em `supabase/tests/` — `database/01_schema.test.sql`, `database/03_payments.test.sql`, `concurrency.mjs` e `http-local.mjs`. A suíte 02 permaneceu intacta.
- Atualizados `tsconfig.app.json` para os imports TypeScript compartilhados com Node, `README.md` e `docs/banco-de-dados.md`. Criado este relatório.
- Os SHA-256 originais permaneceram `1C419D621459BE0FF0906D33586E64609D849AD8ABA8B3D922311E830EF5E270` e `35D4676F439E2429A0E772ED1BA0114B2A6E72F13BBBBA69B18BF185CF5716CA`. A terceira migration tem SHA-256 `C7F15BF48F8C73BA8642C5FD9A2C8DC8F0B8A84C9D68BC31E0D9E84D3CA7062C`.

Os resultados cobrem o ambiente local. Não houve teste de carga, interrupção física de rede nem inspeção de histórico, configurações ou dados hospedados. O reenvio foi exercitado com argumentos idênticos. A troca de assinaturas exige que consumidores futuros adotem o contrato novo. A interface, o design e a autenticação do frontend permaneceram intactos. Nenhuma conexão ao Supabase remoto, implantação ou operação de escrita no índice Git foi realizada.
