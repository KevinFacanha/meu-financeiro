import { newPaymentIntent, type PaymentIntent } from '@/services/supabase/finance'

// Somente memória da página. Não é fila offline e nunca envia automaticamente.
const pending = new Map<string, PaymentIntent>()
const storageKey = (user: string, bill: string) => user + ':' + bill

export function clearPendingPayments() {
  pending.clear()
}

// Remove apenas intenções persistidas por versões anteriores, sem ler seus dados.
export function removeLegacyPayments() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('meu-financeiro:pagamento:')) localStorage.removeItem(key)
    }
  } catch { /* Navegadores podem bloquear o armazenamento; o fluxo atual não depende dele. */ }
}

export function pendingPayment(user: string, bill: string) {
  return pending.get(storageKey(user, bill)) ?? null
}

export function preparePayment(user: string, bill: string, date: string, revision: string) {
  const previous = pendingPayment(user, bill)
  if (previous) return previous
  const intent = newPaymentIntent(bill, date, revision)
  pending.set(storageKey(user, bill), intent)
  return intent
}

export function finishPayment(user: string, intent: PaymentIntent) {
  if (pendingPayment(user, intent.p_bill_id)?.p_idempotency_key === intent.p_idempotency_key) {
    pending.delete(storageKey(user, intent.p_bill_id))
  }
}
