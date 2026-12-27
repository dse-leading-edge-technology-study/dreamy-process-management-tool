import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { WorkspaceDatabase } from './database'
import { createStubApi } from './stub'
import { syntheticUser } from './seed'
import type { Version } from './types'
import { readVersion, storeVersion } from './versionSnapshots'

let db: WorkspaceDatabase
let api: ReturnType<typeof createStubApi>
const projectId = 'project-1'
beforeEach(async () => {
  const databaseName = crypto.randomUUID()
  db = new WorkspaceDatabase(databaseName)
  await db.initialize()
  api = createStubApi({ databaseName })
})
afterEach(async () => {
  db.close()
  await api.dispose()
})

async function policy(values: Record<string, number | boolean>) {
  const master = (await db.read('masters', 'master-version-policy'))!
  await db.put('masters', {
    ...master,
    values: { ...master.values, ...values },
  })
}
async function edits(count: number) {
  let process = await api.get('processes', 'process-1-3')
  for (let index = 1; index <= count; index++) {
    process = await api.update('processes', process.id, {
      version: process.version,
      name: process.name,
      description: 'Revision ' + index,
      reason: 'Review ' + index,
    })
  }
  return (
    await api.list('versions', { projectId, sort: 'number', direction: 'asc' })
  ).items
}

it('filters edit records before pagination, reconstructs arbitrary edits and preserves a promoted baseline', async () => {
  await policy({ intervalChanges: 4 })
  const versions = await edits(8)
  expect(versions).toHaveLength(9)
  const keys = {
    projectId,
    keyVersionsOnly: true,
    sort: 'number',
    direction: 'desc' as const,
    limit: 1,
  }
  expect(await api.list('versions', keys)).toMatchObject({
    total: 1,
    items: [{ number: 1 }],
  })
  for (let index = 1; index <= 8; index++) {
    const version = versions[index]
    const stored = await db.entities.get('versions:' + version.id)
    if (index % 4 === 0) expect(stored?.snapshotBase).toBeUndefined()
    else {
      expect(stored?.snapshotBase?.id).toBe(versions[index - (index % 4)].id)
      expect((stored?.entity as Version).snapshot.processes).toHaveLength(1)
    }
    const resolved = await api.get('versions', version.id)
    expect(resolved).toEqual(version)
    expect(resolved.snapshot.processes).toHaveLength(5)
    expect(
      resolved.snapshot.processes.find((row) => row.id === 'process-1-3')?.names
        .en,
    ).toBe('Assembly')
    expect(
      resolved.snapshot.processes.find((row) => row.id === 'process-1-3')
        ?.description,
    ).toBe('Revision ' + index)
    expect(resolved.edit).toMatchObject({
      actorId: syntheticUser.id,
      actorName: syntheticUser.name,
      resource: 'processes',
      entityId: 'process-1-3',
      name: '組立',
      fields: ['description'],
      reason: 'Review ' + index,
    })
  }
  const selected = versions[3]
  expect(
    await api.compareVersions(projectId, selected.id, versions[6].id),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        entityId: 'process-1-3',
        before: expect.objectContaining({ description: 'Revision 3' }),
        after: expect.objectContaining({ description: 'Revision 6' }),
      }),
    ]),
  )
  await api.update('versions', selected.id, {
    version: selected.version,
    baseline: true,
  })
  const first = await api.list('versions', keys)
  expect(first).toMatchObject({
    total: 2,
    items: [{ id: selected.id, snapshot: selected.snapshot }],
  })
  const next = await api.list('versions', {
    ...keys,
    cursor: first.nextCursor!,
  })
  expect(next).toMatchObject({ total: 2, items: [{ number: 1 }] })
  await expect(
    api.list('versions', {
      ...keys,
      keyVersionsOnly: false,
      cursor: first.nextCursor!,
    }),
  ).rejects.toMatchObject({ problem: { code: 'invalid-cursor' } })
})

it('stores additions, removals and editable attributes relative to a complete checkpoint', async () => {
  await policy({ intervalChanges: 20 })
  const process = await api.get('processes', 'process-1-3')
  const updated = await api.update('processes', process.id, {
    version: process.version,
    attributes: { ...process.attributes, quantity: 7 },
  })
  const removed = await api.delete('processes', process.id, updated.version)
  await api.restore('processes', process.id, removed.version)
  const versions = (
    await api.list('versions', { projectId, sort: 'number', direction: 'asc' })
  ).items
  expect(versions.map((row) => row.edit?.action)).toEqual([
    undefined,
    'update',
    'delete',
    'restore',
  ])
  expect(versions[1].edit?.fields).toEqual(['attributes.quantity'])
  expect(
    versions[2].snapshot.processes.some((row) => row.id === process.id),
  ).toBe(false)
  expect(
    versions[3].snapshot.processes.find((row) => row.id === process.id)
      ?.attributes.quantity,
  ).toBe(7)
  expect(
    versions[2].snapshot.wbs.find((row) => row.id === process.wbsId)
      ?.processIds,
  ).not.toContain(process.id)
  expect(
    versions[3].snapshot.wbs.find((row) => row.id === process.wbsId)
      ?.processIds,
  ).toContain(process.id)
  expect(
    versions[0].snapshot.processes.find((row) => row.id === process.id),
  ).toMatchObject({ attributes: process.attributes })
})

it('uses the published policy for future edits while retaining pre-upgrade versions and custom settings', async () => {
  const original = await db.read('versions', 'version-1-1')
  const master = (await db.read('masters', 'master-version-policy'))!
  await db.put('masters', {
    ...master,
    schema: master.schema?.filter(
      (field) => !['publishEdits', 'intervalChanges'].includes(field.id),
    ),
    values: { ...master.values, intervalDays: 3 },
  })
  await db.metadata.put({ key: 'schemaVersion', value: 13 })
  await db.initialize()
  const migrated = await db.read('masters', master.id)
  expect(migrated?.values.intervalDays).toBe(3)
  expect(migrated?.schema?.map((item) => item.id)).toEqual(
    expect.arrayContaining(['publishEdits', 'intervalChanges']),
  )
  expect(await db.read('versions', 'version-1-1')).toEqual(original)
  await policy({ publishEdits: true })
  const [, version] = await edits(1)
  expect(
    (await api.list('versions', { projectId, keyVersionsOnly: true })).total,
  ).toBe(2)
  expect(
    (await db.entities.get('versions:' + version.id))?.snapshotBase,
  ).toBeUndefined()
})

it('takes complete snapshots at the day boundary and fails closed if a referenced base goes missing', async () => {
  const [original, edited] = await edits(1)
  const base = { ...original, updatedAt: '2026-12-27T14:59:00.000Z' }
  const next = {
    ...edited,
    edit: { ...edited.edit!, occurredAt: '2026-12-27T15:00:00.000Z' },
  }
  expect(storeVersion(next, base, {}).snapshotBase).toBeUndefined()
  const delta = storeVersion(next, base, { intervalDays: 2 })
  expect(delta.snapshotBase?.id).toBe(base.id)
  expect(() => readVersion(delta, undefined)).toThrow()
  expect(() =>
    readVersion(delta, {
      key: 'versions:' + base.id,
      resource: 'versions',
      entity: { ...base, projectId: 'project-2' },
    }),
  ).toThrow()
})
