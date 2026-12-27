import { z } from 'zod'
import { amountText, positiveInt64Text, writeAmount } from '../../domain/money.ts'

// Mesmas projeções em leituras e no retorno de insert/update/delete.
export const billColumns = 'id,user_id,description,amount_cents::text,revision::text,due_on,category_id,notes,created_at,updated_at'
export const transactionColumns = 'id,user_id,description,amount_cents::text,occurred_on,kind,bill_id,category_id,notes,created_at,updated_at'

export const financialRow = z.object({ id: z.uuid(), amount_cents: amountText }).passthrough()
export const billRow = financialRow.extend({ revision: positiveInt64Text })
const civilDate = z.iso.date().refine(value => !value.startsWith('0000-'))

export const paymentReceipt = z.strictObject({
  status: z.enum(['paid', 'replayed', 'undone']),
  bill_id: z.uuid(),
  revision: positiveInt64Text,
  payment_id: z.uuid(),
  paid_on: civilDate,
  amount_cents: amountText,
})

export const paymentIntent = z.strictObject({
  p_bill_id: z.uuid(),
  p_paid_on: civilDate,
  p_expected_revision: positiveInt64Text,
  p_idempotency_key: z.uuidv4(),
}).readonly()

export type PaymentIntent = z.infer<typeof paymentIntent>
export type PaymentReceipt = z.infer<typeof paymentReceipt>

export function amountPayload(cents: bigint) {
  return { amount_cents: writeAmount(cents) }
}

// Criar uma vez por intenção. Em caso de incerteza, reenviar o mesmo objeto.
export function newPaymentIntent(billId: string, paidOn: string, revision: string): PaymentIntent {
  return paymentIntent.parse({
    p_bill_id: billId,
    p_paid_on: paidOn,
    p_expected_revision: revision,
    p_idempotency_key: crypto.randomUUID(),
  })
}

export function undoPaymentArgs(billId: string, paymentId: string, revision: string) {
  return {
    p_bill_id: z.uuid().parse(billId),
    p_payment_id: z.uuid().parse(paymentId),
    p_expected_revision: positiveInt64Text.parse(revision),
  }
}
