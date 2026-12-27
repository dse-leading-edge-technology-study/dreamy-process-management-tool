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
