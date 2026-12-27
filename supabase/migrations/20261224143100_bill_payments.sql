-- Só esta função pode ultrapassar as políticas de escrita de movimentações avulsas.
-- Exatamente um argumento não nulo seleciona pagar (data) ou desfazer (UUID).
create function finance_private.change_payment(
  p_bill_id uuid, p_paid_on date, p_payment_id uuid
)
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  owner_id constant uuid := auth.uid();
  bill public.bills%rowtype;
  payment_id uuid;
begin
  if owner_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if (p_paid_on is null) = (p_payment_id is null) then
    raise exception 'Provide a payment date or a payment ID' using errcode = '22023';
  end if;

  -- Mesma ordem de bloqueio para pagar, repetir e desfazer.
  select b.* into bill from public.bills b
    where b.user_id = owner_id and b.id = p_bill_id
    for update;
  if not found then
    raise exception 'Bill not found' using errcode = 'P0002';
  end if;

  if p_payment_id is not null then
    delete from public.transactions t
      where t.user_id = owner_id and t.bill_id = bill.id and t.id = p_payment_id
      returning t.id into payment_id;
    return payment_id;
  end if;

  select t.id into payment_id from public.transactions t
    where t.user_id = owner_id and t.bill_id = bill.id;
  if found then
    return payment_id;
  end if;

  insert into public.transactions
    (user_id, bill_id, kind, amount_cents, occurred_on, description, category_id)
  values
    (owner_id, bill.id, 'expense', bill.amount_cents, p_paid_on, bill.description, bill.category_id)
  returning id into payment_id;
  return payment_id;
end;
$$;

revoke all on function finance_private.change_payment(uuid, date, uuid)
  from public, anon, authenticated, service_role;
grant usage on schema finance_private to authenticated;
grant execute on function finance_private.change_payment(uuid, date, uuid) to authenticated;

create function public.pay_bill(p_bill_id uuid, p_paid_on date)
returns uuid
language sql volatile security invoker
set search_path = ''
as $$
  select finance_private.change_payment(p_bill_id, p_paid_on, null);
$$;

create function public.undo_bill_payment(p_bill_id uuid, p_payment_id uuid)
returns uuid
language sql volatile security invoker
set search_path = ''
as $$
  select finance_private.change_payment(p_bill_id, null, p_payment_id);
$$;

revoke all on function public.pay_bill(uuid, date), public.undo_bill_payment(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.pay_bill(uuid, date), public.undo_bill_payment(uuid, uuid)
  to authenticated;
