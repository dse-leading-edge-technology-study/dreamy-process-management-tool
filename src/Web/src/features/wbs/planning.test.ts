import { describe, expect, it } from 'vitest'
import { timelineForWbs, nullableNumber, hierarchyRows } from './planning'

describe('WBS planning projection', () => {
  it('retains unscheduled rows and renders milestones as points without duration bars', () => {
    const result = timelineForWbs([
      {
        id: 'unknown',
        name: 'Unknown',
        startDate: null,
        endDate: null,
        kind: 'task',
      },
      {
        id: 'gate',
        name: 'Gate',
        startDate: '2026-11-26',
        endDate: '2026-11-26',
        kind: 'milestone',
      },
    ])
    expect(result.rows.map((row) => row.id)).toEqual(['unknown', 'gate'])
    expect(
      result.rows.every((row) => row.start === null && row.end === null),
    ).toBe(true)
    expect(result.milestones).toEqual([
      { id: 'gate', rowId: 'gate', date: '2026-11-26', label: 'Gate' },
    ])
  })
  it('keeps server numbering while displaying changed hierarchy', () => {
    const rows = hierarchyRows([
      { id: 'child', parentId: 'parent', order: 1, code: '9' },
      { id: 'parent', parentId: null, order: 2, code: '2' },
    ])
    expect(rows.map((row) => [row.id, row.code, row.depth])).toEqual([
      ['parent', '2', 0],
      ['child', '9', 1],
    ])
  })
  it('distinguishes missing progress and effort from zero', () => {
    expect(nullableNumber('')).toBeNull()
    expect(nullableNumber('0')).toBe(0)
    expect(nullableNumber('12.5')).toBe(12.5)
  })
  it('retains a partially dated task without pretending it has a duration', () => {
    const result = timelineForWbs([
      {
        id: 'partial',
        name: 'Partial',
        startDate: '2026-11-26',
        endDate: null,
        kind: 'task',
      },
    ])
    expect(result.rows).toEqual([
      { id: 'partial', label: 'Partial', start: '2026-11-26', end: null },
    ])
  })
})
