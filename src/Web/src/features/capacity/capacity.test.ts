import { describe, expect, it } from 'vitest'
import {
  capacityCellLabel,
  displayedContributions,
  capacityStatus,
  combineProjectCapacity,
  groupCapacity,
  initialCapacityPeriod,
  rollupResourceCapacity,
  resourceScope,
} from './capacity'

describe('capacity projection', () => {
  it('combines demand from projects without counting shared capacity twice', () => {
    const row = {
      resourceId: 'person',
      date: '2026-11-23',
      capacity: 8,
      demand: 5,
      remaining: 3,
      unit: 'h',
      processIds: ['p1'],
    }
    expect(
      combineProjectCapacity([
        [row],
        [{ ...row, demand: 6, remaining: 2, processIds: ['p2'] }],
      ]),
    ).toEqual([{ ...row, demand: 11, remaining: -3, processIds: ['p1', 'p2'] }])
    expect(
      combineProjectCapacity([[row], [{ ...row, demand: null }]])[0].demand,
    ).toBeNull()
    expect(() =>
      combineProjectCapacity([[row], [{ ...row, capacity: 7 }]]),
    ).toThrow('Inconsistent capacity for shared resource')
  })
  it('rolls up a hierarchy without combining units or losing direct assignments', () => {
    const rows = [
      {
        resourceId: 'group',
        date: '2026-11-23',
        capacity: 2,
        demand: 1,
        remaining: 1,
        unit: 'h',
        processIds: ['a'],
      },
      {
        resourceId: 'person',
        date: '2026-11-23',
        capacity: 8,
        demand: 10,
        remaining: -2,
        unit: 'h',
        processIds: ['b'],
      },
      {
        resourceId: 'machine',
        date: '2026-11-23',
        capacity: 1,
        demand: 2,
        remaining: -1,
        unit: 'machine',
        processIds: ['c'],
      },
    ]
    const resources = [
      { id: 'group', parentId: null },
      { id: 'person', parentId: 'group' },
      { id: 'machine', parentId: 'group' },
    ]
    expect(rollupResourceCapacity(rows, resources)).toContainEqual({
      resourceId: 'group',
      date: '2026-11-23',
      capacity: 10,
      demand: 11,
      remaining: -1,
      unit: 'h',
      processIds: ['a', 'b'],
    })
    expect(rollupResourceCapacity(rows, resources)).toContainEqual({
      resourceId: 'group',
      date: '2026-11-23',
      capacity: 1,
      demand: 2,
      remaining: -1,
      unit: 'machine',
      processIds: ['c'],
    })
  })
  it('ignores an unassigned aggregate parent’s unknown capacity only when descendants contribute in the same unit and period', () => {
    const parent = {
      resourceId: 'group',
      date: '2026-11-23',
      capacity: null,
      demand: 0,
      remaining: null,
      unit: 'h',
      processIds: [],
    }
    const child = {
      ...parent,
      resourceId: 'person',
      capacity: 8,
      demand: 12,
      remaining: -4,
      processIds: ['p'],
    }
    const resources = [
      { id: 'group', parentId: null },
      { id: 'person', parentId: 'group' },
    ]
    for (const rows of [
      [parent, child],
      [child, parent],
    ]) {
      expect(rollupResourceCapacity(rows, resources)).toContainEqual({
        ...parent,
        capacity: 8,
        demand: 12,
        remaining: -4,
        processIds: ['p'],
      })
    }
    expect(rollupResourceCapacity([parent], resources)[0].capacity).toBeNull()
    expect(
      rollupResourceCapacity(
        [parent, { ...child, unit: 'machine' }],
        resources,
      ).find((row) => row.resourceId === 'group' && row.unit === 'h')?.capacity,
    ).toBeNull()
    expect(
      rollupResourceCapacity(
        [{ ...parent, demand: 1, processIds: ['direct'] }, child],
        resources,
      ).find((row) => row.resourceId === 'group')?.capacity,
    ).toBeNull()
    expect(
      rollupResourceCapacity(
        [parent, { ...child, capacity: null, remaining: null }],
        resources,
      ).find((row) => row.resourceId === 'group')?.capacity,
    ).toBeNull()
  })
  it.each([
    [0, '0'],
    [-0.4, '0'],
    [33.333, '33'],
    [99.5, '100'],
    [133.33, '133'],
    [250, '250'],
    [1000.4, '1000'],
    [9999.4, '9999'],
    [9999.5, '9999+'],
    [123456, '9999+'],
  ])('rounds cell ratio %s to %s without a percent sign', (ratio, label) => {
    expect(capacityCellLabel(ratio)).toBe(label)
  })
  it.each([
    { startDate: '', endDate: '' },
    { startDate: '2026-02-30', endDate: '2026-03-01' },
    { startDate: '2026-12-29', endDate: '2026-12-28' },
  ])(
    'uses 28 inclusive calendar days for invalid project dates %o',
    (project) => {
      expect(initialCapacityPeriod(project, '2026-12-28')).toEqual({
        startDate: '2026-12-28',
        endDate: '2027-01-24',
      })
    },
  )
  it.each([0, 8, null])(
    'keeps unknown demand unknown with capacity %s',
    (capacity) => {
      const policy = { warningThreshold: 90, overloadThreshold: 100 }
      expect(capacityStatus(capacity, null, policy)).toEqual({
        status: 'unknown',
        ratio: null,
      })
      expect(capacityStatus(0, 0, policy)).toEqual({
        status: 'normal',
        ratio: null,
      })
      expect(capacityStatus(8, 0, policy)).toEqual({
        status: 'normal',
        ratio: 0,
      })
    },
  )
  it('propagates unknown demand within its period and unit, but not into filtered-out periods or other units', () => {
    const rows = [
      {
        resourceId: 'r',
        date: '2026-11-23',
        capacity: 8,
        demand: 4,
        unit: 'h',
        processIds: ['known'],
      },
      {
        resourceId: 'r',
        date: '2026-11-24',
        capacity: 8,
        demand: null,
        unit: 'h',
        processIds: ['unknown'],
      },
      {
        resourceId: 'r',
        date: '2026-11-25',
        capacity: 8,
        demand: 0,
        unit: 'h',
        processIds: ['zero'],
      },
      {
        resourceId: 'r',
        date: '2026-11-24',
        capacity: 2,
        demand: 3,
        unit: 'machine',
        processIds: ['machine'],
      },
    ]
    for (const scale of ['week', 'month'] as const) {
      const result = groupCapacity(rows, scale, {})
      expect(result.find((row) => row.unit === 'h')).toMatchObject({
        capacity: 24,
        demand: null,
        processIds: ['known', 'unknown', 'zero'],
      })
      expect(result.find((row) => row.unit === 'machine')).toMatchObject({
        capacity: 2,
        demand: 3,
      })
    }
    expect(
      groupCapacity(rows, 'week', { endDate: '2026-11-23' })[0].demand,
    ).toBe(4)
    expect(
      groupCapacity(rows, 'week', { startDate: '2026-11-25' })[0].demand,
    ).toBe(0)
  })
  it('shows no-capacity status rather than infinity, preserving null capacity', () => {
    expect(capacityStatus(0, 12)).toEqual({
      status: 'no-capacity',
      ratio: null,
    })
    expect(capacityStatus(null, 12)).toEqual({ status: 'unknown', ratio: null })
    const policy = { warningThreshold: 90, overloadThreshold: 100 }
    expect(capacityStatus(8, 12, policy)).toEqual({
      status: 'overload',
      ratio: 150,
    })
    expect(capacityStatus(10, 9, policy)).toEqual({
      status: 'warning',
      ratio: 90,
    })
    expect(capacityStatus(10, 10, policy)).toEqual({
      status: 'warning',
      ratio: 100,
    })
  })
  it('never combines different units and filters before aggregating weekly demand', () => {
    const rows = [
      {
        resourceId: 'r1',
        date: '2026-11-23',
        capacity: 8,
        demand: 4,
        unit: 'h',
        processIds: ['p1'],
      },
      {
        resourceId: 'r1',
        date: '2026-11-24',
        capacity: 8,
        demand: 6,
        unit: 'h',
        processIds: ['p2'],
      },
      {
        resourceId: 'r2',
        date: '2026-11-24',
        capacity: 2,
        demand: 3,
        unit: 'machine',
        processIds: ['p3'],
      },
    ]
    const result = groupCapacity(rows, 'week', {
      resourceId: 'r1',
      startDate: '2026-11-24',
      endDate: '2026-11-30',
    })
    expect(result).toEqual([
      {
        resourceId: 'r1',
        date: '2026-11-23',
        capacity: 8,
        demand: 6,
        unit: 'h',
        processIds: ['p2'],
      },
    ])
    expect(groupCapacity(rows, 'month', {}).map((row) => row.unit)).toEqual([
      'h',
      'machine',
    ])
  })
  it('filters a selected group with its authorized descendants, excluding unrelated resources', () => {
    expect([
      ...resourceScope(
        [
          { id: 'group', parentId: null },
          { id: 'cell', parentId: 'group' },
          { id: 'person', parentId: 'cell' },
          { id: 'other', parentId: null },
        ],
        'group',
      ),
    ]).toEqual(['group', 'cell', 'person'])
  })
  it('uses the effective server thresholds and week start instead of fixed business policy', () => {
    expect(
      capacityStatus(10, 8, { warningThreshold: 70, overloadThreshold: 95 }),
    ).toEqual({ status: 'warning', ratio: 80 })
    const rows = [
      {
        resourceId: 'r',
        date: '2026-11-23',
        capacity: 8,
        demand: 2,
        unit: 'h',
        processIds: [],
      },
    ]
    expect(groupCapacity(rows, 'week', {}, 0)[0].date).toBe('2026-11-22')
  })
})

