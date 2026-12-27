import {
  groupCapacity,
  combineProjectCapacity,
  rollupResourceCapacity,
} from '../../features/capacity/capacity'
import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { WorkspaceDatabase } from './database'
import { createStubApi } from './stub'

it('only counts leaves, and preserves known overload and missing contributors', async () => {
  const databaseName = crypto.randomUUID()
  const db = new WorkspaceDatabase(databaseName)
  await db.initialize()
  const resourceId = 'resource-person-1'
  const period = { startDate: '2027-01-18', endDate: '2027-01-22' }
  for (const [id, effort] of [
    ['process-1-1', 60],
    ['process-1-3', 60],
    ['process-1-4', null],
  ] as const) {
    const process = (await db.read('processes', id))!
    await db.put('processes', {
      ...process,
      ...period,
      resourceIds: [resourceId],
      effort,
    })
  }
  db.close()
  const api = createStubApi({ databaseName })
  try {
    const rows = (await api.getCapacity('project-1', period)).items.filter(
      (item) => item.resourceId === resourceId,
    )
    expect(rows).toHaveLength(5)
    for (const row of rows)
      expect(row).toMatchObject({
        demand: 12,
        remaining: -4,
        processIds: ['process-1-3', 'process-1-4'],
        contributions: [
          { processId: 'process-1-3', demand: 12, incomplete: false },
          { processId: 'process-1-4', demand: null, incomplete: true },
        ],
      })
  } finally {
    await api.dispose()
  }
})

it('uses the published capacity choices across periods and nested assignments', async () => {
  const databaseName = crypto.randomUUID()
  const db = new WorkspaceDatabase(databaseName)
  await db.initialize()
  const api = createStubApi({ databaseName })
  const resourceId = 'resource-person-1'
  const period = { startDate: '2027-01-18', endDate: '2027-01-22' }
  const policy = (await db.read('masters', 'master-capacity-policy'))!
  const configure = (capacityScope: string, missingDemand = 'partial') =>
    db.put('masters', {
      ...policy,
      values: { ...policy.values, capacityScope, missingDemand },
    })
  const load = async () =>
    (await api.getCapacity('project-1', period)).items.find(
      (row) => row.resourceId === resourceId,
    )!
  try {
    const parent = (await db.read('processes', 'process-1-1'))!
    const group = (await db.read('processes', 'process-1-2'))!
    const leaf = (await db.read('processes', 'process-1-3'))!
    const other = (await db.read('processes', 'process-1-4'))!
    for (const row of [group, leaf, other])
      await db.put('processes', { ...row, resourceIds: [] })
    await db.put('processes', {
      ...parent,
      ...period,
      resourceIds: [resourceId],
      effort: 40,
    })
    expect((await load()).demand).toBe(0)
    await configure('unassigned')
    expect((await load()).demand).toBe(8)
    await db.put('processes', {
      ...leaf,
      parentId: group.id,
      resourceIds: [resourceId],
    })
    expect((await load()).demand).toBe(0)
    await db.put('processes', {
      ...leaf,
      ...period,
      parentId: group.id,
      resourceIds: [resourceId],
      effort: 40,
    })
    expect((await load()).demand).toBe(8)
    await configure('all')
    expect((await load()).demand).toBe(16)
    await db.put('processes', {
      ...other,
      ...period,
      resourceIds: [resourceId],
      effort: null,
    })
    expect((await load()).demand).toBe(16)
    await configure('all', 'unknown-total')
    const strict = await load()
    expect(strict).toMatchObject({ demand: null, remaining: null })
    const known = {
      ...strict,
      strictDemand: false,
      contributions: [{ processId: 'known', demand: 4, incomplete: false }],
      processIds: ['known'],
      demand: 4,
      remaining: 4,
    }
    expect(groupCapacity([known, strict], 'week', {})[0].demand).toBeNull()
    expect(combineProjectCapacity([[known], [strict]])[0].demand).toBeNull()
    expect(
      rollupResourceCapacity(
        [known, { ...strict, resourceId: 'child' }],
        [{ id: 'child', parentId: resourceId }],
      )[0].demand,
    ).toBeNull()
  } finally {
    await api.dispose()
    await db.delete()
  }
})
