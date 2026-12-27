import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createStubApi, type StubApi } from './stub'
import type { Master, ResourceKind } from './types'
import { defaultHierarchy } from './resourceLevels'
import { WorkspaceDatabase } from './database'
import { syntheticUser } from './seed'

let api: StubApi
let databaseName: string
beforeEach(() => {
  databaseName = crypto.randomUUID()
  api = createStubApi({ databaseName })
})
afterEach(() => api.dispose())

async function publicationInput(master: Master) {
  const trial = await api.trialMaster(master.id, master.version, {})
  expect(trial.errors).toEqual({})
  return {
    masterId: master.id,
    version: master.version,
    trialId: trial.id,
    reason: 'Publish',
    idempotencyKey: crypto.randomUUID(),
  }
}
async function request(master: Master) {
  return api.requestMasterPublication(await publicationInput(master))
}
async function publish(master: Master) {
  const change = await request(master)
  await api.decideChange({
    changeId: change.id,
    version: change.version,
    decision: 'approve',
    reason: 'Approved',
  })
  return api.get('resources', master.id)
}
async function create(
  id: string,
  resourceType: ResourceKind,
  parentId: string | null = null,
  projectId?: string,
) {
  return api.create('masters', {
    id,
    name: id,
    names: { ja: id, en: id },
    code: id,
    kind: 'resource',
    description: '',
    status: 'draft',
    workingWeekdays: [],
    holidays: [],
    unit: 'h',
    values: {
      resourceType,
      parentId,
      unit: 'h',
      capacity: 8,
      calendarId: 'calendar-standard',
      ...(projectId && { projectId }),
    },
  })
}
async function move(id: string, parentId: string) {
  const master = await api.get('masters', id)
  return api.update('masters', id, {
    version: master.version,
    values: { ...master.values, parentId },
  })
}
async function definition() {
  return (await api.getMasterDefinitions()).find(
    (item) => item.kind === 'resource',
  )!
}
const withoutCell = defaultHierarchy.levels.filter(
  (level) => level.code !== 'cell',
)

it('publishes all five levels and equipment, assigns a new resource, and protects active assignments', async () => {
  expect((await definition()).resourceHierarchy).toEqual(defaultHierarchy)
  let parent: string | null = null
  for (const { code } of defaultHierarchy.levels) {
    const resource = await publish(await create(code, code, parent))
    expect(resource).toMatchObject({ kind: code, parentId: parent })
    parent = resource.id
    expect(
      await publish(await create('machine-' + code, 'machine', parent)),
    ).toMatchObject({ parentId: parent, kind: 'machine' })
  }
  const process = await api.get('processes', 'process-1-3')
  const assigned = await api.update('processes', process.id, {
    version: process.version,
    resourceIds: ['machine-user'],
  })
  expect(assigned.resourceIds).toEqual(['machine-user'])
  const item = await api.get('masters', 'machine-user')
  await expect(
    api.delete('masters', item.id, item.version),
  ).rejects.toMatchObject({ problem: { code: 'in-use' } })
})

it('requires administrative rights, validates levels and checks settings versions', async () => {
  api.setScenario({ roles: ['employee'], basicRoles: ['master-manager'] })
  expect((await definition()).canConfigureHierarchy).toBe(false)
  await expect(
    api.saveResourceHierarchy(defaultHierarchy),
  ).rejects.toMatchObject({ problem: { status: 403 } })
  api.setScenario({})
  for (const levels of [[], [...withoutCell, withoutCell[0]]])
    await expect(
      api.saveResourceHierarchy({ ...defaultHierarchy, levels }),
    ).rejects.toMatchObject({ problem: { status: 422 } })
  const saved = await api.saveResourceHierarchy({
    ...defaultHierarchy,
    tree: 'separate',
    levels: [{ code: 'level-line', names: { ja: ' ライン ', en: 'Line' } }],
    removal: 'keep',
  })
  expect(
    (await definition()).fields
      .find((field) => field.id === 'resourceType')
      ?.options?.map((option) => option.names.ja),
  ).toEqual(['ライン', '機械'])
  expect((await definition()).resourceHierarchy).toEqual(saved)
  await expect(
    api.saveResourceHierarchy(defaultHierarchy),
  ).rejects.toMatchObject({ problem: { status: 412 } })
  expect(await publish(await create('line', 'level-line'))).toMatchObject({
    kind: 'level-line',
  })
})

