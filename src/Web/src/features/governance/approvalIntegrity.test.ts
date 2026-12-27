import 'fake-indexeddb/auto'
import { afterEach, expect, it } from 'vitest'
import { WorkspaceDatabase } from '../../shared/api/database'
import { createStubApi } from '../../shared/api/stub'
import { decideProposal } from './workflow'

const projectId = 'project-1'
const assembly = 'process-1-3'
const testing = 'process-1-4'
let api: ReturnType<typeof createStubApi>

async function independentTasks() {
  const name = crypto.randomUUID()
  const database = new WorkspaceDatabase(name)
  await database.initialize()
  const process = (await database.read('processes', testing))!
  await database.put('processes', { ...process, dependencies: [] })
  database.close()
  api = createStubApi({ databaseName: name })
}

afterEach(async () => api?.dispose())

async function addDependency(processId: string, predecessorId: string) {
  const { version } = await api.get('projects', projectId)
  const preview = await api.previewChange({
    projectId,
    baseVersion: version,
    edits: [],
    aggregateParent: false,
    reason: 'Add dependency',
    dependencies: [{ processId, predecessorId, type: 'FS', lag: 0 }],
  })
  return api.submitChange({
    previewId: preview.id,
    reason: 'Add dependency',
    idempotencyKey: crypto.randomUUID(),
  })
}

it('allows independent approvals but rejects a cycle introduced by combining two valid proposals', async () => {
  await independentTasks()
  const first = await addDependency(assembly, testing)
  const second = await addDependency(testing, assembly)
  await decideProposal(api, first, 'approve', 'Accepted')
  const before = await api.get('processes', testing)
  await expect(
    decideProposal(api, second, 'approve', 'Accepted'),
  ).rejects.toMatchObject({
    problem: {
      status: 409,
      code: 'schedule-invalid-process',
      errors: { process: [before.name] },
    },
  })
  const revision = (await api.get('projects', projectId)).version
  await expect(
    decideProposal(
      api,
      second,
      'approve',
      'Reconfirmed',
      crypto.randomUUID(),
      revision,
    ),
  ).rejects.toMatchObject({
    problem: { status: 409, code: 'schedule-invalid-process' },
  })
  expect(await api.get('processes', testing)).toEqual(before)
  expect((await api.get('changes', second.id)).status).toBe('pending')
  expect(
    (await decideProposal(api, second, 'return', 'Revise dependency')).status,
  ).toBe('returned')
})

it('does not restore a link to a predecessor deleted after preview', async () => {
  await independentTasks()
  const proposal = await addDependency(assembly, testing)
  const predecessor = await api.get('processes', testing)
  await api.delete('processes', predecessor.id, predecessor.version)
  const before = await api.get('processes', assembly)
  await expect(
    decideProposal(api, proposal, 'approve', 'Accepted'),
  ).rejects.toMatchObject({
    problem: {
      status: 409,
      code: 'schedule-invalid-process',
      errors: { process: [before.name] },
    },
  })
  expect(await api.get('processes', assembly)).toEqual(before)
  expect(
    (await decideProposal(api, proposal, 'return', 'Missing predecessor'))
      .status,
  ).toBe('returned')
})

it('keeps an imported deletion pending when a new dependency points at the proposed removal', async () => {
  await independentTasks()
  const target = await api.get('processes', 'process-1-5')
  const job = await api.createImport({
    projectId,
    format: 'xlsx',
    name: 'Delete row',
    idempotencyKey: crypto.randomUUID(),
    rows: [
      {
        action: 'delete',
        id: target.id,
        version: target.version,
        code: target.code,
      },
    ],
  })
  const committed = await api.commitImport(job.id, job.version)
  const proposal = await api.get('changes', committed.rows[0].approvalId!)
  const dependency = await addDependency(assembly, target.id)
  await decideProposal(api, dependency, 'approve', 'Accepted')
  await expect(
    decideProposal(api, proposal, 'approve', 'Accepted'),
  ).rejects.toMatchObject({
    problem: {
      status: 409,
      code: 'schedule-invalid-process',
      errors: { process: [target.name] },
    },
  })
  expect((await api.get('processes', target.id)).deletedAt).toBeFalsy()
  expect((await api.get('jobs', job.id)).rows[0].status).toBe('pending')
  expect(
    (await decideProposal(api, proposal, 'return', 'Now referenced')).status,
  ).toBe('returned')
})
