import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { log } from 'node:console'
import { env } from 'node:process'

// Sem URL de conexão ou credenciais. Recusa daemons Docker remotos.
const endpoint = env.DOCKER_HOST || execFileSync('docker', [
  'context', 'inspect', '--format', '{{.Endpoints.docker.Host}}',
], { encoding: 'utf8' }).trim()
assert.match(endpoint, /^(npipe:\/\/\/\/\.\/pipe\/|unix:\/\/\/)/)
const container = 'supabase_db_meu_financeiro_01a'
const user = randomUUID()
const bill = randomUUID()
const otherBill = randomUUID()

function session() {
  const child = spawn('docker', [
    'exec', '-i', container, 'psql', '-XqAt', '-v', 'ON_ERROR_STOP=1',
    '-U', 'postgres', '-d', 'postgres',
  ], { stdio: ['pipe', 'pipe', 'inherit'] })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  return {
    async query(sql) {
      child.stdin.write(sql + ';\n\\echo _END_\n')
      const rows = []
      for (;;) {
        const { value, done } = await lines.next()
        assert.ok(!done, 'Sessão psql encerrada antes da resposta')
        if (value === '_END_') return rows.join('\n')
        rows.push(value)
      }
    },
    close() { child.stdin.end() },
  }
}

const a = session()
const b = session()
const start = `begin;
  set local statement_timeout = '15s';
  set local idle_in_transaction_session_timeout = '20s';
  set local role authenticated;
  set local request.jwt.claim.sub = '${user}'`
const pay = (rev, key = randomUUID(), id = bill) =>
  `select public.pay_bill('${id}', '2026-01-31', '${key}', ${rev})->>'payment_id'`
const undo = (id, rev) =>
  `select public.undo_bill_payment('${bill}', '${id}', ${rev})->>'payment_id'`
const conflict = (query, message) => `do $$
  begin
    perform ${query.slice('select '.length)};
    raise exception 'Conflito esperado';
  exception when sqlstate 'PT409' then
    if sqlerrm <> '${message}' then raise; end if;
  end $$`
const count = `select count(*) from public.transactions where bill_id = '${bill}'`

// A mantém o bloqueio. Só libera depois de constatar B esperando por A no servidor.
async function race(first, second) {
  const pid = await b.query(start + '; select pg_backend_pid()')
  assert.match(pid, /^\d+$/)
  const result = await a.query(start + '; ' + first)
  const blocked = b.query(second(result) + '; commit')
  const observe = a.query(`do $$
    declare deadline timestamptz := clock_timestamp() + interval '7 seconds';
    begin
      while not (pg_backend_pid() = any(pg_blocking_pids(${pid}))) loop
        if clock_timestamp() > deadline then
          raise exception 'Bloqueio entre sessões não observado';
        end if;
        perform pg_sleep(0.02);
      end loop;
    end $$; commit`)
  const [, other] = await Promise.all([observe, blocked])
  return [result, other]
}

try {
  await a.query(`begin;
    insert into auth.users (id) values ('${user}');
    insert into public.bills (id, user_id, amount_cents, description)
      values ('${bill}', '${user}', 123, 'Concorrência'),
             ('${otherBill}', '${user}', 321, 'Outra');
    commit`)

  const original = pay(1)
  const [id, duplicate] = await race(original, () => original)
  assert.match(id, /^[0-9a-f-]{36}$/)
  assert.equal(duplicate, id)
  assert.equal(await a.query(count), '1')
  log('ok 1 - dois pagamentos retornam a mesma saída')

  const [removed, repeated] = await race(undo(id, 2), () =>
    conflict(undo(id, 2), 'Stale bill revision'))
  assert.equal(removed, id)
  assert.equal(repeated, '')
  assert.equal(await a.query(count), '0')
  log('ok 2 - dois desfazimentos removem uma única saída')

  const [paid, cancelled] = await race(pay(3), current => undo(current, 4))
  assert.equal(cancelled, paid)
  assert.equal(await a.query(count), '0')
  log('ok 3 - desfazimento espera a confirmação do pagamento')

  await race(
    `update public.bills set amount_cents = 456 where id = '${bill}'`,
    () => conflict(pay(5), 'Stale bill revision'),
  )
  assert.equal(await a.query(count), '0')
  const currentPayment = pay(6)
  const newId = await a.query(start + '; ' + currentPayment + '; commit')
  assert.equal(await a.query(`select amount_cents from public.transactions where id = '${newId}'`), '456')
  log('ok 4 - pagamento espera a edição, rejeita versão antiga e aceita a atual')

  await race(undo(newId, 7), () => conflict(currentPayment, 'Payment was undone'))
  assert.equal(await a.query(count), '0')
  log('ok 5 - reenvio aguarda desfazimento e não recria a saída')

  const [winner] = await race(pay(8), () => conflict(pay(8), 'Stale bill revision'))
  assert.equal(await a.query(count), '1')
  log('ok 6 - intenções distintas na mesma revisão têm um vencedor')

  await a.query(start + '; ' + undo(winner, 9) + '; commit')
  const key = randomUUID()
  await race(pay(10, key), () => conflict(pay(1, key, otherBill), 'Idempotency key mismatch'))
  assert.equal(await a.query(`select revision from public.bills where id = '${otherBill}'`), '1')
  assert.equal(await a.query(`select count(*) from public.transactions where user_id = '${user}'`), '1')
  assert.equal(await a.query(`select count(*) from finance_private.payment_intents
    where user_id = '${user}' and idempotency_key = '${key}'`), '1')
  log('ok 7 - mesma chave em contas diferentes só confirma uma intenção')

  await race(pay(1, randomUUID(), otherBill), () => `do $$
    begin
      update public.bills set amount_cents = 654 where id = '${otherBill}';
      raise exception 'Esperava rejeição da edição';
    exception when foreign_key_violation then null;
    end $$`)
  assert.equal(await a.query(`select b.amount_cents, t.amount_cents, b.revision
    from public.bills b join public.transactions t on t.bill_id = b.id
    where b.id = '${otherBill}'`), '321|321|2')
  log('ok 8 - edição aguarda pagamento e não altera o valor já pago')
} finally {
  a.close()
  b.close()
  // Uma sessão independente também limpa as fixtures se alguma asserção falhar.
  const cleanup = session()
  try {
    await cleanup.query(`begin;
      set local lock_timeout = '20s';
      delete from public.transactions where user_id = '${user}' and bill_id in ('${bill}', '${otherBill}');
      delete from public.bills where user_id = '${user}' and id in ('${bill}', '${otherBill}');
      delete from auth.users where id = '${user}';
      commit`)
  } finally {
    cleanup.close()
  }
}
