begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(29);

select has_table('public', 'categories', 'Categorias');
select has_table('public', 'bills', 'Contas');
select has_table('public', 'transactions', 'Movimentações');
select has_view('public', 'bill_statuses', 'Estado derivado');
select col_is_pk('public', 'categories', 'id', 'PK de categorias');
select col_is_pk('public', 'transactions', 'id', 'PK de movimentações');
select col_is_pk('public', 'bills', 'id', 'PK de contas');
select col_type_is('public', 'transactions', 'amount_cents', 'bigint', 'Centavos de movimentação');
select col_type_is('public', 'bills', 'amount_cents', 'bigint', 'Centavos de conta');
select col_type_is('public', 'transactions', 'occurred_on', 'date', 'Data da movimentação');
select col_type_is('public', 'bills', 'due_on', 'date', 'Vencimento');
select is((select count(*) from information_schema.columns
  where table_schema = 'public' and table_name in ('transactions','categories','bills')
    and column_name in ('created_at','updated_at') and data_type = 'timestamp with time zone'
    and is_nullable = 'NO'), 6::bigint, 'Auditoria obrigatória com fuso');
select is((select count(*) from pg_class where relnamespace = 'public'::regnamespace
  and relname in ('transactions','categories','bills') and relrowsecurity),
  3::bigint, 'RLS nas três tabelas');
select is((select count(*) from pg_policies where schemaname = 'public'
  and tablename in ('transactions','categories','bills') and roles = '{authenticated}'
  and cmd in ('INSERT','SELECT','UPDATE','DELETE')), 12::bigint, 'Políticas explícitas de CRUD');
select is((select count(*) from pg_constraint where confrelid = 'auth.users'::regclass
  and conrelid in ('public.bills'::regclass, 'public.categories'::regclass, 'public.transactions'::regclass)),
  3::bigint, 'Proprietários vinculados ao Auth');
select ok((select bool_and(not prosecdef) from pg_proc where oid in
  ('public.pay_bill(uuid,text,uuid,bigint)'::regprocedure, 'public.undo_bill_payment(uuid,uuid,bigint)'::regprocedure)),
  'RPCs públicas invoker');
select ok(not has_function_privilege('anon','finance_private.change_payment(text,uuid,bigint,text,uuid,uuid)','execute'),
  'Anon sem execução interna');
select ok(not has_schema_privilege('authenticated','finance_private','create'),
  'Cliente sem criação no esquema interno');
select ok(not exists (
  select from (values ('categories'),('bills'),('transactions'),('bill_statuses')) t(rel)
  where has_any_column_privilege('anon', 'public.' || rel, 'SELECT,INSERT,UPDATE,REFERENCES')
    or has_table_privilege('anon', 'public.' || rel, 'DELETE,TRUNCATE,TRIGGER')
), 'Sem privilégios anônimos sobre dados');
select ok(not exists (
  select from (values ('categories'),('bills'),('transactions')) t(rel)
  where has_table_privilege('authenticated', 'public.' || rel, 'TRUNCATE,TRIGGER,REFERENCES')
    or has_column_privilege('authenticated', 'public.' || rel, 'user_id', 'INSERT,UPDATE')
    or has_column_privilege('authenticated', 'public.' || rel, 'id', 'INSERT,UPDATE')
), 'Sem controle de identidade, truncamento ou gatilhos pelo cliente');

set local role anon;
select throws_ok('select * from public.categories', '42501', null, 'Anon não lê categorias');
select throws_ok('select * from public.bills', '42501', null, 'Anon não lê contas');
select throws_ok('select * from public.transactions', '42501', null, 'Anon não lê movimentações');
select throws_ok('select * from public.bill_statuses', '42501', null, 'Anon não lê pagamentos');
select throws_ok('delete from public.bills', '42501', null, 'Anon não exclui');
select throws_ok('select public.pay_bill(null, current_date::text, gen_random_uuid(), 1)', '42501', null, 'Anon não paga');
select throws_ok('select public.undo_bill_payment(null, null, 1)', '42501', null, 'Anon não desfaz');
reset role;
set local role authenticated;
select throws_ok('select public.pay_bill(null, current_date::text, gen_random_uuid(), 1)', '42501', null, 'Sem identidade não paga');
select throws_ok($$insert into public.categories (name,kind) values ('X','income')$$,
  '42501', null, 'Sem identidade não cria registros');

select * from finish();
rollback;
