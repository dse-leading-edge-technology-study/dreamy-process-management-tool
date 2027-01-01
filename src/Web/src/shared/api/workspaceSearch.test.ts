import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createStubApi, type StubApi } from './stub'

let api: StubApi
beforeEach(() => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
})
afterEach(() => api.dispose())

describe('workspace search', () => {
  it('finds process codes across projects and pages and ranks an exact code first', async () => {
    const [group] = await api.searchWorkspace({
      keyword: ' ｐＪ－２０２６－００４－３－２ ',
      limit: 2,
    })
    expect(group).toMatchObject({ kind: 'processes', total: 6 })
    expect(group.items).toHaveLength(2)
    expect(group.items[0]).toMatchObject({
      id: 'process-1x-3-2',
      project: { id: 'project-4' },
    })
    const [all] = await api.searchWorkspace({
      keyword: '００４-３-２',
      limit: 10,
    })
    expect(all.items).toHaveLength(6)
    expect(
      (await api.searchWorkspace({ keyword: 'BASIC ＤＥＳＩＧＮ' }))[0].total,
    ).toBe(31)
    expect(
      (await api.searchWorkspace({ keyword: '作業班 ２' }))[0].items[0].id,
    ).toBe('resource-2')
  })

  it('searches customer, order and production numbers and returns only document metadata', async () => {
    const original = await api.get('projects', 'project-2')
    await api.update('projects', original.id, {
      version: original.version,
      orderNumbers: ['000345'],
      productionNumbers: ['prod-098'],
    })
    for (const [keyword, field] of [
      ['０００３４５', 'orderNumber'],
      ['ＰＲＯＤ-098', 'productionNumber'],
      ['ﾛｼﾞｽﾃｨｸｽ', 'customer'],
    ]) {
      const [group] = await api.searchWorkspace({ keyword })
      expect(group.items).toMatchObject([{ id: original.id, match: { field } }])
    }
    const job = await api.uploadAttachment({
      projectId: original.id,
      name: '配置図',
      fileName: 'floor-plan.pdf',
      content: 'AQID',
      contentEncoding: 'base64',
      mediaType: 'application/pdf',
      idempotencyKey: 'attach',
    })
    for (const keyword of ['配置図', 'ＦＬＯＯＲ']) {
      const [group] = await api.searchWorkspace({ keyword })
      expect(group.items).toMatchObject([
        { resource: 'jobs', id: job.id, project: { id: original.id } },
      ])
      expect(group.items[0]).not.toHaveProperty('content')
    }
    api.setScenario({ projectIds: ['project-1'] })
    expect(await api.searchWorkspace({ keyword: '配置図' })).toEqual([])
  })

  it('checks visibility before showing suggestions, history or counts', async () => {
    const input = {
      keyword: '',
      recent: [{ resource: 'processes' as const, id: 'process-1x-3-2' }],
    }
    expect((await api.searchWorkspace(input))[0].items[0].id).toBe(
      'process-1x-3-2',
    )
    api.setScenario({ projectIds: ['project-2'] })
    expect(await api.searchWorkspace({ keyword: 'pj-2026-004' })).toEqual([])
    expect(await api.searchWorkspace({ keyword: 'TEAM-1' })).toEqual([])
    const [recent] = await api.searchWorkspace(input)
    expect(recent.items).toMatchObject([
      { id: 'process-2-3', names: { en: 'Assembly' } },
    ])
    const groups = await api.searchWorkspace({ keyword: '2026' })
    expect(groups.map(({ kind, total }) => ({ kind, total }))).toEqual([
      { kind: 'projects', total: 1 },
      { kind: 'processes', total: 5 },
    ])
    api.setScenario({ roles: ['guest'], projectIds: ['project-2'] })
    expect(await api.searchWorkspace({ keyword: 'TEAM-2' })).toEqual([])
    api.setScenario({ roles: [] })
    expect(await api.searchWorkspace(input)).toEqual([])
  })

  it('omits deleted records and distinguishes cancellation and service failure from no matches', async () => {
    const row = await api.get('processes', 'process-1-3')
    await api.delete('processes', row.id, row.version)
    expect(await api.searchWorkspace({ keyword: 'pj-2026-001-3' })).toEqual([])
    const input = { keyword: 'pj-2026-002' }
    await expect(
      api.searchWorkspace(input, AbortSignal.abort()),
    ).rejects.toMatchObject({ name: 'AbortError' })
    api.setScenario({ failure: 'network' })
    await expect(api.searchWorkspace(input)).rejects.toMatchObject({
      problem: { status: 503 },
    })
    api.setScenario({ empty: true })
    expect(await api.searchWorkspace(input)).toEqual([])
  })
})
