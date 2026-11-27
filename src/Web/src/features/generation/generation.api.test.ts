import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { createStubApi } from '../../shared/api/stub'

const clients: ReturnType<typeof createStubApi>[] = []
afterEach(async () => {
  for (const api of clients.splice(0)) await api.dispose()
})
describe('generation API boundary', () => {
  it('returns server equal allocation with configured rounding and a conserved last-child residual', async () => {
    const api = createStubApi({
      databaseName: `generation-allocation-${crypto.randomUUID()}`,
    })
    clients.push(api)
    const project = await api.get('projects', 'project-1')
    const template = await api.get('masters', 'template-standard')
    const trial = await api.trialGeneration({
      projectId: project.id,
      baseVersion: project.version,
      templateId: template.id,
      templateVersion: template.version,
      startDate: project.startDate,
      policy: 'preserve-manual',
      effortMultiplier: 1 / Number(template.values.baseEffort),
    })
    expect(trial.generationDetails?.allocation).toMatchObject({
      method: 'equal',
      roundingUnit: 0.1,
      residualTarget: 'last',
      parentEffort: 1,
      allocatedEffort: 1,
    })
    expect(
      trial.generationDetails?.allocation?.rows.map((row) => row.effort),
    ).toEqual([0.3, 0.3, 0.4])
    expect(trial.generationDetails?.allocation?.rows[2].residual).toBeCloseTo(
      0.1,
    )
  })
  it('leaves canonical rows unchanged through trial and pending application, with provenance', async () => {
    const api = createStubApi({
      databaseName: `generation-${crypto.randomUUID()}`,
    })
    clients.push(api)
    const project = await api.get('projects', 'project-1')
    const template = await api.get('masters', 'template-standard')
    const before = await api.list('processes', { projectId: project.id })
    const trial = await api.trialGeneration({
      projectId: project.id,
      baseVersion: project.version,
      templateId: template.id,
      templateVersion: template.version,
      startDate: project.startDate,
      policy: 'preserve-manual',
      orderNumber: '00017',
      conditions: { quantity: 0 },
    })
    expect(
      (await api.list('processes', { projectId: project.id })).items,
    ).toEqual(before.items)
    expect(trial.provenance?.length).toBeGreaterThan(0)
    const pending = await api.applyGeneration({
      previewId: trial.id,
      reason: 'Verified',
      idempotencyKey: crypto.randomUUID(),
    })
    expect(pending.status).toBe('pending')
    expect(
      (await api.list('processes', { projectId: project.id })).items,
    ).toEqual(before.items)
  })
})
