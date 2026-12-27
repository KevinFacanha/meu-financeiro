begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(39);

insert into auth.users (id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.categories (id, user_id, kind, name) values
  ('10000000-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'expense', 'Casa'),
  ('10000000-0000-0000-0000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'income', 'Salário'),
  ('10000000-0000-0000-0000-000000000003', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'expense', 'Casa');
insert into public.bills (id, user_id, description, amount_cents, category_id, due_on) values
  ('20000000-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Luz', 4521,
   '10000000-0000-0000-0000-000000000001', (statement_timestamp() at time zone 'America/Sao_Paulo')::date - 1),
  ('20000000-0000-0000-0000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Água', 700, null, null);

set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local timezone = 'Pacific/Kiritimati';
select is((select status from public.bill_statuses), 'overdue', 'Vencida sem pagamento');
select throws_ok($$select public.pay_bill('20000000-0000-0000-0000-000000000002', current_date::text, gen_random_uuid(), 1)$$,
  'PT404', 'Bill not found', 'Não paga conta alheia');
select throws_ok($$select public.pay_bill('20000000-0000-0000-0000-000000000001', null, gen_random_uuid(), 1)$$,
  'PT400', null, 'Pagamento exige data');
select throws_ok($$select public.pay_bill('20000000-0000-0000-0000-000000000001', 'infinity', gen_random_uuid(), 1)$$,
  'PT400', null, 'Data inválida falha antes da inserção');
select is((select count(*) from public.transactions), 0::bigint, 'Falha não deixa efeito parcial');
select throws_ok($$insert into public.transactions (description, amount_cents, kind, occurred_on, bill_id)
  values ('Luz',4521,'expense',current_date,'20000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'Sem INSERT direto de pagamento');

create temporary table receipt as
  select (public.pay_bill('20000000-0000-0000-0000-000000000001', '2026-02-01', '30000000-0000-4000-8000-000000000001', 1)->>'payment_id')::uuid as id;
select is((select status from public.bill_statuses), 'paid', 'Pagamento prevalece sobre vencimento');
select is((select payment_id from public.bill_statuses), (select id from receipt), 'RPC retorna o pagamento');
select throws_ok($$select public.pay_bill('20000000-0000-0000-0000-000000000001', '2026-02-02', '30000000-0000-4000-8000-000000000001', 1)$$,
  'PT409', null, 'Repetição com data diferente falha');
select is((public.pay_bill('20000000-0000-0000-0000-000000000001', '2026-02-01', '30000000-0000-4000-8000-000000000001', 1)->>'payment_id')::uuid,
  (select id from receipt), 'Repetir devolve o mesmo ID');
select is((select count(*) from public.transactions), 1::bigint, 'Uma única saída');
select ok((select t.kind = 'expense' and t.amount_cents = b.amount_cents
  and t.category_id = b.category_id and t.description = b.description and t.user_id = b.user_id
  from public.transactions t join public.bills b on b.id = t.bill_id), 'Pagamento integral da mesma categoria e dono');
select is((select paid_on from public.bill_statuses), '2026-02-01'::date, 'Data civil preservada inclusive no retry');
update public.transactions set amount_cents = 3, notes = 'Alterada';
delete from public.transactions;
select ok((select amount_cents = 4521 and notes is null from public.transactions),
  'RLS filtra UPDATE e DELETE diretos');
select throws_ok('update public.transactions set bill_id = null', '42501', null, 'Sem desvinculação direta');
select throws_ok('update public.bills set amount_cents = 4522', '23503', null, 'Não altera valor pago');
select throws_ok('update public.bills set category_id = null', '23503', null, 'Não retira categoria paga');
select throws_ok('delete from public.bills', '23503', null, 'Não apaga conta paga');
select throws_ok('select public.undo_bill_payment((select id from public.bills),null,2)',
  'PT400', null, 'Desfazer exige o ID do pagamento');

set local role authenticated;
set local request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
select is((select count(*) from public.transactions), 0::bigint, 'Pagamento privado');
select throws_ok($$select public.undo_bill_payment('20000000-0000-0000-0000-000000000001', (select id from receipt), 2)$$, 'PT404', 'Bill not found', 'Não desfaz conta de outro usuário');
select throws_ok($$select public.undo_bill_payment('20000000-0000-0000-0000-000000000002', (select id from receipt), 1)$$,
  'PT409', null, 'Não desfaz pagamento de outra conta');

-- Exercita as constraints independentemente dos privilégios da Data API.
reset role;
select throws_ok($$insert into public.transactions(user_id,description,amount_cents,kind,occurred_on,bill_id,category_id)
  select user_id,description,amount_cents,kind,occurred_on,bill_id,category_id from public.transactions
  where id = (select id from receipt)$$, '23505', null, 'Índice impede pagamento duplicado');
select throws_ok($$insert into public.transactions(user_id,description,amount_cents,kind,occurred_on,bill_id)
  values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','A',700,'income',current_date,'20000000-0000-0000-0000-000000000002')$$,
  '23514', null, 'CHECK impede entrada vinculada');
select throws_ok($$insert into public.transactions(user_id,description,amount_cents,kind,occurred_on,bill_id)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A',700,'expense',current_date,'20000000-0000-0000-0000-000000000002')$$,
  '23503', null, 'FK impede vínculo entre usuários mesmo sem categoria');
select throws_ok($$insert into public.transactions(user_id,description,amount_cents,kind,occurred_on,bill_id)
  values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','A',699,'expense',current_date,'20000000-0000-0000-0000-000000000002')$$,
  '23503', null, 'FK impede pagamento parcial');
set local role authenticated;
set local request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
select ok(public.pay_bill('20000000-0000-0000-0000-000000000002', '2026-02-01', '30000000-0000-4000-8000-000000000001', 1) is not null,
  'Pagamento sem categoria e vencimento');
select throws_ok($$update public.bills set category_id = '10000000-0000-0000-0000-000000000003'$$,
  '23503', null, 'Não adiciona categoria a conta já paga');

set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select is((public.undo_bill_payment('20000000-0000-0000-0000-000000000001', (select id from receipt), 2)->>'payment_id')::uuid,
  (select id from receipt), 'Desfaz e retorna o ID excluído');
select throws_ok($$select public.undo_bill_payment('20000000-0000-0000-0000-000000000001', (select id from receipt), 3)$$,
  'PT409', null, 'Repetir desfazimento é inócuo');
select is((select status from public.bill_statuses), 'overdue', 'Retorna a vencida');
select is((select count(*) from public.transactions), 0::bigint, 'Saída removida');
update public.bills set amount_cents = 99, category_id = null, due_on = null;
select is((select status from public.bill_statuses), 'pending', 'Sem vencimento após edição');
select isnt((public.pay_bill('20000000-0000-0000-0000-000000000001','2026-02-03',gen_random_uuid(),4)->>'payment_id')::uuid,
  (select id from receipt), 'Novo pagamento com outro ID');
select throws_ok($$select public.undo_bill_payment('20000000-0000-0000-0000-000000000001', (select id from receipt), 5)$$,
  'PT409', null, 'Retry antigo não desfaz o novo pagamento');
select is((select amount_cents from public.transactions), 99::bigint, 'Novo pagamento usa o valor atualizado');
select ok(public.undo_bill_payment('20000000-0000-0000-0000-000000000001',
  (select payment_id from public.bill_statuses), 5) is not null, 'Desfaz novo pagamento');
delete from public.bills;
select is((select count(*) from public.bill_statuses), 0::bigint, 'Exclusão após desfazer');
set local role authenticated;
set local request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
select is((select status from public.bill_statuses), 'paid', 'Pagamento do segundo usuário intacto');

select * from finish();
rollback;
