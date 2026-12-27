# Banco de dados do Meu Financeiro · Fase 01B-2

As três migrations em `supabase/migrations/` são a fonte do esquema. A primeira cria o modelo, a auditoria, as políticas de acesso e a consulta de estado. A segunda instala o fluxo inicial de pagamento. A terceira substitui as assinaturas, controla a revisão e registra as intenções. Consulte o [relatório de validação 01B-2](hardening-01b-2.md). A interface React continua independente do banco.

## Execução local

Use Docker com contêineres Linux, Node.js 24 e Supabase CLI 3.8.0. Os comandos abaixo partem da raiz do projeto. O CLI dessa versão usa o destino local por padrão. Não passe um destino remoto. O npm pode baixar o CLI e o Docker pode baixar imagens públicas na primeira execução.

Confira se o contexto Docker é local, se o identificador `meu_financeiro_01a` pertence a este diretório e se a porta 57322 está livre para uma nova instância. O arquivo `supabase/config.toml` reserva 57320 para o banco auxiliar e 57321 para a API. Se houver conflito, preserve os outros projetos e escolha portas livres neste arquivo. Use uma máquina de desenvolvimento com portas Docker protegidas de acesso externo.

```sh
docker context show
docker ps -a --filter name=supabase
npx --yes supabase@3.8.0 start -x realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
npx --yes supabase@3.8.0 migration up
npx --yes supabase@3.8.0 migration list
npx --yes supabase@3.8.0 db lint --schema public,finance_private --fail-on warning
npx --yes supabase@3.8.0 test db
node supabase/tests/concurrency.mjs
```

O comando de inicialização sobe apenas PostgreSQL e Auth. Em um volume novo já aplica as migrations. Em um volume existente, `migration up` aplica as pendentes. Confira o destino local `127.0.0.1:57322` e as versões `20261224143000`, `20261224143100` e `20261224143200`. Não são necessários arquivo de ambiente, conta na nuvem, tokens ou chaves da aplicação.

Para encerrar apenas este projeto, preservando seu volume, execute

```sh
npx --yes supabase@3.8.0 stop --project-id meu_financeiro_01a
```

### O que os testes verificam

