import 'fake-indexeddb/auto'
import { beforeEach, afterEach, expect, it } from 'vitest'
import { createStubApi } from './stub'
import type { AlertResponseChanges } from './types'

let api: ReturnType<typeof createStubApi>
beforeEach(() => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
})
afterEach(async () => {
  await api.dispose()
})
async function select() {
  const rows = (await api.list('alerts', { limit: 100 })).items
  return rows.slice(0, 10).map(({ id, version }) => ({ id, version }))
}
it('updates ten alerts at once, retains previous notes and leaves unedited fields in place', async () => {
  const targets = await select()
  expect(targets).toHaveLength(10)
  const changes = {
    status: 'acknowledged' as const,
    assigneeId: 'user-local',
    dueDate: '2027-01-11',
    note: 'Inspection',
  }
  const updated = await api.updateAlertResponses({ targets, changes })
  expect(updated).toHaveLength(10)
  for (const row of updated) {
    expect(row).toMatchObject({
      ...changes,
      responseHistory: [
        {
          actorId: 'user-local',
          actorName: 'Workspace User',
          changedAt: expect.any(String),
          changes,
        },
      ],
    })
  }
  const mine = await api.list('alerts', { status: 'assigned-to-me' })
  expect(mine.total).toBe(10)
  const [first, second] = updated
  await api.updateAlertResponses({
    targets: [first, second],
    changes: { assigneeId: 'resource-person-1' },
  })
  expect((await api.list('alerts', { status: 'assigned-to-me' })).total).toBe(8)
  const one = await api.get('alerts', first.id)
  const closed = await api.transitionAlert(first.id, one.version, 'resolved')
  expect(closed).toMatchObject({
    status: 'resolved',
    note: changes.note,
    dueDate: changes.dueDate,
    resolvedAt: expect.any(String),
  })
  expect(closed.responseHistory?.map((entry) => entry.changes)).toEqual([
    changes,
    { assigneeId: 'resource-person-1' },
    { status: 'resolved' },
  ])
  expect(
    (await api.list('alerts', { status: 'unresolved' })).items.some(
      (row) => row.id === first.id,
    ),
  ).toBe(false)
  const [cleared] = await api.updateAlertResponses({
    targets: [closed],
    changes: { assigneeId: null, dueDate: null, note: '', status: 'open' },
  })
  expect(cleared).toMatchObject({
    resolvedAt: null,
    assigneeId: null,
    dueDate: null,
    note: '',
  })
})
it('checks every revision and scope before writing and rejects duplicate selections', async () => {
  const targets = await select()
  const first = await api.get('alerts', targets[0].id)
  const changes = { note: 'Review' }
  for (const [last, status] of [
    [{ ...targets[9], version: 10001 }, 412],
    [targets[0], 422],
    [{ id: 'gone', version: 1 }, 404],
  ] as const) {
    await expect(
      api.updateAlertResponses({ targets: [targets[0], last], changes }),
    ).rejects.toMatchObject({ problem: { status } })
    expect(await api.get('alerts', first.id)).toEqual(first)
  }
  api.setScenario({ roles: ['guest'] })
  await expect(
    api.updateAlertResponses({ targets, changes }),
  ).rejects.toMatchObject({ problem: { status: 403 } })
  api.setScenario({ projectIds: [] })
  await expect(
    api.updateAlertResponses({ targets, changes }),
  ).rejects.toMatchObject({ problem: { status: 404 } })
})
it('rejects invalid or forged updates, including non-user resources and out-of-scope assignments', async () => {
  const targets = await select()
  const first = await api.get('alerts', targets[0].id)
  const resource = await api.get('resources', 'resource-person-1')
  await api.update('resources', resource.id, {
    version: resource.version,
    projectId: 'project-2',
  })
  const target = await api.get('alerts', 'alert-1')
  for (const changes of [
    {},
    { assigneeId: 'ghost' },
    { assigneeId: resource.id },
    { dueDate: '2026-02-29' },
    { status: 'cancelled' },
    { note: 42 },
    { responseHistory: [] },
  ]) {
    await expect(
      api.updateAlertResponses({
        targets: [target],
        changes: changes as AlertResponseChanges,
      }),
    ).rejects.toMatchObject({ problem: { status: 422 } })
  }
  await expect(
    api.update('alerts', first.id, {
      version: first.version,
      responseHistory: [],
    }),
  ).rejects.toMatchObject({ problem: { status: 422 } })
  expect(await api.get('alerts', first.id)).toEqual(first)
})
