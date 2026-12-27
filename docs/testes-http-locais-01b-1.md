# Meu Financeiro · Testes HTTP locais e auditoria 01B-1

**Parecer em 24/12/2026 — AJUSTES NECESSÁRIOS ANTES DA IMPLANTAÇÃO**

O risco prioritário é recriar um pagamento desfeito por reenvio de uma requisição antiga. A leitura monetária padrão do SDK também perdeu centavos em valores aceitos pelo banco. O isolamento entre os dois usuários foi preservado em todos os cenários executados.

## Como reproduzir

Use a raiz do projeto, Node.js 24, dependências instaladas, Docker local e Supabase CLI 3.8.0. O volume local desta execução já continha as duas migrations. Verifique o contexto, a propriedade do volume e a disponibilidade de 57320, 57321 e 57322. Se o projeto estiver ativo, confira os serviços antes de iniciar ou parar qualquer contêiner. O Docker publicado no host pode escutar em outras interfaces. Use uma máquina de desenvolvimento com portas protegidas.

Em PowerShell, com o CLI disponível no PATH ou no cache npm, execute os comandos abaixo. A inicialização reduzida da Fase 01A exclui Kong e PostgREST, ambos necessários aqui. Não execute o comando de status separado do pipe. Ele contém credenciais locais.

```powershell
docker context show
docker ps -a --filter label=com.supabase.cli.project=meu_financeiro_01a
$env:SUPABASE_TELEMETRY_DISABLED = '1'
$env:SUPABASE_STACK = 'meu_financeiro_01a'
npx.cmd --offline --yes supabase@3.8.0 start -x realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor *> $null
if ($LASTEXITCODE) { throw 'Falha ao iniciar a instância local' }
npx.cmd --offline --yes supabase@3.8.0 status -o json 2>$null | node supabase/tests/http-local.mjs
if ($LASTEXITCODE) { throw 'Falha na suíte HTTP ou na limpeza' }
```

Se o binário estiver no PATH, pode substituir `npx.cmd --offline --yes supabase@3.8.0` por `supabase` da mesma versão. Nesta auditoria foi usado diretamente o binário em cache. Não são necessários arquivos de ambiente nem vínculo com um projeto hospedado. A suíte roda separadamente do Vitest.

Para repetir os demais controles durante a mesma sessão local e encerrar somente a instância iniciada para o teste, use

```powershell
npx.cmd --offline --yes supabase@3.8.0 test db
node supabase/tests/concurrency.mjs
npx.cmd --offline --yes supabase@3.8.0 db lint --schema public,finance_private --fail-on warning
npm.cmd run lint
npm.cmd test
npm.cmd run build
npx.cmd --offline --yes supabase@3.8.0 stop --project-id meu_financeiro_01a
```

O [teste HTTP](../supabase/tests/http-local.mjs) recusa Docker remoto, confere rótulos e portas dos contêineres, exige a URL fixa `http://127.0.0.1:57321` e recusa redirecionamentos. A chave administrativa é usada somente por `auth.admin.createUser`. Cada usuário entra por senha gerada em memória, recebe sessão com JWT e confirma a identidade por `auth.getUser()`. A autorização é exercitada pelo cliente anon sem sessão e pelos dois clientes autenticados via `@supabase/supabase-js` 2.121.0.

O gancho de encerramento usa PostgreSQL no contêiner exclusivo, pois `service_role` não recebeu DELETE nas tabelas. Remove somente as fixtures dos dois UUIDs gerados, incluindo os eventos de cadastro e login desses IDs, e exige contagem residual zero. Interrupção forçada do processo pode impedir o gancho. Na execução final, também conferi separadamente as três tabelas financeiras, usuários, identidades, sessões, refresh tokens e eventos de Auth. Todas as oito contagens voltaram ao zero inicial. A instância foi parada com preservação do volume.

## Resultados da execução final

| Validação | Resultado |
| --- | --- |
| pgTAP | 104/104 em três arquivos, com 29, 37 e 38 testes |
| Concorrência PostgreSQL | 4/4 com duas sessões e espera observada por `pg_blocking_pids` |
| HTTP com Auth e PostgREST | 23/23, sem pulos ou cancelamentos |
| Vitest | 5/5 em dois arquivos |
| Total sem contar repetições de desenvolvimento | **136/136** |
| Lint SQL | Sem avisos ou erros nos dois esquemas |
| ESLint | Aprovado com limite de zero avisos |
| TypeScript e build | `tsc -b` e Vite de produção aprovados |

Os testes de caracterização reproduzem a implementação atual, inclusive os problemas abaixo. Um teste verde nesses casos significa que o comportamento foi observado. Depois de uma correção autorizada, atualize as expectativas correspondentes.

## Achados por severidade

As linhas referem-se a [20261224143000_financial_model.sql](../supabase/migrations/20261224143000_financial_model.sql) (modelo), [20261224143100_bill_payments.sql](../supabase/migrations/20261224143100_bill_payments.sql) (pagamentos) e [http-local.mjs](../supabase/tests/http-local.mjs) (HTTP).

### P0 — Crítico