it('refuses occupied levels by default and preserves existing resources when keeping a level', async () => {
  const draft = await create('workcell', 'cell')
  const input = { ...defaultHierarchy, levels: withoutCell }
  await expect(api.saveResourceHierarchy(input)).rejects.toMatchObject({
    problem: { code: 'resource-level-in-use' },
  })
  expect((await definition()).resourceHierarchy).toEqual(defaultHierarchy)
  const saved = await api.saveResourceHierarchy({ ...input, removal: 'keep' })
  expect(saved.retired[0].code).toBe('cell')
  await expect(create('new-cell', 'cell')).rejects.toMatchObject({
    problem: { status: 422 },
  })
  await publish(draft)
  expect(await api.get('resources', 'workcell')).toMatchObject({ kind: 'cell' })
  expect(
    (await definition()).fields
      .find((field) => field.id === 'resourceType')
      ?.options?.some((item) => item.code === 'cell'),
  ).toBe(false)
})

it('promotes children and updates both draft and live links without deleting assigned resources', async () => {
  await publish(await create('team', 'group'))
  await publish(await create('workcell', 'cell', 'team'))
  await publish(await create('worker', 'user', 'workcell'))
  const draft = await move('worker', 'workcell')
  await api.saveResourceHierarchy({
    ...defaultHierarchy,
    levels: withoutCell,
    removal: 'promote',
  })
  expect(await api.get('masters', 'worker')).toMatchObject({
    version: draft.version + 1,
    values: { parentId: 'team' },
    draftValues: { parentId: 'team' },
    draft: { values: { parentId: 'team' } },
  })
  expect(await api.get('resources', 'worker')).toMatchObject({
    parentId: 'team',
  })
  expect(await api.get('resources', 'workcell')).toMatchObject({
    kind: 'group',
  })
})

it('checks both scopes on publication and inherits access only on a move', async () => {
  await publish(await create('private', 'department', null, 'project-1'))
  await publish(await create('staff', 'user'))
  await api.saveResourceHierarchy({ ...defaultHierarchy, move: 'inherit' })
  const moved = await publish(await move('staff', 'private'))
  expect(moved.projectId).toBe('project-1')
  api.setScenario({ projectIds: ['project-2'] })
  await expect(api.get('masters', 'staff')).rejects.toMatchObject({
    problem: { status: 404 },
  })
  expect(
    (await api.list('resources', { projectId: 'project-2' })).items.some(
      (row) => row.id === 'staff',
    ),
  ).toBe(false)
  expect(
    (await api.list('changes')).items
      .flatMap((change) => change.diffs)
      .some((diff) => diff.entityId === 'private'),
  ).toBe(false)
  api.setScenario({})
  expect(
    (await publish(await move('staff', 'resource-person-1'))).projectId,
  ).toBeNull()
})

it('restricts publication lists, reads, decisions and retries to the resource project', async () => {
  const input = await publicationInput(
    await create('private', 'group', null, 'project-2'),
  )
  const pending = await api.requestMasterPublication(input)
  const shared = await request(await create('shared', 'group'))
  const decision = {
    changeId: pending.id,
    version: pending.version,
    decision: 'approve' as const,
    reason: 'Approved',
  }
  const notFound = { problem: { status: 404 } }
  api.setScenario({ roles: ['approver'], projectIds: ['project-1'] })
  const ids = (await api.list('changes')).items.map((row) => row.id)
  expect(ids).toContain(shared.id)
  expect(ids).not.toContain(pending.id)
  await expect(api.get('changes', pending.id)).rejects.toMatchObject(notFound)
  await expect(api.decideChange(decision)).rejects.toMatchObject(notFound)
  await expect(
    api.getOperationReceipt(input.idempotencyKey),
  ).rejects.toMatchObject(notFound)
  api.setScenario({ roles: ['admin'], projectIds: ['project-1'] })
  await expect(api.requestMasterPublication(input)).rejects.toMatchObject(
    notFound,
  )

  api.setScenario({ roles: ['approver'], projectIds: ['project-2'] })
  expect((await api.get('changes', pending.id)).status).toBe('pending')
  expect((await api.decideChange(decision)).status).toBe('approved')
})

