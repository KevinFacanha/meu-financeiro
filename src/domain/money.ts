import { z } from 'zod'

const maxInt64 = 9223372036854775807n

export const positiveInt64Text = z.string().regex(/^[1-9][0-9]{0,18}$/)
  .pipe(z.string().refine(value => BigInt(value) <= maxInt64, 'Excede o BIGINT positivo'))

export const amountText = positiveInt64Text.brand<'AmountCents'>()
export const totalText = z.string().regex(/^(0|-?[1-9][0-9]*)$/).brand<'TotalCents'>()

export type AmountText = z.infer<typeof amountText>
export type TotalText = z.infer<typeof totalText>

export function readAmount(value: unknown): bigint {
  return BigInt(amountText.parse(value))
}

export function writeAmount(value: bigint): AmountText {
  return amountText.parse(z.bigint().parse(value).toString())
}

// SUM(bigint) pode exceder o limite de uma linha e o resultado pode ser negativo.
export function readTotal(value: unknown): bigint {
  return BigInt(totalText.parse(value))
}

export function writeTotal(value: bigint): TotalText {
  return totalText.parse(z.bigint().parse(value).toString())
}

export function sumCents(values: Iterable<bigint>): bigint {
  let total = 0n
  for (const value of values) total += value
  return total
}