Nenhum achado crítico no escopo local. Não foi observado acesso cruzado, alteração de proprietário ou manipulação direta de pagamentos.

### P1 — Alto · Reenvio de pagamento após desfazer

**Pagamentos, linhas 22–48 e 57–63. HTTP, linhas 303–312.** Paguei 4.321 centavos, desfiz, alterei para 9.000 e repeti os mesmos argumentos da primeira chamada. A RPC criou outro UUID e uma saída de 9.000 centavos. O bloqueio e o índice único protegem o pagamento atual. O DELETE remove a informação necessária para reconhecer um pedido antigo.

**Impacto.** Um reenvio atrasado pode reverter a decisão de desfazer e contabilizar uma despesa de valor diferente. É um lançamento interno. Não houve transferência bancária. A documentação da Fase 01A prevê que pagar após desfazer inicia outro ciclo, mas a assinatura não distingue intenção nova de repetição.

**Recomendação.** Em alteração futura, usar identificador de requisição único por usuário e conservar o resultado ou cancelamento mesmo após desfazer. Validar conta, data e versão esperada sob o bloqueio. Recusar reutilização conflitante e exigir chave nova para uma nova quitação. Testar perda de resposta e reenvio após desfazer, com e sem edição intermediária. Até lá, evitar repetição automática de pagamentos com resultado incerto.

### P2 — Médio · Perda silenciosa na conversão para JavaScript

**Modelo, linhas 42, 60 e 99–107. HTTP, linhas 49–59 e 324–350.** Os dois campos são `bigint` positivos. Em ambas as tabelas o JSON bruto trouxe os dígitos corretos como número sem aspas. O SDK usa `JSON.parse` em `node_modules/@supabase/postgrest-js/src/PostgrestBuilder.ts:401`. A projeção de texto preservou os valores até o máximo de int64.

| Centavos enviados como texto | Número interpretado pelo SDK | Projeção de texto |
| --- | --- | --- |
| 9007199254740991 | 9007199254740991 | 9007199254740991 |
| 9007199254740993 | 9007199254740992 | 9007199254740993 |
| 9223372036854775807 | 9223372036854776000 (exibição JS) | 9223372036854775807 |

