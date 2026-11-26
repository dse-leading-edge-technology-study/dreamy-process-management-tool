import { describe, expect, it } from 'vitest'
import { evaluateArithmetic } from './expression'

describe('safe arithmetic expressions', () => {
  it('computes precedence, parentheses and decimal coefficients', () => {
    expect(
      evaluateArithmetic('value * (factor + 0.2)', { value: 10, factor: 1 }),
    ).toBe(12)
    expect(evaluateArithmetic('-value + 2 * 3', { value: 1 })).toBe(5)
  })
  it('rejects functions, unknown values and non-finite results', () => {
    expect(() => evaluateArithmetic('fetch(value)', { value: 1 })).toThrow()
    expect(() => evaluateArithmetic('missing + 1', {})).toThrow()
    expect(() => evaluateArithmetic('1 / 0', {})).toThrow()
  })
})
