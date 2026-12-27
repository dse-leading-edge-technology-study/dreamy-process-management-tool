import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { WorkspaceDatabase } from './database'
import { createStubApi, type StubApi } from './stub'

describe('recoverable project and WBS deletion', () => {
  let db: WorkspaceDatabase
  let api: StubApi
  beforeEach(async () => {
    const databaseName = crypto.randomUUID()
    db = new WorkspaceDatabase(databaseName)
    await db.initialize()
    api = createStubApi({ databaseName })
  })
  afterEach(async () => {
    await api.dispose()
    await db.delete()
  })
  async function allowCascade() {
    const policy = (await db.read('masters', 'master-version-policy'))!
    await db.put('masters', {
      ...policy,
      values: { ...policy.values, projectDeletion: 'cascade' },
    })
  }
  async function newTask(
    name: string,
    parentId: string | null = null,
    dependencies: string[] = [],
  ) {
    return api.create('wbs', {
      name,
      names: { ja: name, en: name },
      description: '',
      projectId: 'project-1',
      code: '',
      kind: 'task',
      order: 9,
      startDate: null,
      endDate: null,
      status: 'open',
      progress: 0,
      assigneeIds: [],
      processIds: [],
      progressBasis: '',
      comments: [],
      parentId,
      dependencies,
    })
  }
  it('blocks populated projects by default, including while the allow policy is a draft', async () => {
    const policy = await api.get('masters', 'master-version-policy')
    expect(policy.values.projectDeletion).toBe('reject')
    await api.update('masters', policy.id, {
      version: policy.version,
      values: { ...policy.values, projectDeletion: 'cascade' },
    })
    const project = await api.get('projects', 'project-1')
    expect(await api.getDeletionImpact('projects', project.id)).toMatchObject({
      processes: 5,
      tasks: 5,
      blockedBy: 'project-has-processes',
    })
    await expect(
      api.delete('projects', project.id, project.version),
    ).rejects.toMatchObject({ problem: { code: 'project-has-processes' } })
    expect(
      (await api.list('processes', { projectId: project.id })).items,
    ).toHaveLength(5)
  })
  it('marks only live processes deleted and restores exactly that batch, preserving WBS and relationship data', async () => {
    const prior = await api.get('processes', 'process-1-5')
    const previouslyDeleted = await api.delete(
      'processes',
      prior.id,
      prior.version,
    )
    const linked = (await db.read('processes', 'process-1-4'))!
    const project = await api.get('projects', 'project-1')
    await allowCascade()
    expect(await api.getDeletionImpact('projects', project.id)).toMatchObject({
      processes: 4,
      tasks: 5,
      blockedBy: undefined,
    })
    const removed = await api.delete('projects', project.id, project.version)
    expect((await db.read('processes', linked.id))?.deletedAt).toBe(
      removed.deletedAt,
    )
    expect((await api.list('wbs', { projectId: project.id })).items).toEqual([])
    expect(
      (
        await api.list('processes', {
          projectId: project.id,
          includeDeleted: true,
        })
      ).items,
    ).toEqual([])
    expect(
      (await api.list('projects', { includeDeleted: true })).items.find(
        (row) => row.id === project.id,
      )?.deletedAt,
    ).toBe(removed.deletedAt)
    expect(await api.getDeletionImpact('projects', project.id)).toMatchObject({
      deleted: true,
      processes: 4,
    })
    await expect(
      api.restore('projects', project.id, project.version),
    ).rejects.toMatchObject({ problem: { status: 412 } })
    await api.dispose()
    api = createStubApi({ databaseName: db.name })
    await api.restore('projects', project.id, removed.version)
    expect(await api.get('processes', linked.id)).toMatchObject({
      dependencies: linked.dependencies,
      wbsId: linked.wbsId,
      version: linked.version + 2,
    })
    expect((await api.get('wbs', linked.wbsId!)).processIds).toContain(
      linked.id,
    )
    expect(
      (await api.getProcessHistory(linked.id))
        .map((entry) => entry.action)
        .sort(),
    ).toEqual(['delete', 'restore'])
    expect((await db.read('processes', prior.id))?.deletedAt).toBe(
      previouslyDeleted.deletedAt,
    )
    await expect(api.get('processes', prior.id)).rejects.toMatchObject({
      problem: { status: 404 },
    })
    expect(
      (await api.list('processes', { projectId: 'project-2' })).items,
    ).toHaveLength(5)
  })
  it('prevents a project restore from reusing a globally reserved code, including when the conflict arose after preview', async () => {
    await allowCascade()
    const policy = (await db.all('masters')).find(
      (row) => row.kind === 'progress-policy' && row.status === 'published',
    )!
    await db.put('masters', {
      ...policy,
      values: { ...policy.values, duplicateCode: 'all-projects' },
    })
    const project = await api.get('projects', 'project-1')
    const original = await api.get('processes', 'process-1-5')
    const removed = await api.delete('projects', project.id, project.version)
    expect(
      (await api.getDeletionImpact('projects', project.id)).blockedBy,
    ).toBeUndefined()
    const other = await api.get('processes', 'process-2-3')
    const edited = await api.update('processes', other.id, {
      version: other.version,
      code: ' ' + original.code + ' ',
    })
    await expect(
      api.restore('projects', project.id, removed.version),
    ).rejects.toMatchObject({
      problem: { status: 422, code: 'duplicate-process-code' },
    })
    expect(await api.getDeletionImpact('projects', project.id)).toMatchObject({
      blockedBy: 'duplicate-process-code',
      duplicateCode: original.code,
    })
    expect((await db.read('projects', project.id))?.deletedAt).toBe(
      removed.deletedAt,
    )
    for (const process of (await db.all('processes')).filter(
      (row) => row.projectId === project.id,
    ))
      expect(process.deletedAt).toBe(removed.deletedAt)
    await api.update('processes', edited.id, {
      version: edited.version,
      code: other.code,
    })
    await api.restore('projects', project.id, removed.version)
    expect((await api.get('processes', original.id)).code).toBe(original.code)
  })
  it('rejects stale batches atomically instead of partially restoring a project', async () => {
    await allowCascade()
    const project = await api.get('projects', 'project-1')
    const removed = await api.delete('projects', project.id, project.version)
    const last = (await db.read('processes', 'process-1-5'))!
    await db.put('processes', { ...last, version: last.version + 1 })
    await expect(
      api.restore('projects', project.id, removed.version),
    ).rejects.toMatchObject({ problem: { code: 'stale-change-set' } })
    expect((await db.read('projects', project.id))?.deletedAt).toBe(
      removed.deletedAt,
    )
    expect((await db.read('processes', 'process-1-1'))?.deletedAt).toBe(
      removed.deletedAt,
    )
  })
  it('counts descendants, linked processes and dependent tasks; prevents orphaned tasks in either direction', async () => {
    expect(await api.getDeletionImpact('wbs', 'wbs-1-1')).toMatchObject({
      tasks: 4,
      processes: 1,
      blockedBy: 'has-children',
    })
    const parent = await newTask('Parent')
    const child = await newTask('Child', parent.id)
    const leaf = await newTask('Leaf', child.id)
    const next = await newTask('Next', null, [leaf.id])
    expect(await api.getDeletionImpact('wbs', parent.id)).toMatchObject({
      tasks: 2,
      blockedBy: 'has-children',
    })
    expect(await api.getDeletionImpact('wbs', leaf.id)).toMatchObject({
      dependents: 1,
      blockedBy: 'in-use',
    })
    await expect(
      api.delete('wbs', leaf.id, leaf.version),
    ).rejects.toMatchObject({ problem: { code: 'in-use' } })
    const deletedNext = await api.delete('wbs', next.id, next.version)
    const deletedLeaf = await api.delete('wbs', leaf.id, leaf.version)
    const deletedChild = await api.delete('wbs', child.id, child.version)
    await expect(
      api.restore('wbs', leaf.id, deletedLeaf.version),
    ).rejects.toMatchObject({ problem: { code: 'missing-task-reference' } })
    await expect(
      api.restore('wbs', next.id, deletedNext.version),
    ).rejects.toMatchObject({ problem: { code: 'missing-task-reference' } })
    await api.restore('wbs', child.id, deletedChild.version)
    const restored = await api.restore('wbs', leaf.id, deletedLeaf.version)
    expect(restored.parentId).toBe(child.id)
    await api.restore('wbs', next.id, deletedNext.version)
    expect((await api.get('wbs', next.id)).dependencies).toEqual([leaf.id])
  })
  it('checks assignment, roles, state and current version for both preview and mutation', async () => {
    const task = await newTask('Private')
    const deleted = await api.delete('wbs', task.id, task.version)
    await expect(
      api.delete('wbs', task.id, deleted.version),
    ).rejects.toMatchObject({ problem: { status: 412 } })
    api.setScenario({ roles: ['guest'] })
    await expect(
      api.getDeletionImpact('projects', 'project-1'),
    ).rejects.toMatchObject({ problem: { status: 403 } })
    await expect(api.delete('projects', 'project-1', 1)).rejects.toMatchObject({
      problem: { status: 403 },
    })
    await expect(
      api.restore('wbs', task.id, deleted.version),
    ).rejects.toMatchObject({ problem: { status: 403 } })
    api.setScenario({ projectIds: ['project-2'] })
    await expect(api.getDeletionImpact('wbs', task.id)).rejects.toMatchObject({
      problem: { status: 404 },
    })
    await expect(
      api.restore('wbs', task.id, deleted.version),
    ).rejects.toMatchObject({ problem: { status: 404 } })
  })
})