**Impacto.** Uma leitura seguida de gravação pode alterar centavos. Mesmo dois lançamentos seguros, 9007199254740991 e 2, somaram 9007199254740992 com `number` e 9007199254740993 com `bigint`. São valores extremos para finanças pessoais. O frontend ainda não consome essas tabelas. O teste SQL com dois máximos de int64 retornou `numeric` exato, 18446744073709551614. Veja [limite inteiro seguro em JavaScript](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/MAX_SAFE_INTEGER) e [agregações do PostgreSQL](https://www.postgresql.org/docs/17/functions-aggregate.html).

**Recomendação sem mudar o armazenamento.** Especificar texto decimal para todas as entradas e saídas monetárias, inclusive retornos de INSERT/UPDATE. Validar inteiros positivos de 1 a 9223372036854775807 antes da escrita. Selecionar explicitamente `.select('id,amount_cents::text')` ou um alias como `exact:amount_cents::text`, testado nesta suíte. Receber `string` em TypeScript e converter diretamente para `bigint` no domínio. Devolver totais assinados como `sum(...)::text`, sem limitar a soma a int64. Usar `toString()` para serializar. Converter um `number` já arredondado para texto ou `BigInt` não recupera os dígitos. A projeção explícita é uma convenção do consumidor. Para impor o contrato a todos os clientes, planejar uma superfície de leitura que devolva texto e rever o acesso numérico direto. Um teto por linha isolado não resolve os totais.

### P2 — Médio · Data diferente ignorada na repetição

**Pagamentos, linhas 18–20 e 37–41. HTTP, linhas 244–259.** Repetir com 12/01/2026 ou enviar 13/01/2026 devolveu o mesmo UUID, uma única saída e a data de 12/01. Está de acordo com o contrato documentado da Fase 01A.

**Impacto.** O UUID de sucesso sozinho permite ao consumidor interpretar a segunda data como aceita e apresentar incorretamente o período da despesa. **Recomendação.** Manter a repetição idêntica e sinalizar conflito em data divergente ou devolver explicitamente a data efetiva e indicar reutilização. Para corrigir a data, exigir desfazimento e nova intenção de pagamento.

### P3 — Baixo · Validação inconsistente de data não finita

**Modelo, linha 61. Pagamentos, linhas 18–20 e 37–46. HTTP, linhas 314–322.** `infinity` falhou com `23514` na primeira chamada, sem saída parcial. Com pagamento existente a mesma entrada devolveu o UUID atual, preservando a data original. **Impacto.** O consumidor recebe sucesso para uma data inválida em função do estado da conta. **Recomendação.** Verificar `isfinite(p_paid_on)` para a operação de pagamento antes do retorno antecipado e manter a constraint.

### P3 — Baixo · Ausência de conta tratada como falha do servidor

**Pagamentos, linhas 23–28, 57–71. HTTP, linhas 221–233.** As duas RPCs devolveram HTTP 500, `P0002` e a mesma mensagem para conta alheia e UUID inexistente. O pagamento alheio ficou intacto. **Impacto.** Monitoramento pode registrar falha de infraestrutura e consumidores podem tentar repetir uma operação sem motivo. **Recomendação.** Mapear os dois casos para a mesma resposta 404 sem indicar existência, por exemplo com [SQLSTATE específico do PostgREST](https://docs.postgrest.org/en/stable/references/errors.html). Até lá, tratar `P0002` como resultado definitivo.

## Controles confirmados

- **Integridade e índices.** Modelo, linhas 22–91. As 22 constraints estavam validadas e os 11 índices prontos e válidos. As FKs compostas conferem dono, tipo e categoria. A chave gerada trata categoria nula com UUID zero reservado. A FK de pagamento exige valor integral e mesma categoria. A saída vinculada só pode ser despesa. O índice único parcial impede duas saídas ativas por conta. Há índices por proprietário, datas e categorias. Os gatilhos preservam a criação e atualizam a modificação.
- **Privilégios e RLS.** Modelo, linhas 93–135 e 147–148. As três tabelas têm RLS e quatro políticas cada. `anon` e `authenticated` não possuem BYPASSRLS. Nenhum privilégio de dados para `anon` ou `service_role` nos quatro objetos. `authenticated` lê as três tabelas e pode excluir conforme RLS. INSERT e UPDATE limitam-se às colunas de negócio. ID, proprietário, auditoria, geradas e vínculo de pagamento ficam fora da lista. Não há TRUNCATE, TRIGGER, REFERENCES ou CREATE nos esquemas da aplicação para os dois papéis clientes. As tentativas de forjar ou transferir dono falharam com `42501`. FKs cruzadas falharam com `23503`. Escritas contra linhas alheias afetaram zero linhas.
- **View.** Modelo, linhas 137–148. O catálogo confirmou `security_invoker=true`. A view pertence a `postgres`, mas aplica as [permissões e políticas do invocador](https://www.postgresql.org/docs/17/sql-createview.html) de ambas as tabelas. O JOIN compara conta e dono. Somente SELECT para `authenticated`. Cada usuário viu sua própria conta. Consultas com o ID da conta paga ou do pagamento de outra pessoa devolveram listas vazias. Sem sessão houve recusa.
- **Funções.** Modelo, linhas 1–20. Pagamentos, linhas 3–76. O gatilho e as duas RPCs são invoker. Só `change_payment` é definer, de propriedade de `postgres` com BYPASSRLS. A proteção depende dos filtros explícitos por `auth.uid()`, da verificação de identidade e dos objetos qualificados. As quatro funções têm caminho de busca vazio, SQL estático e nenhuma [execução herdada de PUBLIC](https://www.postgresql.org/docs/17/sql-createfunction.html). O gatilho não é executável pelos clientes. `authenticated` pode executar as RPCs e, por SQL, a função interna via USAGE e EXECUTE. Isso é necessário aos wrappers atuais. A função interna aplica as mesmas verificações. Em `supabase/config.toml:7` e no PostgREST ativo, somente `public` estava exposto. As tentativas HTTP de chamar as duas funções privadas deram `PGRST202` em public e `PGRST106` no esquema privado. Manter a exclusão do esquema e avaliar um proprietário de privilégios mínimos na próxima revisão.
- **Pagamentos.** Pagamentos, linhas 22–48. O bloqueio FOR UPDATE da conta precede consulta, inserção e remoção. Duas sessões confirmaram pagamento simultâneo, desfazimento simultâneo, pagamento seguido de desfazimento e edição seguida de pagamento. O desfazimento exige o UUID exato. Repetição ou desfazimento antigo devolveu nulo e preservou o novo pagamento. Valor, troca ou remoção da categoria e exclusão da conta paga falharam com `23503`. Alterar descrição, notas ou vencimento foi permitido e a saída conservou sua descrição. INSERT direto com vínculo ou tentativa de desvincular falhou com `42501`. UPDATE e DELETE da saída afetaram zero linhas e a releitura confirmou a integridade.

## Limites e preservação

Inspeção integral dos dois arquivos e conferência do catálogo no PostgreSQL 17.12 local já migrado. O histórico das duas versões coincidiu com os arquivos após normalizar espaços e terminadores. Os hashes dos arquivos permaneceram iguais antes e depois. Não houve reconstrução de um banco vazio, teste de carga, simulação de falha real de rede ou avaliação de configurações remotas. O reenvio foi simulado repetindo os argumentos HTTP. Os quatro testes concorrentes usam SQL, enquanto os testes HTTP são sequenciais. A autorização HTTP foi verificada com a chave anon e dois usuários comuns, sem testar provedores externos de identidade.

Nenhuma migration, regra monetária, configuração ou fonte do frontend foi alterada. Nenhuma conexão ao Supabase hospedado, vínculo, envio de migrations, operação de publicação ou alteração do índice Git foi realizada. O parecer depende de resolver ou aceitar explicitamente os riscos identificados e repetir a validação local. Qualquer ação remota exige autorização separada.
