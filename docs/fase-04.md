# Fase 04 · Movimentações semanais

## Retomada

O workspace já continha a leitura paginada por usuário e semana, os editores de movimentações e categorias, o resumo e a busca com filtros. Foram reaproveitados o controle de sessão, as projeções de centavos em texto, as somas em `bigint` e os componentes Dark Finance. O valor inicial da data foi corrigido no editor. Novos lançamentos sugerem hoje na semana atual ou a segunda-feira da semana escolhida. Edições abrem na data do registro.

## Validação local

| Verificação | Resultado |
| --- | --- |
| TypeScript, ESLint e build Vite de produção | Aprovados |
| Vitest | 68 testes em 6 arquivos |
| HTTP financeiro | 28 testes aprovados, incluindo isolamento entre usuários, precisão de centavos e bloqueio de alterações diretas em saídas de pagamentos |
| HTTP de autenticação | 8 testes aprovados com Auth e Mailpit |
| Chromium sobre o build de produção | Fluxo completo a 390 × 844 com emulação móvel e a 1366 × 960 |

Nos dois tamanhos, o teste entrou com uma conta local, escolheu a semana anterior, cadastrou uma entrada e uma saída, editou o valor da saída e conferiu o saldo. A entrada de R$ 90.071.992.547.409,93 e a saída editada de R$ 11,01 resultaram em R$ 90.071.992.547.398,92. O formulário recusou três casas decimais. A exclusão permitiu cancelar antes de confirmar. O painel voltou a zero após excluir os dois registros.

O fluxo também criou, renomeou e arquivou uma categoria. O filtro da categoria arquivada recuperou a saída original e o formulário de nova saída ofereceu somente categorias ativas. A busca por “pao” encontrou “Pão integral”. A inspeção das capturas e das larguras confirmou que o formulário, o extrato e o painel couberam nas duas larguras testadas.

| Captura | Mobile | Desktop |
| --- | --- | --- |
| Formulário | [390 px](capturas/fase04-formulario-390.png) | [1366 px](capturas/fase04-formulario-1366.png) |
| Extrato filtrado | [390 px](capturas/fase04-extrato-390.png) | [1366 px](capturas/fase04-extrato-1366.png) |
| Painel | [390 px](capturas/fase04-painel-390.png) | [1366 px](capturas/fase04-painel-1366.png) |

Os testes usaram exclusivamente o Supabase local. A limpeza das contas temporárias do navegador foi conferida no banco. Teclado virtual, gestos e áreas seguras em aparelhos físicos iOS e Android permanecem sem validação.