| Arquivo em `supabase/tests/` | Cobertura |
| --- | --- |
| `database/01_schema.test.sql` | Estrutura, tipos, auditoria, RLS, privilégios e negação de acesso anônimo |
| `database/02_isolation_and_crud.test.sql` | Dois usuários, CRUD, referências indevidas, categorias, centavos e datas |
| `database/03_payments.test.sql` | Estados, falha atômica, repetição, alteração direta, constraints, desfazer e pagar novamente |
| `database/04_hardening.test.sql` | Histórico, revisão, rollback após reservar a chave, ACLs, assinaturas e total acima de int64 |
| `http-local.mjs` | [Roteiro com Auth, Kong e PostgREST](hardening-01b-2.md#reprodução-local) em instância com API habilitada |
| `concurrency.mjs` | Disputas reais entre duas conexões PostgreSQL, independentes dos testes pgTAP |

Os arquivos pgTAP criam usuários fictícios em `auth.users`, simulam o identificador autenticado no SQL e terminam com `rollback`. Alguns testes voltam ao papel administrativo para exercitar diretamente as constraints. Isso separa erros de privilégios e de integridade. Os testes pgTAP validam o banco sob os papéis da API. A suíte HTTP separada exercita login, emissão de JWT e transporte.

O teste de concorrência usa `docker exec` exclusivamente no contêiner `supabase_db_meu_financeiro_01a`. Cria IDs aleatórios, confirma a preparação para permitir visibilidade entre sessões e limpa os registros ao terminar. Em cada cenário a primeira transação só confirma depois de observar a segunda em espera com `pg_blocking_pids`. O teste falha se não observar o bloqueio. Verifica duplicatas, intenções distintas, desfazimentos, reenvio durante cancelamento, uma chave em duas contas e as duas ordens entre edição e pagamento. Execute em banco de desenvolvimento descartável, pois uma interrupção forçada do processo pode impedir a limpeza.

## Modelo

```mermaid
erDiagram
    AUTH_USERS ||--o{ CATEGORIES : possui
    AUTH_USERS ||--o{ BILLS : possui
    AUTH_USERS ||--o{ TRANSACTIONS : possui
    CATEGORIES o|--o{ BILLS : classifica
    CATEGORIES o|--o{ TRANSACTIONS : classifica
    BILLS o|--o| TRANSACTIONS : pagamento
```

Há três tabelas públicas da aplicação e um histórico privado. As três tabelas públicas seguem o mesmo padrão. Todas têm `id` UUID gerado pelo banco, `user_id` UUID do proprietário em `auth.users` com padrão `auth.uid()`, `created_at` (criação) e `updated_at` (última alteração) em `timestamptz`. O gatilho de auditoria conserva a criação e atualiza a modificação a cada escrita na linha. Pagar ou desfazer altera a movimentação e atualiza a conta. A data de pagamento fica em `occurred_on`.

| Tabela | Campos de negócio |
| --- | --- |
| `categories` — categorias | `name` é o nome de até 100 caracteres. `kind` aceita `income` (entrada) ou `expense` (saída). `is_active` começa verdadeiro e falso significa arquivada. |
| `transactions` — movimentações realizadas | `kind`, `amount_cents` (centavos), `occurred_on` (data da movimentação) e `description` (descrição) são obrigatórios. `category_id` (categoria), `notes` (observação) e `bill_id` (conta paga) são opcionais. |
| `bills` — contas a pagar | `description` e `amount_cents` são obrigatórios. `due_on` (vencimento), `category_id` de saída e `notes` são opcionais. |

- Nomes e descrições exigem conteúdo. A unicidade de categoria considera proprietário, tipo e `lower(btrim(name))`. Arquivar conserva o nome e os vínculos. A categoria permanece referenciável, permitindo quitar contas antigas.
- As FKs compostas de categoria conferem proprietário, identificador e tipo. Em contas, `category_kind` é gerado como `expense`. Uma categoria referenciada não pode ser apagada nem mudar de tipo.
- A FK do pagamento compara proprietário, conta, centavos e `category_key`. Esta coluna gerada traduz categoria ausente para o UUID zero, proibido como ID de categoria. Assim uma categoria nula nunca desativa a verificação do valor e do proprietário. Apenas `bill_id` nulo identifica uma movimentação avulsa.
- A FK com `RESTRICT` bloqueia excluir a conta paga ou alterar seu valor ou categoria antes de desfazer. Descrição, vencimento e notas continuam editáveis. A descrição da saída é uma cópia no momento do pagamento. Observações da conta permanecem nela. A exclusão de usuários com registros financeiros também é restrita.
- As PKs e chaves únicas compostas dão suporte às referências. O índice único parcial em `transactions(bill_id)` cobre só pagamentos. Os demais índices atendem movimentações por proprietário e data, por proprietário/categoria/data e contas por proprietário/vencimento ou proprietário/categoria. Índices por categoria omitem vínculos nulos. Não há índice isolado extra de proprietário.

## Valores e períodos

Valores são `bigint` em centavos estritamente positivos. Envie centavos em strings decimais de 1 a 9223372036854775807 e leia com `amount_cents::text`, inclusive nos retornos de escritas. Use [money.ts](../src/domain/money.ts) e [finance.ts](../src/services/supabase/finance.ts) para validar, converter e transportar os dados. O sinal decorre do tipo. O resultado do período usa somente movimentações, inclusive pagamentos na data em que ocorreram. Uma conta pendente ou vencida não entra no cálculo. Sem saldo inicial e conciliação bancária, esse resultado não representa o saldo real de uma conta bancária.

Exemplo de consulta parametrizada sob RLS com limite final exclusivo. A soma de `bigint` usa `numeric`. Transporte todo total como texto decimal assinado e converta diretamente para `bigint` em JavaScript.

```sql
select coalesce(sum(case kind when 'income' then amount_cents else -amount_cents end), 0)::text
  as result_cents
from public.transactions
where user_id = (select auth.uid())
  and occurred_on >= $1::date and occurred_on < $2::date;
```

Datas financeiras são `date` finitas em formato `YYYY-MM-DD`. Mantenha-as como datas civis, sem converter meia-noite UTC em horário local. A data do negócio é `(statement_timestamp() at time zone 'America/Sao_Paulo')::date`. Para uma semana, use `date_trunc('week', dia::timestamp)::date` como segunda-feira inicial e some sete dias para obter a próxima segunda exclusiva. Isso inclui domingo inteiro.

## Acesso e pagamentos

RLS está ativa nas três tabelas públicas e no histórico privado. Nas públicas, cada operação tem sua própria política para `authenticated`. Leituras e exclusões verificam o dono, inserções verificam a nova linha e atualizações verificam as duas versões. As políticas de escrita de movimentações ainda exigem `bill_id is null`. Uma atualização ou exclusão filtrada por RLS pode afetar zero linhas.

Os privilégios preexistentes de `PUBLIC`, `anon`, `authenticated` e `service_role` são revogados nos objetos da aplicação. Somente `authenticated` recebe leitura, exclusão e escrita nas colunas de negócio permitidas. Não pode informar IDs primários, proprietário, auditoria ou vínculo de pagamento. A view é somente para leitura. Esses privilégios são explícitos mesmo com a concessão automática da Data API desativada.

A view `public.bill_statuses` usa `security_invoker` e retorna `bill_id`, `user_id`, `payment_id`, `paid_on` e `status`. O estado é calculado em cada consulta, sem coluna de controle ou rotina agendada.

| Condição em ordem de prioridade | Estado |
| --- | --- |
| Existe a saída vinculada | `paid` — paga |
| Sem saída e vencimento anterior ao dia de negócio | `overdue` — vencida |
| Demais situações, inclusive sem vencimento ou vencendo hoje | `pending` — pendente |

### Pagamento e desfazimento

| RPC pública | Resultado JSONB |
| --- | --- |
| `pay_bill(p_bill_id uuid, p_paid_on text, p_idempotency_key uuid, p_expected_revision bigint)` | `paid` cria a saída integral. `replayed` identifica exatamente a mesma saída ativa. |
| `undo_bill_payment(p_bill_id uuid, p_payment_id uuid, p_expected_revision bigint)` | `undone` remove apenas o pagamento atual pelo ID, marca seu histórico e devolve os dados removidos. |

Ambas devolvem `status`, `bill_id`, `payment_id`, `paid_on`, `amount_cents` e `revision`. A data civil efetiva vem da movimentação. A revisão atual e os centavos são strings. Leia a conta com `billColumns` e use `newPaymentIntent(id, paidOn, revision)` uma única vez por intenção. Guarde o objeto antes de enviar e reutilize-o integralmente se a resposta se perder. Use `paymentIntent.parse` ao restaurá-lo. Uma nova quitação após desfazer exige outra chave e a revisão atual. O cancelamento exige o ID e a revisão atuais, inclusive em pagamentos anteriores à terceira migration.

A revisão começa em 1 inclusive para linhas existentes. O gatilho `bills_revision` soma 1 a cada UPDATE, incluindo notas, escritas sem mudança de valor e as transições feitas pelas RPCs. Não há GRANT de escrita em `revision`. Um reenvio legítimo não executa UPDATE. A view continua com as cinco colunas originais. Leia a revisão na própria conta.

As duas RPCs são `SECURITY INVOKER`. Apenas `finance_private.change_payment` é `SECURITY DEFINER`. O caminho de busca é vazio, os objetos são qualificados e a identidade vem de `auth.uid()`. O papel autenticado tem USAGE no esquema privado e EXECUTE na função interna para os wrappers. A função valida a ação, seus argumentos e o proprietário inclusive quando invocada diretamente por SQL. O histórico não tem políticas de acesso nem privilégios para os clientes. Somente `public` é exposto.

### Ordem dos bloqueios e da validação

1. Conferir identidade e argumentos. A data de pagamento exige `YYYY-MM-DD` válido e finito. O argumento é texto para recusar expressões relativas como `today`.
2. Obter `FOR UPDATE` de uma única conta filtrada por ID e dono. O CRUD da conta disputa a mesma linha. Uma conta alheia e um UUID ausente produzem a mesma resposta.
3. Para pagar, consultar `finance_private.payment_intents` pela PK de usuário e chave. Conferir conta, data e revisão **originais**. Uma chave cancelada gera conflito. Verificar a revisão atual apenas se a intenção for nova ou a operação for desfazer.
4. Ler a saída atual. Reenvio exige o mesmo ID ativo. Para um pagamento novo, exigir ausência de saída e reservar a chave por INSERT com `ON CONFLICT DO NOTHING` antes de inserir a despesa. A PK faz uma disputa entre contas diferentes esperar a confirmação da outra chave sem bloquear a outra conta. O perdedor recebe 409. No desfazimento, conferir o ID atual, marcar o histórico se houver e excluir a saída.
5. Atualizar a conta já bloqueada uma vez por transição. A transação cobre reserva, saída, cancelamento e revisão. A FK integral e o índice parcial de saída única continuam ativos.

Em `READ COMMITTED` a sessão que esperou lê o estado confirmado. Em falhas de serialização, repetir a transação inteira com os mesmos argumentos. Para a matriz de erros, o comportamento após exclusão e os testes, consulte o [contrato 01B-2](hardening-01b-2.md#contrato-e-conflitos).

### Registro futuro de uma conta já paga

Uma criação com quitação imediata precisará de uma operação atômica que crie a conta, obtenha ID e revisão e invoque a nova assinatura. O reenvio da própria criação precisará de controle de idempotência. Essa operação, parcelamento, pagamentos parciais e recorrência permanecem fora desta fase.

## Aplicação remota futura

Somente após autorização específica, em uma etapa separada.

1. Validar novamente em um banco local novo. Revisar diffs, privilégios, versão compatível, schemas da Data API e histórico de migrations do destino.
2. Confirmar o projeto, a janela de alteração, o backup e o plano de restauração. Usar credenciais administrativas apenas no ambiente protegido de implantação.
3. Em homologação, configurar o destino autorizado no CLI da equipe, simular a aplicação e conferir que as versões pendentes coincidem com o histórico do destino. Manter `finance_private` fora da API.
4. Aplicar as versões em ordem pelo fluxo de migrations aprovado, verificar o histórico e testar isolamento e pagamentos com usuários de teste em homologação. Repetir a revisão antes de promover as mesmas versões para produção. Não executar as fixtures locais em produção.
5. Se houver divergência, interromper a promoção e preparar uma migration corretiva ou seguir o plano de restauração. Não reescrever migrations já aplicadas.
