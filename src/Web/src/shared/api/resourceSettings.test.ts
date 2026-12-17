import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createStubApi, type StubApi } from './stub'
import type { Master, ResourceKind } from './types'
import { defaultHierarchy } from './resourceLevels'

let api: StubApi
beforeEach(() => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
})
afterEach(() => api.dispose())

async function request(master: Master) {
  const trial = await api.trialMaster(master.id, master.version, {})
  expect(trial.errors).toEqual({})
  return api.requestMasterPublication({
    masterId: master.id,
    version: master.version,
    trialId: trial.id,
    reason: 'Publish',
    idempotencyKey: crypto.randomUUID(),
  })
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

it('does not expose private publication requests or resources of deleted projects and bumps runtime versions', async () => {
  const master = await create('private', 'group', null, 'project-1')
  const pending = await request(master)
  api.setScenario({ projectIds: ['project-2'] })
  await expect(api.get('changes', pending.id)).rejects.toMatchObject({
    problem: { status: 404 },
  })
  api.setScenario({})
  const published = await publish(await create('line', 'group'))
  const row = await api.get('masters', 'line')
  await api.delete('masters', row.id, row.version)
  const deleted = await api.list('masters', { includeDeleted: true })
  await api.restore(
    'masters',
    row.id,
    deleted.items.find((item) => item.id === row.id)!.version,
  )
  expect((await api.get('resources', row.id)).version).toBe(
    published.version + 2,
  )
  const project = await api.get('projects', 'project-1')
  await api.delete('projects', project.id, project.version)
  await expect(api.get('masters', 'resource-1')).rejects.toMatchObject({
    problem: { status: 404 },
  })
})