it('keeps partial effort and unique missing processes across resources and periods', () => {
  const known = {
    resourceId: 'team',
    date: '2027-01-18',
    capacity: 8,
    remaining: -4,
    demand: 12,
    unit: 'h',
    processIds: ['task'],
    contributions: [{ processId: 'task', demand: 12, incomplete: false }],
  }
  const unknown = {
    ...known,
    resourceId: 'person',
    demand: null,
    remaining: null,
    processIds: ['missing'],
    contributions: [{ processId: 'missing', demand: null, incomplete: true }],
  }
  const combined = rollupResourceCapacity(
    [known, unknown],
    [
      { id: 'team', parentId: null },
      { id: 'person', parentId: 'team' },
    ],
  )
  const team = combined.find((item) => item.resourceId === 'team')!
  expect(team.demand).toBe(12)
  const weekly = groupCapacity(
    [team, { ...team, date: '2027-01-19' }],
    'week',
    {},
  )
  expect(weekly[0]).toMatchObject({
    demand: 24,
    contributions: [
      { processId: 'task', demand: 24, incomplete: false },
      { processId: 'missing', demand: null, incomplete: true },
    ],
  })
})

it('shows the rounded total even when each share is a repeating decimal', () => {
  const processIds = ['a', 'b', 'c']
  const display = displayedContributions({
    resourceId: 'team',
    date: '2027-01-18',
    unit: 'h',
    capacity: 8,
    demand: 1,
    processIds,
    contributions: processIds.map((processId) => ({
      processId,
      demand: 1 / 3,
      incomplete: false,
    })),
  })
  expect([...display.values()]).toEqual([0.34, 0.33, 0.33])
})
