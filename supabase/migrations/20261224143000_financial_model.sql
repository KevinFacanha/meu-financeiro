create schema finance_private;
revoke all on schema finance_private from public, anon, authenticated, service_role;

create function finance_private.set_audit_times()
returns trigger
language plpgsql security invoker
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  if tg_op = 'INSERT' then
    new.created_at := new.updated_at;
  else
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

revoke all on function finance_private.set_audit_times() from public, anon, authenticated, service_role;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  name text not null check (name ~ '[^[:space:]]' and length(name) <= 100),
  kind text not null check (kind in ('income', 'expense')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Reservado para comparar duas categorias ausentes na FK do pagamento.
  constraint categories_nonzero_id check (id <> '00000000-0000-0000-0000-000000000000'),
  constraint categories_owner_kind_key unique (user_id, id, kind)
);

create unique index categories_unique_name
  on public.categories (user_id, kind, lower(btrim(name)));

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  description text not null check (description ~ '[^[:space:]]'),
  amount_cents bigint not null check (amount_cents > 0),
  due_on date check (isfinite(due_on)),
  category_id uuid,
  category_kind text generated always as ('expense'::text) stored,
  category_key uuid generated always as
    (coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid)) stored,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bills_expense_category_fk foreign key (user_id, category_id, category_kind)
    references public.categories (user_id, id, kind) on delete restrict on update restrict,
  constraint bills_payment_key unique (user_id, id, amount_cents, category_key)
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  kind text not null check (kind in ('income', 'expense')),
  amount_cents bigint not null check (amount_cents > 0),
  occurred_on date not null check (isfinite(occurred_on)),
  description text not null check (description ~ '[^[:space:]]'),
  category_id uuid,
  category_key uuid generated always as
    (coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid)) stored,
  notes text,
  bill_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transactions_category_fk foreign key (user_id, category_id, kind)
    references public.categories (user_id, id, kind) on delete restrict on update restrict,
  constraint transactions_payment_expense check (bill_id is null or kind = 'expense'),
  -- Uma FK com category_id anulável ignoraria a verificação se faltasse categoria.
  constraint transactions_integral_payment_fk foreign key (user_id, bill_id, amount_cents, category_key)
    references public.bills (user_id, id, amount_cents, category_key)
    on delete restrict on update restrict
);

create unique index transactions_one_payment on public.transactions (bill_id) where bill_id is not null;
create index transactions_by_date on public.transactions (user_id, occurred_on);
create index transactions_by_category on public.transactions (user_id, category_id, occurred_on)
  where category_id is not null;
create index bills_by_due_date on public.bills (user_id, due_on);
create index bills_by_category on public.bills (user_id, category_id) where category_id is not null;

create trigger categories_audit before insert or update on public.categories
  for each row execute function finance_private.set_audit_times();
create trigger bills_audit before insert or update on public.bills
  for each row execute function finance_private.set_audit_times();
create trigger transactions_audit before insert or update on public.transactions
  for each row execute function finance_private.set_audit_times();

alter table public.categories enable row level security;
alter table public.bills enable row level security;
alter table public.transactions enable row level security;

revoke all on public.categories, public.bills, public.transactions
  from public, anon, authenticated, service_role;
grant select, delete on public.categories, public.bills, public.transactions to authenticated;
grant insert (name, kind, is_active), update (name, kind, is_active)
  on public.categories to authenticated;
grant insert (description, amount_cents, due_on, category_id, notes),
      update (description, amount_cents, due_on, category_id, notes)
  on public.bills to authenticated;
grant insert (kind, amount_cents, occurred_on, description, category_id, notes),
      update (kind, amount_cents, occurred_on, description, category_id, notes)
  on public.transactions to authenticated;

create policy categories_read on public.categories for select to authenticated
  using (user_id = (select auth.uid()));
create policy categories_add on public.categories for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy categories_edit on public.categories for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy categories_remove on public.categories for delete to authenticated
  using (user_id = (select auth.uid()));

create policy bills_read on public.bills for select to authenticated
  using (user_id = (select auth.uid()));
create policy bills_add on public.bills for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy bills_edit on public.bills for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy bills_remove on public.bills for delete to authenticated
  using (user_id = (select auth.uid()));

create policy transactions_read on public.transactions for select to authenticated
  using (user_id = (select auth.uid()));
create policy transactions_add on public.transactions for insert to authenticated
  with check (user_id = (select auth.uid()) and bill_id is null);
create policy transactions_edit on public.transactions for update to authenticated
  using (user_id = (select auth.uid()) and bill_id is null)
  with check (user_id = (select auth.uid()) and bill_id is null);
create policy transactions_remove on public.transactions for delete to authenticated
  using (user_id = (select auth.uid()) and bill_id is null);

create view public.bill_statuses with (security_invoker = true) as
select b.id as bill_id, b.user_id, t.id as payment_id, t.occurred_on as paid_on,
  case
    when t.id is not null then 'paid'
    when b.due_on < (statement_timestamp() at time zone 'America/Sao_Paulo')::date then 'overdue'
    else 'pending'
  end as status
from public.bills b
left join public.transactions t on t.bill_id = b.id and t.user_id = b.user_id;

revoke all on public.bill_statuses from public, anon, authenticated, service_role;
grant select on public.bill_statuses to authenticated;
