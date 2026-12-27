-- Sem sobrecargas legadas, inclusive no esquema privado.
drop function public.pay_bill(uuid, date);
drop function public.undo_bill_payment(uuid, uuid);
drop function finance_private.change_payment(uuid, date, uuid);

alter table public.bills add column revision bigint not null default 1 check (revision > 0);

-- Os GRANTs de INSERT/UPDATE são por coluna e não incluem revision.
-- Toda escrita da conta invalida a versão anterior, inclusive nas transições.
create function finance_private.advance_bill_revision()
returns trigger
language plpgsql security invoker
set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  return new;
end;
$$;
revoke all on function finance_private.advance_bill_revision()
  from public, anon, authenticated, service_role;
create trigger bills_revision before update on public.bills
  for each row execute function finance_private.advance_bill_revision();

-- IDs históricos: excluir a saída ou depois a conta não libera a chave.
create table finance_private.payment_intents (
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key uuid not null,
  bill_id uuid not null,
  expected_revision bigint not null check (expected_revision > 0),
  paid_on date not null check (isfinite(paid_on)),
  amount_cents bigint not null check (amount_cents > 0),
  payment_id uuid not null unique,
  created_at timestamptz not null default clock_timestamp(),
  undone_at timestamptz,
  primary key (user_id, idempotency_key)
);
alter table finance_private.payment_intents enable row level security;
revoke all on finance_private.payment_intents from public, anon, authenticated, service_role;

create function finance_private.change_payment(
  p_action text, p_bill_id uuid, p_expected_revision bigint,
  p_paid_on text, p_idempotency_key uuid, p_payment_id uuid
)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  owner_id constant uuid := auth.uid();
  bill public.bills%rowtype;
  intent finance_private.payment_intents%rowtype;
  payment public.transactions%rowtype;
  payment_date date;
  outcome text;
begin
  if owner_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_bill_id is null or p_expected_revision is null or p_expected_revision < 1 then
    raise exception 'Invalid bill or revision' using errcode = 'PT400';
  end if;
  if p_action = 'pay' then
    if p_payment_id is not null or p_idempotency_key is null
       or p_idempotency_key = '00000000-0000-0000-0000-000000000000'
       or p_paid_on is null or p_paid_on !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or not pg_input_is_valid(p_paid_on, 'date') then
      raise exception 'Invalid payment arguments' using errcode = 'PT400';
    end if;
    payment_date := p_paid_on::date;
    if not isfinite(payment_date) then
      raise exception 'Invalid payment date' using errcode = 'PT400';
    end if;
  elsif p_action = 'undo' then
    if p_payment_id is null or p_paid_on is not null or p_idempotency_key is not null then
      raise exception 'Invalid undo arguments' using errcode = 'PT400';
    end if;
  else
    raise exception 'Invalid payment action' using errcode = 'PT400';
  end if;

  -- Uma conta por operação. Serializa também com UPDATE/DELETE do CRUD.
  select b.* into bill from public.bills b
    where b.user_id = owner_id and b.id = p_bill_id for update;
  if not found then
    raise exception 'Bill not found' using errcode = 'PT404';
  end if;

  if p_action = 'pay' then
    select i.* into intent from finance_private.payment_intents i
      where i.user_id = owner_id and i.idempotency_key = p_idempotency_key;
    if found then
      if intent.bill_id <> bill.id or intent.paid_on <> payment_date
         or intent.expected_revision <> p_expected_revision then
        raise exception 'Idempotency key mismatch' using errcode = 'PT409';
      end if;
      if intent.undone_at is not null then
        raise exception 'Payment was undone' using errcode = 'PT409';
      end if;
      outcome := 'replayed';
    end if;
  end if;

  if outcome is null and bill.revision <> p_expected_revision then
    raise exception 'Stale bill revision' using errcode = 'PT409';
  end if;

  select t.* into payment from public.transactions t
    where t.user_id = owner_id and t.bill_id = bill.id;

  if outcome = 'replayed' then
    if payment.id is distinct from intent.payment_id then
      raise exception 'Payment is no longer active' using errcode = 'PT409';
    end if;
  elsif p_action = 'pay' then
    if payment.id is not null then
      raise exception 'Bill already paid' using errcode = 'PT409';
    end if;
    -- Em contas distintas a PK arbitra a disputa pela chave. O perdedor
    -- não precisa bloquear a conta vencedora nem cria uma movimentação.
    insert into finance_private.payment_intents
      (user_id, idempotency_key, bill_id, expected_revision, paid_on, amount_cents, payment_id)
    values
      (owner_id, p_idempotency_key, bill.id, p_expected_revision, payment_date,
       bill.amount_cents, gen_random_uuid())
    on conflict (user_id, idempotency_key) do nothing
    returning * into intent;
    if not found then
      raise exception 'Idempotency key mismatch' using errcode = 'PT409';
    end if;

    insert into public.transactions
      (id, user_id, bill_id, kind, amount_cents, occurred_on, description, category_id)
    values
      (intent.payment_id, owner_id, bill.id, 'expense', bill.amount_cents,
       payment_date, bill.description, bill.category_id)
    returning * into payment;
    outcome := 'paid';
  else
    if payment.id is distinct from p_payment_id then
      raise exception 'Payment is not current' using errcode = 'PT409';
    end if;
    -- Pagamentos anteriores a esta migration não têm chave de consumidor.
    update finance_private.payment_intents i set undone_at = clock_timestamp()
      where i.user_id = owner_id and i.bill_id = bill.id and i.payment_id = payment.id;
    delete from public.transactions t
      where t.user_id = owner_id and t.bill_id = bill.id and t.id = payment.id;
    outcome := 'undone';
  end if;

  if outcome <> 'replayed' then
    update public.bills b set revision = b.revision + 1
      where b.user_id = owner_id and b.id = bill.id returning b.revision into bill.revision;
  end if;
  return jsonb_build_object(
    'status', outcome, 'bill_id', bill.id, 'revision', bill.revision::text,
    'payment_id', payment.id, 'paid_on', payment.occurred_on,
    'amount_cents', payment.amount_cents::text
  );
end;
$$;

create function public.pay_bill(
  p_bill_id uuid, p_paid_on text, p_idempotency_key uuid, p_expected_revision bigint
)
returns jsonb
language sql volatile security invoker
set search_path = ''
as $$
  select finance_private.change_payment(
    'pay', p_bill_id, p_expected_revision, p_paid_on, p_idempotency_key, null);
$$;

create function public.undo_bill_payment(
  p_bill_id uuid, p_payment_id uuid, p_expected_revision bigint
)
returns jsonb
language sql volatile security invoker
set search_path = ''
as $$
  select finance_private.change_payment(
    'undo', p_bill_id, p_expected_revision, null, null, p_payment_id);
$$;

revoke all on function finance_private.change_payment(text, uuid, bigint, text, uuid, uuid),
  public.pay_bill(uuid, text, uuid, bigint), public.undo_bill_payment(uuid, uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function finance_private.change_payment(text, uuid, bigint, text, uuid, uuid),
  public.pay_bill(uuid, text, uuid, bigint), public.undo_bill_payment(uuid, uuid, bigint)
  to authenticated;
