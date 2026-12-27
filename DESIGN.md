# Meu Financeiro · Dark Finance

A proposta A da Fase 03A é a referência visual definitiva. A Fase 03B promoveu a marca, a gravura, o cartão de resultado, o seletor de semana e a navegação para a aplicação autenticada. [Capturas e validação](docs/fase-03b.md).

## Hierarquia

1. O cabeçalho mostra a marca, a identidade da sessão, a visibilidade dos valores e a saída. O círculo no lugar das iniciais fictícias agora contém a ação de sair.
2. A semana civil vai de segunda a domingo. As setas avançam ou recuam sete dias. O intervalo abre um diálogo para selecionar uma data ou retornar à semana atual.
3. O resultado ocupa o maior corpo tipográfico. Os centavos têm menos destaque. As entradas e saídas aparecem separadas por um divisor, com texto, seta e cor.
4. Nova entrada recebe laranja e Nova saída usa a superfície elevada. A indisponibilidade das ações aparece em texto junto ao cadeado e nos controles desativados.
5. O anel de contas apresenta a proporção paga quando a consulta está pronta. As quantidades e os estados têm rótulos. O painel mostra até dois dias de movimentações, do mais recente ao mais antigo. O extrato reúne os dias da semana e permite filtrar os dados carregados.
6. Início, Extrato e Contas ficam na parte inferior. A página ativa usa `aria-current`, cor e traço reforçado. No desktop, a barra tem formato de cápsula e a seleção ganha fundo.

## Tokens e uso

[Índice do tema](src/index.css) contém as variáveis CSS, o mapeamento `@theme inline` do Tailwind e os estilos compartilhados. [Estilos financeiros](src/finance.css) usam a camada de componentes. Preserve os nomes semânticos do shadcn/ui ao estender o tema. A autenticação usa o Card do projeto.

| Papel | Token | Cor |
| --- | --- | --- |
| Fundo e barra do navegador | `--background` | `#151516` |
| Cards e diálogos | `--card`, `--popover` | `#212123` |
| Resumo e acesso | `--statement` | `#262527` |
| Superfície elevada | `--secondary`, `--muted` | `#303033` |
| Texto principal e auxiliar | `--foreground`, `--muted-foreground` | `#f8f7f5`, `#b0afb4` |
| Ação e texto sobre a ação | `--primary`, `--primary-foreground` | `#ff783d`, `#21160f` |
| Links, foco e pendências | `--highlight`, `--ring` | `#ff925e` |
| Entrada e conta paga | `--income` | `#65d9a7` |
| Saída e erro | `--expense`, `--destructive` | `#ff9188` |
| Divisor e contorno dos campos | `--border`, `--input` | `#ffffff18`, `#828288` |

A marca e a gravura são SVGs locais decorativos. Reserve a gravura para o resumo e os formulários de acesso. Reduza sua opacidade quando o valor precisar de mais espaço. Os ícones de categoria podem usar as cores da proposta A. O tipo de lançamento e o estado da conta devem continuar legíveis sem os ícones.

| Escala | Aplicação |
| --- | --- |
| Tipografia | Pilha nativa do sistema e Segoe UI, base 1rem com entrelinha 1,4. Legendas de 0,8125rem, apoio de 0,875rem, controles de 0,9375rem. Títulos de 1,25rem a 1,5rem com peso 650. Resultado de 2,125rem a 2,875rem com peso 600 e números tabulares. |
| Espaços | Unidade Tailwind de 0,25rem. Intervalos habituais de 8, 12, 16, 20 e 24 px. Margem lateral fluida de 16 a 26 px, reduzida a 14 px até 370 px. |
| Forma | Contornos de 1 px. `--radius` de 12 px, `--radius-action` de 15 px, `--radius-panel` de 20 px e `--radius-statement` de 23 px. `--shadow-dock` de 0 8px 28px #0002 no desktop. |
| Interação | `--touch` de 2,75rem, ações de 50 px, foco de 3 px com afastamento de 2 px. `--hover` de 0,88 apenas com cursor preciso. `--pressed` de 0,97 no toque. Ações financeiras desativadas usam opacidade 0,86. |
| Movimento | `--press` de 130 ms, `--enter` de 220 ms e `--curve` igual a cubic-bezier(0.23, 1, 0.32, 1). Animar apenas opacidade e transformação. A preferência por movimento reduzido elimina a escala e zera as durações. |

## Adaptação a telas e acessibilidade

- Até 899 px, o conteúdo fica em uma coluna de até 660 px. A partir de 900 px, o painel de até 1120 px coloca o resumo à esquerda e as movimentações à direita. As páginas de detalhe mantêm uma coluna.
- O shell usa `100dvh` e mantém o rodapé fora da área rolável. A orientação horizontal compacta a navegação. As margens consideram os quatro recuos seguros. O diálogo tem rolagem independente e foco nativo.
- A autenticação rola com o documento. O viewport permite zoom e pede redimensionamento com o teclado. Campos têm pelo menos 16 px e indicam o tipo de teclado e preenchimento automático. Texto ampliado e valores longos podem empilhar colunas.
- Erros usam `role="alert"`, progresso usa `role="status"` e campos inválidos apontam para sua mensagem. A máscara substitui os valores também na árvore de acessibilidade.

## Dados e estados

O shell recebe a sessão e conserva apenas preferências de apresentação durante a navegação. A troca de identidade desmonta a área privada. Os componentes consomem [WeeklyView](src/features/finance/weekly-view.ts) sem conhecer o cliente Supabase.

| Estado | Apresentação |
| --- | --- |
| `unavailable` | Estado atual da integração. Traços para valores desconhecidos e texto de indisponibilidade. |
| `loading` | Texto de carregamento enquanto se aguarda uma leitura. |
| `error` | Mensagem de falha e nova tentativa vinculada ao callback fornecido. |
| `ready` | Dados completos da semana. Um conjunto vazio permite informar ausência de registros e resultado zero. |

O resultado soma entradas realizadas e subtrai saídas realizadas. Uma conta paga já representada por uma saída é contada apenas nessa movimentação. O saldo pendente aparece em Contas. A origem deve entregar centavos de linha como `AmountText` validado e datas civis ISO. O cálculo usa `readAmount` e `sumCents` em bigint. Formatar em BRL e pt-BR somente na exibição, preservando sinal e centavos. O início da semana usa America/Sao_Paulo. A aritmética de datas civis mantém o dia informado pelo banco.
