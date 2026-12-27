begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(25);

select ok(to_regprocedure('public.pay_bill(uuid,date)') is null
  and to_regprocedure('public.undo_bill_payment(uuid,uuid)') is null
  and to_regprocedure('finance_private.change_payment(uuid,date,uuid)') is null,
  'Sem assinaturas legadas');
select ok((select relrowsecurity from pg_class where oid = 'finance_private.payment_intents'::regclass)
  and not exists (select from pg_policies where schemaname = 'finance_private'),
  'Histórico com RLS sem políticas de acesso');
select ok(not exists (
  select from (values ('anon'), ('authenticated'), ('service_role')) r(role_name)
  where has_any_column_privilege(role_name, 'finance_private.payment_intents', 'SELECT,INSERT,UPDATE,REFERENCES')
     or has_table_privilege(role_name, 'finance_private.payment_intents', 'DELETE,TRUNCATE,TRIGGER')
), 'Nenhum acesso direto ao histórico');
select ok(not has_column_privilege('authenticated','public.bills','revision','INSERT,UPDATE'),
  'Revisão sob controle do banco');
select ok('security_invoker=true' = any((select reloptions from pg_class
  where oid = 'public.bill_statuses'::regclass)::text[])
  and not has_table_privilege('authenticated','public.bill_statuses','INSERT,UPDATE,DELETE'),
  'View invoker apenas para leitura');
select ok(not exists (select from pg_roles where rolname in ('anon','authenticated') and rolbypassrls),
  'Papéis clientes sujeitos à RLS');
select ok(not exists (
  select from (values ('categories'), ('bills'), ('transactions'), ('bill_statuses')) t(rel)
  where has_any_column_privilege('service_role', 'public.' || rel, 'SELECT,INSERT,UPDATE,REFERENCES')
    or has_table_privilege('service_role', 'public.' || rel, 'DELETE,TRUNCATE,TRIGGER')
), 'Sem privilégios implícitos da chave administrativa');
select ok(not exists (
  select from (values ('anon'), ('authenticated'), ('service_role')) r(role_name)
  where has_schema_privilege(role_name, 'finance_private', 'CREATE')
    or has_schema_privilege(role_name, 'public', 'CREATE')
    or (role_name <> 'authenticated' and has_schema_privilege(role_name, 'finance_private', 'USAGE'))
), 'Esquemas protegidos');

create temporary view audited_functions as
  select * from pg_proc where pronamespace = 'finance_private'::regnamespace
    or (pronamespace = 'public'::regnamespace and proname in ('pay_bill','undo_bill_payment'));
select ok((select count(*) = 5 and bool_and(proconfig @> array['search_path=""'])
  and bool_and(prosecdef = (proname = 'change_payment')) from audited_functions),
  'Caminho vazio e um único definer');
select ok((select bool_and(not has_function_privilege('anon',oid,'EXECUTE')
  and not has_function_privilege('service_role',oid,'EXECUTE')
  and has_function_privilege('authenticated',oid,'EXECUTE') =
    (proname in ('change_payment','pay_bill','undo_bill_payment'))) from audited_functions),
  'Execução mínima inclusive nos gatilhos');

insert into auth.users(id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
-- Força uma falha depois de reservar a chave e antes da confirmação da saída.
create function pg_temp.fail_payment() returns trigger language plpgsql as $$
begin
  raise exception 'forced failure';
end;
$$;
create trigger fail_payment before insert on public.transactions
  for each row execute function pg_temp.fail_payment();
set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
insert into public.bills(description,amount_cents) values ('Teste', 1);
select throws_ok('select * from finance_private.payment_intents','42501',null,'Histórico privado');
select throws_ok('update public.bills set revision = 99','42501',null,'Sem revisão forjada');
select throws_ok($$select finance_private.change_payment('undo',(select id from public.bills),
  1,'infinity',null,gen_random_uuid())$$,'PT400',null,'Sem desvio via chamada privada');
select throws_ok($$select public.pay_bill(id,'2026-01-01',
  '30000000-0000-4000-8000-000000000001',1) from public.bills$$,
  'P0001','forced failure','Falha após reserva da chave');
reset role;
select is((select count(*) from finance_private.payment_intents
  where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),0::bigint,'Reserva revertida');
drop trigger fail_payment on public.transactions;
set local role authenticated;
select is((select revision from public.bills),1::bigint,'Revisão inicial preservada');
update public.bills set amount_cents = 9223372036854775807;
update public.bills set due_on = current_date;
update public.bills set description = 'Revisada';
insert into public.categories(name,kind) values ('Teste','expense');
update public.bills set category_id = (select id from public.categories);
select is((select revision from public.bills),5::bigint,'Revisão após cada edição');
select throws_ok($$select public.pay_bill(id,'2026-01-01',gen_random_uuid(),1) from public.bills$$,
  'PT409','Stale bill revision','Revisão antiga');
create temp table paid as select public.pay_bill(id,'2026-01-01',
  '30000000-0000-4000-8000-000000000001',5) as result from public.bills;
select is((select result->>'amount_cents' from paid),'9223372036854775807','Quantia exata no recibo');
select is((select revision from public.bills),6::bigint,'Revisão após pagamento');
update public.bills set notes = 'Editada';
select is((select public.pay_bill(id,'2026-01-01','30000000-0000-4000-8000-000000000001',5)
  ->>'status' from public.bills),'replayed','Reenvio precede comparação de revisão');
select is((select revision from public.bills),7::bigint,'Reenvio não altera revisão');
select is((select public.undo_bill_payment(bill_id,payment_id,7)->>'revision' from public.bill_statuses),
  '8','Revisão após desfazer');
delete from public.bills;
insert into public.transactions(description,amount_cents,kind,occurred_on)
  values ('A',9223372036854775807,'expense',current_date),('B',9223372036854775807,'expense',current_date);
select is((select sum(-amount_cents)::text from public.transactions),'-18446744073709551614',
  'Soma assinada acima de int64 como texto');
reset role;
select ok((select count(*) = 1 and bool_and(undone_at is not null and amount_cents = 9223372036854775807)
  from finance_private.payment_intents where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  'Cancelamento histórico sobrevive à exclusão da conta');
select * from finish();
rollback;