it('keeps saved project-specific choices out of shared publication snapshots', async () => {
  const shared = await api.get('masters', 'resource-person-1')
  const parent = (await definition()).fields.find(
    (field) => field.id === 'parentId',
  )!
  const draft = await api.update('masters', shared.id, {
    version: shared.version,
    schema: [
      {
        ...parent,
        type: 'select',
        options: [
          {
            code: 'resource-2',
            names: { ja: '他案件の班', en: 'Private team' },
          },
        ],
      },
    ],
  })
  const input = await publicationInput(draft)
  const pending = await api.requestMasterPublication(input)
  expect(pending.diffs).toHaveLength(2)
  expect(JSON.stringify(pending.diffs)).not.toContain('Private team')

  // Older databases contain the original form choices in both copies.
  const legacy = structuredClone(pending)
  const diff = legacy.diffs.find((item) => item.resource === 'masters')!
  diff.before = draft
  diff.after = { ...(diff.after as Master), schema: draft.draft!.schema }
  const db = new WorkspaceDatabase(databaseName)
  try {
    await db.put('changes', legacy)
    const key = `operation:${syntheticUser.id}:${input.idempotencyKey}`
    const stored = (await db.metadata.get(key))!.value as {
      fingerprint: string
    }
    await db.metadata.put({ key, value: { ...stored, result: legacy } })
  } finally {
    db.close()
  }

  api.setScenario({ roles: ['approver'], projectIds: ['project-1'] })
  const change = await api.get('changes', pending.id)
  expect(change.diffs).toEqual(pending.diffs)
  const listed = (await api.list('changes')).items.find(
    (item) => item.id === pending.id,
  )
  expect(listed?.diffs).toEqual(pending.diffs)
  const receipt = await api.getOperationReceipt(input.idempotencyKey)
  expect(receipt.result).toEqual(pending)
  api.setScenario({ roles: ['admin'], projectIds: ['project-1'] })
  expect(await api.requestMasterPublication(input)).toEqual(pending)
})

it('rejects stale runtime restores and deletes after the corresponding master changes', async () => {
  const published = await publish(await create('line', 'group'))
  const row = await api.get('masters', published.id)
  const removed = await api.delete('masters', row.id, row.version)
  const deleted = (
    await api.list('resources', { includeDeleted: true })
  ).items.find((item) => item.id === row.id)!
  expect(deleted).toMatchObject({
    version: published.version + 1,
    deletedAt: removed.deletedAt,
  })
  const conflict = { problem: { status: 412, code: 'version-conflict' } }
  await expect(
    api.restore('resources', row.id, published.version),
  ).rejects.toMatchObject(conflict)
  await expect(api.get('resources', row.id)).rejects.toMatchObject({
    problem: { status: 404 },
  })
  await api.restore('masters', row.id, removed.version)
  await expect(
    api.delete('resources', row.id, deleted.version),
  ).rejects.toMatchObject(conflict)
  expect(await api.get('resources', row.id)).toMatchObject({
    version: deleted.version + 1,
    deletedAt: null,
  })
})

it('hides masters, inherited drafts and publication requests while their project is deleted', async () => {
  const project = await api.get('projects', 'project-1')
  // Explicitly enable deletion of a populated project for this visibility test.
  const db = new WorkspaceDatabase(databaseName)
  await db.initialize()
  const policy = (await db.read('masters', 'master-version-policy'))!
  await db.put('masters', {
    ...policy,
    values: { ...policy.values, projectDeletion: 'cascade' },
  })
  db.close()
  const child = await create('draft-child', 'cell', 'resource-1')
  const nested = await create('draft-nested', 'user', child.id)
  const pending = await request(child)
  const ids = ['resource-1', child.id, nested.id]
  api.setScenario({ projectIds: [project.id] })
  const deleted = await api.delete('projects', project.id, project.version)
  const listed = (
    await api.list('masters', { includeDeleted: true })
  ).items.map((row) => row.id)
  expect(listed).toContain('resource-person-1')
  for (const id of ids) {
    expect(listed).not.toContain(id)
    await expect(api.get('masters', id)).rejects.toMatchObject({
      problem: { status: 404 },
    })
  }
  await expect(api.get('changes', pending.id)).rejects.toMatchObject({
    problem: { status: 404 },
  })
  await api.restore('projects', project.id, deleted.version)
  for (const id of ids)
    expect((await api.get('masters', id)).resourceProjectId).toBe(project.id)
  expect((await api.get('changes', pending.id)).status).toBe('pending')
})
