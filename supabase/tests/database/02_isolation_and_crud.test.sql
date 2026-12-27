begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(37);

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
set local request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
insert into public.transactions (description, kind, amount_cents, occurred_on)
  values ('Privada', 'income', 222, '2026-01-01');

set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select is((select count(*) from public.categories), 2::bigint, 'Lê só as próprias categorias');
select is((select count(*) from public.bills), 1::bigint, 'Lê só a própria conta');
select is((select count(*) from public.bill_statuses), 1::bigint, 'View respeita RLS');
select is((select count(*) from public.transactions), 0::bigint, 'Não lê movimentação alheia');
select throws_ok($$insert into public.categories(user_id, name, kind)
  values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Intrusa','income')$$, '42501', null, 'Não forja proprietário');
select throws_ok($$update public.bills set user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'$$,
  '42501', null, 'Não transfere conta');
select throws_ok('update public.categories set created_at = now()', '42501', null, 'Não altera auditoria');

update public.categories set name = 'Outra' where user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
delete from public.categories where user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
update public.bills set amount_cents = 1 where id = '20000000-0000-0000-0000-000000000002';
delete from public.bills where id = '20000000-0000-0000-0000-000000000002';
update public.transactions set amount_cents = 1;
delete from public.transactions;
set local role authenticated;
set local request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
select is((select name from public.categories), 'Casa', 'UPDATE e DELETE cruzados sem efeito em categoria');
select is((select amount_cents from public.bills), 700::bigint, 'Conta alheia intacta');
select is((select amount_cents from public.transactions), 222::bigint, 'Movimentação alheia intacta');

set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select throws_ok($$insert into public.categories(name,kind) values (' cAsA ','expense')$$,
  '23505', null, 'Nome duplicado após normalização');
select throws_ok($$insert into public.categories(name,kind) values (' ','expense')$$,
  '23514', null, 'Nome vazio');
select throws_ok($$insert into public.categories(name,kind) values ('Teste','other')$$,
  '23514', null, 'Tipo de categoria inválido');
insert into public.categories (name, kind) values ('Casa','income');
select is((select count(*) from public.categories where name = 'Casa'), 2::bigint, 'Mesmo nome em outro tipo');
update public.categories set is_active = false where name = 'Casa' and kind = 'income';
select ok((select not is_active and updated_at > created_at from public.categories
  where name = 'Casa' and kind = 'income'), 'Arquivamento atualiza auditoria');
delete from public.categories where not is_active;
select is((select count(*) from public.categories), 2::bigint, 'Exclui categoria sem uso');

select throws_ok($$insert into public.bills(description,amount_cents) values ('A',0)$$,
  '23514', null, 'Conta zerada');
select throws_ok($$insert into public.bills(description,amount_cents) values ('A',-10)$$,
  '23514', null, 'Conta negativa');
select throws_ok($$insert into public.bills(description,amount_cents,category_id)
  values ('A',1,'10000000-0000-0000-0000-000000000002')$$, '23503', null, 'Conta com categoria de entrada');
select throws_ok($$update public.bills set category_id = '10000000-0000-0000-0000-000000000003'$$,
  '23503', null, 'Conta com categoria alheia');
select throws_ok($$delete from public.categories where kind = 'expense'$$, '23503', null, 'Categoria em uso');
select throws_ok($$update public.categories set kind = 'income' where name = 'Casa'$$,
  '23503', null, 'Não muda tipo em uso');
insert into public.bills (description, amount_cents) values ('Aluguel', 100000);
select is((select status from public.bill_statuses where status = 'pending'), 'pending', 'Sem data é pendente');
update public.bills set amount_cents = 110000, due_on = (statement_timestamp() at time zone 'America/Sao_Paulo')::date
  where description = 'Aluguel';
select ok((select amount_cents = 110000 and updated_at > created_at from public.bills
  where description = 'Aluguel'), 'Edita conta pendente');
select is((select status from public.bill_statuses where bill_id =
  (select id from public.bills where description = 'Aluguel')), 'pending', 'Vence hoje em São Paulo');
delete from public.bills where description = 'Aluguel';
select is((select count(*) from public.bills), 1::bigint, 'Exclui conta pendente');

select throws_ok($$insert into public.transactions(description,amount_cents,kind,occurred_on)
  values ('A',0,'expense',current_date)$$, '23514', null, 'Movimentação zerada');
select throws_ok($$insert into public.transactions(description,amount_cents,kind,occurred_on)
  values ('A',-1,'expense',current_date)$$, '23514', null, 'Movimentação negativa');
select throws_ok($$insert into public.transactions(description,amount_cents,kind,occurred_on)
  values ('A',1,'other',current_date)$$, '23514', null, 'Tipo inválido');
select throws_ok($$insert into public.transactions(description,amount_cents,kind,occurred_on)
  values ('A',1,'income',null)$$, '23502', null, 'Data obrigatória');
select throws_ok($$insert into public.transactions(description,amount_cents,kind,occurred_on,category_id)
  values ('A',1,'income',current_date,'10000000-0000-0000-0000-000000000001')$$,
  '23503', null, 'Entrada com categoria de saída');
select throws_ok($$insert into public.transactions(description,amount_cents,kind,occurred_on,category_id)
  values ('A',1,'expense',current_date,'10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'Movimentação com categoria alheia');
insert into public.transactions(description,amount_cents,kind,occurred_on,category_id) values
  ('Receita',4294967299,'income','2026-01-01','10000000-0000-0000-0000-000000000002'),
  ('Café',99,'expense','2026-01-01',null);
select is((select sum(case kind when 'income' then amount_cents else -amount_cents end)
  from public.transactions where occurred_on = '2026-01-01'), 4294967200::numeric,
  'Resultado exato acima de int32, sem descontar pendências');
select throws_ok($$update public.transactions set kind = 'expense' where description = 'Receita'$$,
  '23503', null, 'Alteração incompatível');
select throws_ok($$update public.transactions set bill_id = '20000000-0000-0000-0000-000000000002'$$,
  '42501', null, 'Não vincula avulsa a conta alheia');
update public.transactions set notes = 'Pix', amount_cents = 100 where description = 'Café';
select ok((select updated_at > created_at and amount_cents = 100 and notes = 'Pix'
  from public.transactions where description = 'Café'), 'Edita avulsa e atualiza auditoria');
delete from public.transactions;
select is((select count(*) from public.transactions), 0::bigint, 'Exclui avulsas');

select * from finish();
rollback;
