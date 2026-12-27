import { describe, expect, it } from 'vitest'
import { readAmount, readTotal, sumCents, writeAmount, writeTotal } from './money'

describe('centavos exatos', () => {
  it.each(['1', '9007199254740991', '9007199254740992', '9007199254740993', '9223372036854775807'])(
    'preserva %s no JSON', text => {
      expect(readAmount(text)).toBe(BigInt(text))
      expect(JSON.parse(JSON.stringify(writeAmount(readAmount(text))))).toBe(text)
    },
  )

  it.each([null, undefined, 1, 1n, 2 ** 53, '', '0', '-1', '+1', '01', '1.0', '1e3', ' 1',
    '1 ', '1\n', '9223372036854775808', '99999999999999999999'])('recusa quantia %s', value => {
    expect(() => readAmount(value)).toThrow()
  })

  it('recusa gravar fora do intervalo e bloqueia números recebidos de JS', () => {
    for (const value of [-1n, 0n, 9223372036854775808n, 1 as unknown as bigint]) {
      expect(() => writeAmount(value)).toThrow()
    }
  })

  it('soma e transporta totais assinados sem teto int64', () => {
    expect(writeTotal(sumCents([]))).toBe('0')
    expect(writeTotal(sumCents([9007199254740991n, 2n]))).toBe('9007199254740993')
    const total = sumCents([-9223372036854775807n, -9223372036854775807n])
    expect(writeTotal(total)).toBe('-18446744073709551614')
    expect(readTotal(writeTotal(total))).toBe(total)
    expect(readTotal('18446744073709551614')).toBe(-total)
    for (const value of ['-0', '00', '+2', '1.5', 0]) expect(() => readTotal(value)).toThrow()
  })
})
