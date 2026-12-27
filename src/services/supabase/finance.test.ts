import { expect, it } from 'vitest'
import { amountPayload, billRow, newPaymentIntent, paymentIntent, paymentReceipt } from './finance'

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

it('uma intenção mantém sua chave no reenvio JSON e outra recebe uma chave nova', () => {
  const create = () => newPaymentIntent(id, '2024-02-29', '9007199254740993')
  const first = create()
  expect(Object.isFrozen(first)).toBe(true)
  expect(paymentIntent.parse(JSON.parse(JSON.stringify(first)))).toEqual(first)
  expect(create().p_idempotency_key).not.toBe(first.p_idempotency_key)
  expect(() => newPaymentIntent(id, '2026-02-29', '1')).toThrow()
  expect(() => newPaymentIntent(id, '2026-01-01', '0')).toThrow()
})

it('valida a projeção da conta e o recibo sem aceitar números JSON', () => {
  const bill = { id, revision: '1', ...amountPayload(9007199254740993n) }
  expect(billRow.parse(bill).amount_cents).toBe('9007199254740993')
  expect(() => billRow.parse({ ...bill, revision: 1 })).toThrow()
  const receipt = {
    bill_id: id, revision: '2', payment_id: crypto.randomUUID(),
    paid_on: '2026-01-01', amount_cents: bill.amount_cents, status: 'paid',
  }
  expect(paymentReceipt.parse(receipt)).toEqual(receipt)
  expect(() => paymentReceipt.parse({ ...receipt, amount_cents: 1 })).toThrow()
})
