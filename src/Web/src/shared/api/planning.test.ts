import { describe, expect, it } from 'vitest'
import { allocateEffort, aggregateProgress } from './planning'

const policy = {
  zeroWeight: 'unset' as const,
  missingWeight: 'unset' as const,
  rounding: { precision: null, mode: 'round' as const },
}
describe('published planning policies', () => {
  it('preserves unknown progress and handles zero-weight policy without turning null into zero', () => {
    expect(
      aggregateProgress([{ progress: null, effort: null }], policy, null),
    ).toBeNull()
    expect(
      aggregateProgress(
        [
          { progress: 20, effort: 0 },
          { progress: 80, effort: 0 },
        ],
        policy,
        30,
      ),
    ).toBeNull()
    expect(
      aggregateProgress(
        [
          { progress: 20, effort: 0 },
          { progress: 80, effort: 0 },
        ],
        { ...policy, zeroWeight: 'simple-average' },
        30,
      ),
    ).toBe(50)
    expect(
      aggregateProgress(
        [{ progress: 20, effort: 0 }],
        { ...policy, zeroWeight: 'manual' },
        30,
      ),
    ).toBe(30)
  })
  it('honors partial-missing and configured rounding policies', () => {
    const rows = [
      { progress: 20, effort: 1 },
      { progress: null, effort: 2 },
    ]
    expect(aggregateProgress(rows, policy, null)).toBeNull()
    expect(
      aggregateProgress(rows, { ...policy, missingWeight: 'exclude' }, null),
    ).toBe(20)
    expect(
      aggregateProgress(
        rows,
        {
          ...policy,
          missingWeight: 'zero',
          rounding: { precision: 1, mode: 'round' },
        },
        null,
      ),
    ).toBe(6.7)
    expect(
      aggregateProgress(
        rows,
        {
          ...policy,
          missingWeight: 'zero',
          rounding: { precision: 1, mode: 'floor' },
        },
        null,
      ),
    ).toBe(6.6)
    expect(
      aggregateProgress(
        rows,
        {
          ...policy,
          missingWeight: 'zero',
          rounding: { precision: 0, mode: 'ceil' },
        },
        null,
      ),
    ).toBe(7)
  })
  it('allocates rounded effort with residual in the configured child and preserves the parent sum', () => {
    expect(
      allocateEffort(1, [1, 1, 1], 0.1, 'last').map((row) => row.effort),
    ).toEqual([0.3, 0.3, 0.4])
    expect(
      allocateEffort(1, [1, 1, 1], 0.1, 'first').map((row) => row.effort),
    ).toEqual([0.4, 0.3, 0.3])
    expect(
      allocateEffort(100, [2, 3, 5], 0.1, 'last').map((row) => row.effort),
    ).toEqual([20, 30, 50])
    expect(
      allocateEffort(0.1, [1, 1, 1], 0.1, 'last').every(
        (row) => row.effort >= 0,
      ),
    ).toBe(true)
    expect(
      allocateEffort(1, [1, 1, 0], 1, 'last').map((row) => row.effort),
    ).toEqual([0, 1, 0])
    expect(aggregateProgress([], policy, null)).toBeNull()
    expect(() =>
      aggregateProgress(
        [{ progress: 20, effort: 1 }],
        { ...policy, rounding: { precision: -1, mode: 'round' } },
        null,
      ),
    ).toThrow('invalid-progress-policy')
    expect(() => allocateEffort(1e-101, [1], 1e-102, 'last')).toThrow(
      'invalid-allocation',
    )
    expect(() => allocateEffort(1, [0, 0], 0.1, 'last')).toThrow(
      'invalid-allocation',
    )
  })
})
