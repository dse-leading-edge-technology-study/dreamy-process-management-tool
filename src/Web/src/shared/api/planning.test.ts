import { describe, expect, it } from 'vitest'
import {
  allocateEffort,
  aggregateProgress,
  rollupProcesses,
  rollupStatus,
  summarizeLeafEffort,
} from './planning'
import type { Process } from './types'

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

type Row = Pick<
  Process,
  'id' | 'parentId' | 'progress' | 'status' | 'effort' | 'deletedAt'
>
const row = (id: string, parentId: string | null, patch: Partial<Row> = {}) =>
  ({
    id,
    parentId,
    progress: 0,
    status: 'not-started',
    effort: 8,
    ...patch,
  }) as Row

describe('hierarchical rollup', () => {
  it.each([
    [['completed', 'completed'], 'completed'],
    [['not-started', 'not-started'], 'not-started'],
    [['not-started', 'blocked'], 'blocked'],
    [['blocked', 'completed'], 'blocked'],
    [['blocked', 'blocked'], 'blocked'],
    [['not-started', 'completed'], 'in-progress'],
    [['blocked', 'in-progress'], 'in-progress'],
  ] as const)('derives status %j as %s', (statuses, expected) => {
    expect(rollupStatus([...statuses])).toBe(expected)
  })

  it('rounds weighted progress and leaves unset leaves unset by policy', () => {
    const rows = [
      row('p', null),
      row('a', 'p', { progress: 100, effort: 1 }),
      row('b', 'p', { progress: 0, effort: 2 }),
    ]
    expect(
      rollupProcesses(rows, {
        ...policy,
        rounding: { precision: 1, mode: 'floor' },
      }).get('p')?.progress,
    ).toBe(33.3)
    rows[2] = row('b', 'p', { progress: 0, effort: null })
    expect(rollupProcesses(rows, policy).get('p')).toMatchObject({
      progress: null,
      missing: 1,
    })
    expect(
      rollupProcesses(rows, { ...policy, missingWeight: 'exclude' }).get('p')
        ?.progress,
    ).toBe(100)
  })

  it('propagates missing leaf effort through intermediate parents', () => {
    const rollup = rollupProcesses(
      [
        row('root', null),
        row('mid', 'root'),
        row('leaf-1', 'mid', { progress: 50, effort: null }),
        row('leaf-2', 'mid', { progress: 50 }),
        row('sibling', 'root', { progress: 100 }),
      ],
      policy,
    )
    expect(rollup.get('mid')).toMatchObject({ effort: 8, missing: 1 })
    expect(rollup.get('root')).toMatchObject({
      progress: null,
      effort: 16,
      missing: 1,
    })
  })

  it('uses the stored parent value only for manual zero-weight policy', () => {
    const rows = [
      row('p', null, { progress: 30 }),
      row('a', 'p', { progress: 80, effort: 0 }),
    ]
    expect(
      rollupProcesses(rows, { ...policy, zeroWeight: 'manual' }).get('p'),
    ).toMatchObject({ progress: 30, manual: true })
    expect(rollupProcesses(rows, policy).get('p')).toMatchObject({
      progress: null,
      manual: false,
    })
  })

  it('ignores deleted children and survives parent cycles', () => {
    const deleted = rollupProcesses(
      [row('p', null), row('a', 'p', { deletedAt: '2026-01-01T00:00:00Z' })],
      policy,
    )
    expect(deleted.has('p')).toBe(false)
    const cyclic = rollupProcesses(
      [
        row('a', 'b', { progress: 40 }),
        row('b', 'a', { progress: 60 }),
        row('self', 'self', { progress: 10 }),
      ],
      policy,
    )
    expect(cyclic.has('self')).toBe(false)
    expect([...cyclic.keys()].sort()).toEqual(['a', 'b'])
  })

  it('sums leaf efforts only and reports unset leaves', () => {
    const rows = [
      row('root', null, { effort: 100 }),
      row('mid', 'root', { effort: 50 }),
      row('leaf-1', 'mid', { effort: 8, progress: 50 }),
      row('leaf-2', 'mid', { effort: null }),
      row('leaf-3', 'root', { effort: 4 }),
    ]
    expect(summarizeLeafEffort(rows, 'exclude')).toEqual({
      planned: 12,
      remaining: 8,
      missing: 1,
    })
    expect(summarizeLeafEffort(rows, 'zero')).toMatchObject({
      planned: 12,
      missing: 0,
    })
    expect(
      summarizeLeafEffort([row('only', null, { effort: null })], 'exclude'),
    ).toEqual({ planned: null, remaining: null, missing: 1 })
  })
})
