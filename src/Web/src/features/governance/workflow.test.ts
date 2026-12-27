import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { createStubApi } from '../../shared/api/stub'
import { decideProposal, requestRestore } from './workflow'

const clients: ReturnType<typeof createStubApi>[] = []
function client() {
  const api = createStubApi({ databaseName: crypto.randomUUID() })
  clients.push(api)
  return api
}
afterEach(async () => {
  for (const api of clients.splice(0)) await api.dispose()
})

async function pending(
  api: ReturnType<typeof createStubApi>,
  processId = 'process-1-3',
) {
  const project = await api.get('projects', 'project-1')
  const preview = await api.previewChange({
    projectId: project.id,
    baseVersion: project.version,
    reason: 'Move',
    edits: [
      {
        processId,
        startDate: '2026-12-01',
        endDate: '2026-12-04',
      },
    ],
  })
  return api.submitChange({
    previewId: preview.id,
    reason: 'Move',
    idempotencyKey: crypto.randomUUID(),
  })
}
describe('governance transitions', () => {
  it('approves only after server revalidation and leaves canonical values unchanged on stale approval', async () => {
    const api = client()
    const proposal = await pending(api)
    const original = await api.get('processes', 'process-1-3')
    await api.update('processes', original.id, {
      version: original.version,
      description: 'Concurrent update',
    })
    await expect(
      decideProposal(api, proposal, 'approve', 'Accepted'),
    ).rejects.toMatchObject({ problem: { status: 409 } })
    expect((await api.get('processes', original.id)).startDate).toBe(
      original.startDate,
    )
    expect((await api.get('changes', proposal.id)).status).toBe('pending')
  })
  it('approves independent proposals in sequence despite an unrelated change', async () => {
    const api = client()
    const first = await pending(api)
    const second = await pending(api, 'process-1-5')
    const row = await api.get('processes', 'process-1-4')
    await api.update('processes', row.id, {
      version: row.version,
      description: 'Keep me',
    })
    for (const proposal of [first, second]) {
      expect(
        (await decideProposal(api, proposal, 'approve', 'Reviewed')).status,
      ).toBe('approved')
    }
    expect((await api.get('processes', row.id)).description).toBe('Keep me')
  })
  it('returns without modifying canonical data and retains the decision reason', async () => {
    const api = client()
    const proposal = await pending(api)
    const original = await api.get('processes', 'process-1-3')
    const result = await decideProposal(api, proposal, 'return', 'Revise dates')
    expect(result).toMatchObject({
      status: 'returned',
      decisionReason: 'Revise dates',
    })
    expect(await api.get('processes', original.id)).toEqual(original)
  })
  it('commits the canonical schedule only through a successful approval', async () => {
    const api = client()
    const original = await api.get('processes', 'process-1-3')
    const proposal = await pending(api)
    expect((await api.get('processes', original.id)).startDate).toBe(
      original.startDate,
    )
    expect(
      (await decideProposal(api, proposal, 'approve', 'Accepted')).status,
    ).toBe('approved')
    expect((await api.get('processes', original.id)).startDate).toBe(
      '2026-12-01',
    )
  })
  it('rejects permission loss and preserves the pending proposal and canonical schedule', async () => {
    const api = client()
    const proposal = await pending(api)
    const original = await api.get('processes', 'process-1-3')
    api.setScenario({ roles: ['employee'] })
    await expect(
      decideProposal(api, proposal, 'approve', 'Accepted'),
    ).rejects.toMatchObject({ problem: { status: 403 } })
    expect((await api.get('changes', proposal.id)).status).toBe('pending')
    expect(await api.get('processes', original.id)).toEqual(original)
  })
  it('keeps an unknown decision unresolved and checks the same operation ID before retrying', async () => {
    const api = client()
    const proposal = await pending(api)
    const operationId = crypto.randomUUID()
    api.setScenario({ failure: 'unknown' })
    await expect(
      decideProposal(api, proposal, 'approve', 'Accepted', operationId),
    ).rejects.toMatchObject({ problem: { code: 'result-unknown' } })
    expect((await api.getOperationReceipt(operationId)).status).toBe('unknown')
    api.setScenario({})
    expect((await api.getOperationReceipt(operationId)).status).toBe(
      'not-found',
    )
    expect((await api.get('changes', proposal.id)).status).toBe('pending')
  })
  it('submits a restore as pending and leaves prior versions and canonical data immutable', async () => {
    const api = client()
    const version = (await api.list('versions', { projectId: 'project-1' }))
      .items[0]
    const process = await api.get('processes', 'process-1-3')
    await api.update('processes', process.id, {
      version: process.version,
      effort: 0,
    })
    const project = await api.get('projects', 'project-1')
    const original = JSON.stringify(version)
    const preview = await api.previewRestore({
      projectId: project.id,
      baseVersion: project.version,
      versionId: version.id,
      scope: 'processes',
      reason: 'Restore plan',
    })
    const result = await requestRestore(
      api,
      preview,
      'Restore plan',
      crypto.randomUUID(),
    )
    expect(result.status).toBe('pending')
    expect(JSON.stringify(await api.get('versions', version.id))).toBe(original)
    expect(await api.get('projects', project.id)).toEqual(project)
  })
})
