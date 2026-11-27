import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { createStubApi } from '../../shared/api/stub'
import type { Wbs } from '../../shared/api'

const clients: ReturnType<typeof createStubApi>[] = []
afterEach(async () => {
  for (const api of clients.splice(0)) await api.dispose()
})
describe('WBS persistence contract', () => {
  it.each([
    {
      efforts: [0, 0],
      zeroWeight: 'simple-average',
      missingWeight: 'exclude',
      precision: null,
      expected: 50,
    },
    {
      efforts: [null, null],
      zeroWeight: 'simple-average',
      missingWeight: 'unset',
      precision: null,
      expected: null,
    },
    {
      efforts: [2, null],
      zeroWeight: 'unset',
      missingWeight: 'unset',
      precision: null,
      expected: null,
    },
    {
      efforts: [2, null],
      zeroWeight: 'unset',
      missingWeight: 'exclude',
      precision: null,
      expected: 0,
    },
    {
      efforts: [2, 1],
      zeroWeight: 'unset',
      missingWeight: 'exclude',
      precision: 0,
      expected: 33,
    },
  ] as const)(
    'uses configured zero/missing weights and rounding: $efforts / $missingWeight / $precision',
    async ({ efforts, zeroWeight, missingWeight, precision, expected }) => {
      const api = createStubApi({
        databaseName: `wbs-policy-${crypto.randomUUID()}`,
      })
      clients.push(api)
      const metadata = await api.getWbsMetadata('project-1')
      const values = {
        ...metadata.defaults,
        projectId: 'project-1',
        name: 'Task',
        names: { ja: 'タスク', en: 'Task' },
        description: '',
        code: '',
        parentId: null,
        order: 0,
        startDate: null,
        endDate: null,
        assigneeIds: [],
        processIds: [],
        comments: [],
        progressBasis: '',
        unit: 'h',
      }
      const parent = await api.create('wbs', {
        ...values,
        progressPolicy: 'effort-weighted',
        progressAggregation: {
          zeroWeight,
          missingWeight,
          rounding: { precision, mode: 'round' },
        },
      })
      for (const [index, effort] of efforts.entries())
        await api.create('wbs', {
          ...values,
          parentId: parent.id,
          order: index,
          effort,
          progress: index * 100,
        })
      expect((await api.get('wbs', parent.id)).progress).toBe(expected)
    },
  )
  it('persists risk document/process references and server overdue warnings across reopening', async () => {
    const databaseName = `wbs-risk-${crypto.randomUUID()}`
    const api = createStubApi({ databaseName })
    clients.push(api)
    const process = (await api.list('processes', { projectId: 'project-1' }))
      .items[0]
    const document = await api.uploadAttachment({
      projectId: 'project-1',
      processId: process.id,
      name: 'Evidence',
      fileName: 'evidence.txt',
      mediaType: 'text/plain',
      content: btoa('review'),
      contentEncoding: 'base64',
      idempotencyKey: crypto.randomUUID(),
      category: 'risk',
      documentVersion: '1',
    })
    const metadata = await api.getWbsMetadata('project-1')
    const issue: NonNullable<Wbs['issueRecords']>[number] = {
      id: 'risk',
      title: 'Review',
      kind: 'risk',
      status: 'open',
      responsibleId: null,
      dueDate: '2000-01-01',
      response: 'Check evidence',
      documentIds: [document.id],
      relatedProcessIds: [process.id],
    }
    const task = await api.create('wbs', {
      ...metadata.defaults,
      projectId: 'project-1',
      name: 'Review',
      names: { ja: '確認', en: 'Review' },
      description: '',
      code: '',
      parentId: null,
      order: 0,
      startDate: null,
      endDate: null,
      assigneeIds: [],
      processIds: [],
      comments: [],
      progressBasis: '',
      issueRecords: [issue],
    })
    const reopened = createStubApi({ databaseName })
    clients.push(reopened)
    const saved = await reopened.get('wbs', task.id)
    expect(saved.issueRecords).toEqual([issue])
    expect(saved.warnings).toContainEqual(
      expect.objectContaining({ code: 'overdue-issue', issueId: issue.id }),
    )
    const resolved = await reopened.update('wbs', task.id, {
      version: saved.version,
      issueRecords: [{ ...issue, status: 'resolved' }],
    })
    expect(
      resolved.warnings?.some((warning) => warning.code === 'overdue-issue'),
    ).toBe(false)
  })
  it('persists null dates and zero progress, then applies hierarchy numbering and weighted progress on server', async () => {
    const databaseName = `wbs-${crypto.randomUUID()}`
    const api = createStubApi({ databaseName })
    clients.push(api)
    const metadata = await api.getWbsMetadata('project-1')
    const parent = await api.create('wbs', {
      ...metadata.defaults,
      projectId: 'project-1',
      name: 'Parent',
      names: { ja: 'Parent', en: 'Parent' },
      description: '',
      code: '',
      parentId: null,
      order: 100,
      startDate: null,
      endDate: null,
      assigneeIds: [],
      processIds: [],
      comments: [],
      progressBasis: '',
      progressPolicy: 'effort-weighted',
      numberingPolicy: 'renumber',
    })
    const first = await api.create('wbs', {
      ...metadata.defaults,
      projectId: 'project-1',
      name: 'Child',
      names: { ja: 'Child', en: 'Child' },
      description: '',
      code: '',
      parentId: parent.id,
      order: 0,
      startDate: null,
      endDate: null,
      progress: 0,
      effort: 1,
      assigneeIds: [],
      processIds: [],
      comments: [],
      progressBasis: '',
      numberingPolicy: 'renumber',
    })
    await api.create('wbs', {
      ...metadata.defaults,
      projectId: 'project-1',
      name: 'Child 2',
      names: { ja: 'Child 2', en: 'Child 2' },
      description: '',
      code: '',
      parentId: parent.id,
      order: 1,
      startDate: null,
      endDate: null,
      progress: 100,
      effort: 3,
      assigneeIds: [],
      processIds: [],
      comments: [],
      progressBasis: '',
      numberingPolicy: 'renumber',
    })
    const reopened = createStubApi({ databaseName })
    clients.push(reopened)
    expect(await reopened.get('wbs', first.id)).toMatchObject({
      startDate: null,
      endDate: null,
      progress: 0,
    })
    const refreshedParent = await reopened.get('wbs', parent.id)
    expect(refreshedParent.progress).toBe(75)
    expect((await reopened.get('wbs', first.id)).code).toBe(
      `${refreshedParent.code}.1`,
    )
  })
})
