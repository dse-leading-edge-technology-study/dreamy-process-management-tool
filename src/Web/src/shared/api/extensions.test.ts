import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStubApi } from './stub'
import type { CreateInput, Master, ProcessResourceAllocation } from './types'
import Dexie from 'dexie'
import { seedData, defaultPreferences } from './seed'

const clients: ReturnType<typeof createStubApi>[] = []
function client() {
  const api = createStubApi({ databaseName: crypto.randomUUID() })
  clients.push(api)
  return api
}
afterEach(async () => {
  vi.restoreAllMocks()
  for (const api of clients.splice(0)) await api.dispose()
})
const allocation: ProcessResourceAllocation = {
  id: 'allocation',
  resourceId: 'resource-1',
  role: 'main',
  requiredPersons: 2,
  requiredMachines: null,
  plannedEffort: 4,
  allocationRate: null,
  effectiveStartDate: '2026-11-10',
  effectiveEndDate: '2026-11-13',
  unit: 'h',
  assigneeIds: ['user-local'],
  responsibleId: 'user-local',
}

describe('documented process and configuration extensions', () => {
  it('returns actual localized work-kind record names rather than category headings', async () => {
    const metadata = await client().getProcessMetadata('project-1')
    expect(
      metadata.processTypes.find((type) => type.id === 'WORK')?.names,
    ).toEqual({ ja: '作業', en: 'Work' })
  })
  it('preserves date-only actual values, rejects invalid actual dates and omits history reasons from canonical entities', async () => {
    const api = client(),
      process = await api.get('processes', 'process-1-3')
    await expect(
      api.update('processes', process.id, {
        version: process.version,
        actualStartDate: '2026-02-30',
      }),
    ).rejects.toMatchObject({ problem: { status: 422 } })
    const updated = await api.update('processes', process.id, {
      version: process.version,
      dueDate: '2026-12-01',
      actualStartDate: '2026-11-11',
      actualEndDate: '2026-11-12',
      reason: 'Recorded actual',
    })
    expect(updated).toMatchObject({
      dueDate: '2026-12-01',
      actualStartDate: '2026-11-11',
    })
    expect(updated).not.toHaveProperty('reason')
    expect(await api.getProcessHistory(process.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: 'Recorded actual' }),
      ]),
    )
    await expect(
      api.update('processes', process.id, {
        version: updated.version,
        actualStartDate: null,
      }),
    ).rejects.toMatchObject({ problem: { code: 'actual-release-required' } })
  })
  it('applies a configured direct release without inventing a pending human approval', async () => {
    const api = client(),
      source = await api.get('masters', 'master-approval')
    const input = Object.fromEntries(
      Object.entries(source).filter(
        ([key]) => !['id', 'version', 'updatedAt', 'deletedAt'].includes(key),
      ),
    ) as CreateInput<'masters'>
    await api.create('masters', {
      ...input,
      id: 'direct-policy',
      code: 'DIRECT',
      exceptions: [
        {
          code: 'direct',
          names: { ja: '直接解除', en: 'Direct release' },
          operation: 'fixed-release',
          enabled: true,
          approvalRequired: false,
          reasonRequired: false,
          roleIds: ['admin'],
          projectIds: ['project-1'],
          processTypeIds: [],
        },
      ],
    })
    const project = await api.get('projects', 'project-1'),
      process = await api.get('processes', 'process-1-2')
    const preview = await api.previewActualRelease({
      projectId: project.id,
      processId: process.id,
      version: process.version,
      baseVersion: project.version,
      exceptionCode: 'direct',
      reason: '',
    })
    const applied = await api.submitChange({
      previewId: preview.id,
      reason: '',
      idempotencyKey: 'direct',
    })
    expect(applied.status).toBe('approved')
    expect((await api.get('processes', process.id)).fixed).toBe(false)
  })
  it('filters document process scope before totals and persists actual selected export conditions', async () => {
    const api = client()
    const job = await api.uploadAttachment({
      projectId: 'project-1',
      processId: 'process-1-3',
      name: 'Document',
      content: btoa('Text'),
      contentEncoding: 'base64',
      fileName: 'document.txt',
      mediaType: 'text/plain',
      idempotencyKey: 'scoped-doc',
    })
    const result = await api.list('jobs', { processId: 'process-1-3' })
    expect(result.items.map((item) => item.id)).toEqual([job.id])
    expect(result.total).toBe(1)
    const exported = await api.createExport({
      projectId: 'project-1',
      name: 'Scoped export',
      format: 'csv',
      content: 'name\nWork',
      fileName: 'work.csv',
      mediaType: 'text/csv',
      idempotencyKey: 'scoped-export',
      exportColumns: ['name'],
      exportScope: 'columns',
      conditions: { processId: 'process-1-3' },
    })
    expect(await api.get('jobs', exported.id)).toMatchObject({
      exportColumns: ['name'],
      exportScope: 'columns',
      conditions: { processId: 'process-1-3' },
    })
  })
  it('supplies structured authorized relation/allocation/date metadata', async () => {
    const api = client(),
      metadata = await api.getProcessMetadata('project-1')
    expect(metadata.relations?.kinds).toHaveLength(7)
    expect(metadata.allocations?.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'resourceId',
          type: 'select',
          required: true,
        }),
        expect.objectContaining({ id: 'role', type: 'select', required: true }),
        expect.objectContaining({
          id: 'assigneeIds',
          editable: true,
          required: false,
        }),
      ]),
    )
    expect(metadata.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'dueDate',
          type: 'date',
          editable: true,
        }),
      ]),
    )
    expect(metadata.actualRelease).toMatchObject({
      canRequest: true,
      approvalRequired: true,
    })
  })
  it('records actual approval display metadata and preserves it on old-version reads', async () => {
    const api = client(),
      project = await api.get('projects', 'project-1'),
      process = await api.get('processes', 'process-1-3')
    const preview = await api.previewChange({
      projectId: project.id,
      baseVersion: project.version,
      reason: 'Review',
      edits: [
        {
          processId: process.id,
          startDate: '2026-12-01',
          endDate: '2026-12-02',
        },
      ],
    })
    const pending = await api.submitChange({
      previewId: preview.id,
      reason: 'Review',
      idempotencyKey: 'display',
    })
    const approved = await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Agreed',
    })
    const version = (
      await api.list('versions', { projectId: project.id })
    ).items.find((version) => version.changeId === approved.id)!
    expect(version.approvedAt).toBe(approved.decidedAt)
    expect(version.approvedByName).toBe((await api.getSession()).user!.name)
    expect(approved.decidedByName).toBe(version.approvedByName)
  })
  it('backfills v5 configuration without reseeding operational data or losing pending proposals', async () => {
    const databaseName = crypto.randomUUID(),
      seed = seedData(),
      legacy = new Dexie(databaseName)
    legacy.version(5).stores({ entities: '&key,resource', metadata: '&key' })
    await legacy.open()
    const project = { ...seed.projects[0], description: 'Authored project' },
      process = seed.processes.find((process) => process.id === 'process-1-3')!
    const pending = {
      id: 'legacy-pending',
      version: 1,
      updatedAt: '2026-11-01T00:00:00Z',
      deletedAt: null,
      kind: 'schedule',
      requestedBy: 'user-local',
      decidedBy: null,
      decisionReason: null,
      expiresAt: '2027-01-01T00:00:00Z',
      exclusions: [],
      warnings: [],
      projectId: project.id,
      baseVersion: project.version,
      status: 'pending',
      reason: 'Existing proposal',
      diffs: [
        {
          resource: 'processes',
          entityId: process.id,
          before: process,
          after: { ...process, startDate: '2026-12-01', endDate: '2026-12-02' },
        },
      ],
    }
    const masters = seed.masters.map((master) => {
      const copy = structuredClone(master)
      if (copy.kind === 'process-type') {
        copy.names = { ja: '工程種別', en: 'Process types' }
        copy.name = 'Custom work kind'
      }
      delete copy.exceptions
      for (const key of [
        'allowDraftSharing',
        'allowDraftPromotion',
        'draftReasonRequired',
        'draftPromotion',
      ])
        delete copy.values[key]
      return copy
    })
    await legacy.table('entities').bulkPut([
      {
        key: `projects:${project.id}`,
        resource: 'projects',
        entity: project,
      },
      ...seed.processes
        .filter((process) => process.projectId === project.id)
        .map((entity) => ({
          key: `processes:${entity.id}`,
          resource: 'processes',
          entity,
        })),
      ...seed.wbs
        .filter((wbs) => wbs.projectId === project.id)
        .map((entity) => ({
          key: `wbs:${entity.id}`,
          resource: 'wbs',
          entity,
        })),
      ...masters.map((entity) => ({
        key: `masters:${entity.id}`,
        resource: 'masters',
        entity,
      })),
      { key: `changes:${pending.id}`, resource: 'changes', entity: pending },
    ])
    await legacy.table('metadata').bulkPut([
      { key: 'initialized', value: true },
      { key: 'schemaVersion', value: 5 },
      { key: 'session', value: true },
      {
        key: 'preferences',
        value: { ...defaultPreferences, timeFormat: 'h:mm a' },
      },
    ])
    legacy.close()
    const api = createStubApi({ databaseName })
    clients.push(api)
    expect(await api.getPlanDraftPolicy(project.id)).toMatchObject({
      canShare: true,
    })
    expect((await api.get('changes', pending.id)).reason).toBe(
      'Existing proposal',
    )
    expect((await api.list('projects')).items).toHaveLength(1)
    expect((await api.list('jobs')).items).toHaveLength(0)
    expect((await api.getPreferences()).timeFormat).toBe('h:mm a')
    expect(await api.get('masters', 'master-process-type')).toMatchObject({
      name: 'Custom work kind',
      names: { ja: '作業', en: 'Work' },
    })
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Approved legacy',
    })
    expect((await api.get('processes', process.id)).startDate).toBe(
      '2026-12-01',
    )
  })
  it('validates relationship references and cycles, and projects rich allocation effort', async () => {
    const api = client(),
      row = await api.get('processes', 'process-1-3')
    await expect(
      api.update('processes', row.id, {
        version: row.version,
        relationships: [
          {
            id: 'invalid',
            kind: 'reference',
            targetProcessId: 'process-2-3',
            targetVersionId: null,
          },
        ],
      }),
    ).rejects.toMatchObject({ problem: { code: 'cross-project-reference' } })
    const changed = await api.update('processes', row.id, {
      version: row.version,
      relationships: [
        {
          id: 'successor',
          kind: 'successor',
          targetProcessId: 'process-1-4',
          targetVersionId: null,
        },
      ],
      resourceAllocations: [allocation],
    })
    expect(changed.plannedApportionedEffort).toBe(4)
    const target = await api.get('processes', 'process-1-4')
    await expect(
      api.update('processes', target.id, {
        version: target.version,
        relationships: [
          {
            id: 'cycle',
            kind: 'successor',
            targetProcessId: row.id,
            targetVersionId: null,
          },
        ],
      }),
    ).rejects.toMatchObject({ problem: { code: 'relationship-cycle' } })
    await expect(
      api.update('processes', row.id, {
        version: changed.version,
        resourceAllocations: [{ ...allocation, unit: 'kg' }],
      }),
    ).rejects.toMatchObject({ problem: { code: 'unit-mismatch' } })
  })
  it('releases actual protection only through configured approval and records an immutable history', async () => {
    const api = client(),
      row = await api.get('processes', 'process-1-1'),
      project = await api.get('projects', 'project-1')
    const preview = await api.previewActualRelease({
      projectId: project.id,
      processId: row.id,
      version: row.version,
      baseVersion: project.version,
      reason: 'Reviewed correction',
    })
    const pending = await api.submitChange({
      previewId: preview.id,
      reason: 'Reviewed correction',
      idempotencyKey: 'release',
    })
    expect((await api.get('processes', row.id)).actualStartDate).toBe(
      row.actualStartDate,
    )
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Approved release',
    })
    expect((await api.get('processes', row.id)).actualStartDate).toBeNull()
    expect(await api.getProcessHistory(row.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          actorId: 'user-local',
          action: 'approval',
          reason: 'Approved release',
          before: expect.objectContaining({
            actualStartDate: row.actualStartDate,
          }),
          after: expect.objectContaining({ actualStartDate: null }),
        }),
      ]),
    )
  })
  it('shares and promotes a draft through approval without changing canonical plans beforehand', async () => {
    const api = client(),
      project = await api.get('projects', 'project-1')
    expect(await api.getPlanDraftPolicy(project.id)).toMatchObject({
      canShare: true,
      canPromote: true,
      promotion: 'approval',
    })
    const draft = await api.createPlanDraft({
      projectId: project.id,
      baseVersion: project.version,
      name: 'Review plan',
      description: '',
    })
    const changed = await api.updatePlanDraft({
      draftId: draft.id,
      version: draft.version,
      processes: draft.processes.map((process) =>
        process.id === 'process-1-3'
          ? { ...process, startDate: '2026-12-01', endDate: '2026-12-02' }
          : process,
      ),
    })
    const shared = await api.sharePlanDraft({
      draftId: draft.id,
      version: changed.version,
      userIds: ['user-local'],
      reason: 'Review',
    })
    const pending = await api.promotePlanDraft({
      draftId: shared.id,
      version: shared.version,
      reason: 'Promote',
      idempotencyKey: 'promote',
    })
    expect((await api.listPlanDrafts(project.id))[0].status).toBe('shared')
    expect((await api.get('processes', 'process-1-3')).startDate).not.toBe(
      '2026-12-01',
    )
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Approved draft',
    })
    expect((await api.get('processes', 'process-1-3')).startDate).toBe(
      '2026-12-01',
    )
    expect((await api.listPlanDrafts(project.id))[0].status).toBe('promoted')
  })
  it('enforces supplied per-kind master capabilities and supplies seven documented role choices', async () => {
    const api = client()
    api.setScenario({ roles: ['employee'], basicRoles: ['master-manager'] })
    const definitions = await api.getMasterDefinitions()
    expect(
      definitions.find((definition) => definition.kind === 'role')?.basicRoles,
    ).toHaveLength(7)
    expect(
      definitions.find((definition) => definition.kind === 'template')
        ?.capabilities,
    ).toMatchObject({ canEdit: true, canPublish: true })
    expect(
      definitions.find((definition) => definition.kind === 'calendar')
        ?.capabilities?.canEdit,
    ).toBe(false)
    const calendar = await api.get('masters', 'calendar-standard')
    await expect(
      api.update('masters', calendar.id, {
        version: calendar.version,
        description: 'Forbidden',
      }),
    ).rejects.toMatchObject({ problem: { status: 403 } })
  })
  it('validates typed template child references and prevents child cycles', async () => {
    const api = client(),
      template = await api.get('masters', 'template-standard')
    const input = Object.fromEntries(
      Object.entries(template).filter(
        ([key]) => !['id', 'version', 'updatedAt', 'deletedAt'].includes(key),
      ),
    ) as CreateInput<'masters'>
    const child = await api.create('masters', {
      ...input,
      id: 'child-template',
      status: 'draft',
      code: 'CHILD',
      name: 'Child',
      children: [],
    })
    const parent = await api.create('masters', {
      ...input,
      id: 'parent-template',
      status: 'draft',
      code: 'PARENT',
      name: 'Parent',
      children: [
        {
          id: 'child',
          templateId: child.id,
          relationship: 'child',
          sourceField: 'quantity',
          targetField: 'quantity',
          quantity: null,
        },
      ],
    })
    await expect(
      api.update('masters', child.id, {
        version: child.version,
        children: [
          {
            id: 'cycle',
            templateId: parent.id,
            relationship: 'child',
            sourceField: null,
            targetField: null,
            quantity: null,
          },
        ],
      }),
    ).rejects.toMatchObject({ problem: { code: 'template-cycle' } })
    const definitions = await api.getMasterDefinitions()
    expect(
      definitions.find((definition) => definition.kind === 'resource')?.users,
    ).toEqual([{ id: 'user-local', name: (await api.getSession()).user!.name }])
    expect((parent as Master).children).toHaveLength(1)
  })
  it('uses configured child templates and mapped inputs in actual generation proposals', async () => {
    const api = client(),
      template = await api.get('masters', 'template-standard'),
      project = await api.get('projects', 'project-1')
    const input = Object.fromEntries(
      Object.entries(template).filter(
        ([key]) => !['id', 'version', 'updatedAt', 'deletedAt'].includes(key),
      ),
    ) as CreateInput<'masters'>
    const child = await api.create('masters', {
      ...input,
      id: 'configured-child',
      code: 'CHILD',
      names: { ja: '加工', en: 'Machining' },
      name: 'Machining',
      values: { ...template.values, duration: 2 },
      children: [],
    })
    const parent = await api.create('masters', {
      ...input,
      id: 'configured-parent',
      code: 'PARENT',
      names: { ja: '構成計画', en: 'Configured plan' },
      name: 'Configured plan',
      children: [
        {
          id: 'phase',
          templateId: child.id,
          relationship: 'child',
          sourceField: 'quantity',
          targetField: 'quantity',
          quantity: null,
        },
      ],
    })
    const preview = await api.trialGeneration({
      projectId: project.id,
      baseVersion: project.version,
      templateId: parent.id,
      startDate: '2026-12-01',
      conditions: { quantity: 3 },
    })
    expect(preview.diffs).toHaveLength(2)
    const root = preview.diffs.find(
        (diff) => (diff.after as Master)?.names.en === 'Configured plan',
      )!,
      phase = preview.diffs.find(
        (diff) => (diff.after as Master)?.names.en === 'Machining',
      )!
    expect(
      preview.generationDetails?.allocation?.rows.map((row) => row.entityId),
    ).toEqual(expect.arrayContaining([root.entityId, phase.entityId]))
    expect(phase.after).toMatchObject({
      parentId: root.entityId,
      attributes: { quantity: 3 },
    })
    expect(
      preview.diffs.reduce(
        (sum, diff) => sum + (diff.after as { effort: number }).effort,
        0,
      ),
    ).toBe(16)
  })
  it('persists an ordinary attachment inspection and returns its exact UTF8 bytes after completion', async () => {
    const databaseName = crypto.randomUUID(),
      api = createStubApi({ databaseName })
    clients.push(api)
    const text = '検査記録\r\n結果: 合格\n',
      content = btoa(String.fromCharCode(...new TextEncoder().encode(text)))
    const job = await api.uploadAttachment({
      projectId: 'project-1',
      processId: 'process-1-3',
      name: '検査記録',
      content,
      contentEncoding: 'base64',
      fileName: '検査記録.txt',
      mediaType: 'text/plain',
      idempotencyKey: 'inspection',
    })
    expect(job).toMatchObject({ status: 'pending', scanStatus: 'pending' })
    await expect(api.downloadJob(job.id)).rejects.toMatchObject({
      problem: { code: 'download-unavailable' },
    })
    await api.dispose()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000)
    const resumed = createStubApi({ databaseName })
    clients.push(resumed)
    expect(await resumed.get('jobs', job.id)).toMatchObject({
      status: 'completed',
      scanStatus: 'clean',
      progress: 100,
    })
    const downloaded = await resumed.downloadJob(job.id)
    expect(downloaded).toMatchObject({
      content,
      contentEncoding: 'base64',
      fileName: '検査記録.txt',
      mediaType: 'text/plain',
    })
    expect(
      new TextDecoder().decode(
        Uint8Array.from(atob(downloaded.content), (character) =>
          character.charCodeAt(0),
        ),
      ),
    ).toBe(text)
    clock.mockRestore()
  })
  it('does not revive a blocked file or let non-admin users override scan outcomes', async () => {
    const api = client(),
      job = await api.uploadAttachment({
        projectId: 'project-1',
        name: 'Blocked',
        content: btoa('Text'),
        contentEncoding: 'base64',
        fileName: 'blocked.txt',
        mediaType: 'text/plain',
        idempotencyKey: 'blocked-inspection',
      })
    const blocked = await api.setAttachmentScan(job.id, job.version, 'rejected')
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000)
    expect(await api.get('jobs', job.id)).toMatchObject({
      status: 'failed',
      scanStatus: 'rejected',
    })
    api.setScenario({ roles: ['employee'] })
    await expect(
      api.setAttachmentScan(job.id, blocked.version, 'clean'),
    ).rejects.toMatchObject({ problem: { status: 403 } })
    await expect(api.downloadJob(job.id)).rejects.toMatchObject({
      problem: { code: 'download-unavailable' },
    })
    api.setScenario({ roles: ['employee'], projectIds: ['project-2'] })
    await expect(api.get('jobs', job.id)).rejects.toMatchObject({
      problem: { status: 404 },
    })
  })
  it.each(['pending', 'rejected', 'failed'] as const)(
    'persists explicit %s inspection scenarios through later status refresh',
    async (outcome) => {
      const api = client()
      api.setScenario({ attachmentScan: outcome })
      const job = await api.uploadAttachment({
        projectId: 'project-1',
        name: 'Scenario',
        content: btoa('Text'),
        contentEncoding: 'base64',
        fileName: 'scenario.txt',
        mediaType: 'text/plain',
        idempotencyKey: `inspection-${outcome}`,
      })
      api.setScenario({})
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000)
      const refreshed = await api.get('jobs', job.id)
      expect(refreshed.status).toBe(
        outcome === 'pending' ? 'pending' : 'failed',
      )
      expect(refreshed.scanStatus).toBe(
        outcome === 'pending' ? 'pending' : 'rejected',
      )
      await expect(api.downloadJob(job.id)).rejects.toMatchObject({
        problem: { code: 'download-unavailable' },
      })
    },
  )
  it('publishes typed resource membership and inclusion atomically with runtime resource metadata', async () => {
    const api = client(),
      source = await api.get('masters', 'resource-1')
    const input = Object.fromEntries(
      Object.entries(source).filter(
        ([key]) => !['id', 'version', 'updatedAt', 'deletedAt'].includes(key),
      ),
    ) as CreateInput<'masters'>
    const draft = await api.create('masters', {
      ...input,
      id: 'resource-group',
      code: 'GROUP',
      status: 'draft',
      values: {
        ...source.values,
        resourceType: 'group',
        unit: 'h',
        calendarId: 'calendar-standard',
        capacity: 8,
      },
      resourceRelations: [
        {
          id: 'included',
          kind: 'contains',
          targetResourceId: 'resource-1',
          userId: null,
        },
        {
          id: 'member',
          kind: 'member',
          targetResourceId: 'resource-1',
          userId: 'user-local',
        },
      ],
    })
    const trial = await api.trialMaster(draft.id, draft.version, {})
    const pending = await api.requestMasterPublication({
      masterId: draft.id,
      version: draft.version,
      trialId: trial.id,
      reason: 'Publish group',
      idempotencyKey: 'resource-group',
    })
    await expect(api.get('resources', draft.id)).rejects.toMatchObject({
      problem: { status: 404 },
    })
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Reviewed group',
    })
    expect(await api.get('resources', draft.id)).toMatchObject({
      kind: 'group',
      calendarId: 'calendar-standard',
      capacity: 8,
      resourceRelations: draft.resourceRelations,
    })
  })
  it('uses explicit allocation effort and effective working dates, keeping unknown separate from zero', async () => {
    const api = client(),
      process = await api.get('processes', 'process-1-3')
    let updated = await api.update('processes', process.id, {
      version: process.version,
      resourceAllocations: [
        {
          ...allocation,
          effectiveStartDate: '2026-11-11',
          effectiveEndDate: '2026-11-12',
        },
      ],
    })
    const capacity = () =>
      api.getCapacity(process.projectId, {
        startDate: '2026-11-11',
        endDate: '2026-11-12',
      })
    expect(
      (await capacity()).items
        .filter((row) => row.resourceId === allocation.resourceId)
        .map((row) => row.demand),
    ).toEqual([2, 2])
    updated = await api.update('processes', process.id, {
      version: updated.version,
      resourceAllocations: [{ ...allocation, plannedEffort: null }],
    })
    expect((await capacity()).items[0]).toMatchObject({
      demand: null,
      remaining: null,
    })
    await api.update('processes', process.id, {
      version: updated.version,
      resourceAllocations: [{ ...allocation, plannedEffort: 0 }],
    })
    expect((await capacity()).items[0].demand).toBe(0)
  })
  it('validates all proposed draft relationships together instead of mixing candidate and canonical trees', async () => {
    const api = client(),
      process = await api.get('processes', 'process-1-3')
    await api.update('processes', process.id, {
      version: process.version,
      parentId: 'process-1-4',
    })
    const project = await api.get('projects', 'project-1'),
      draft = await api.createPlanDraft({
        projectId: project.id,
        baseVersion: project.version,
        name: 'Joint reparenting',
        description: '',
      })
    const changed = await api.updatePlanDraft({
      draftId: draft.id,
      version: draft.version,
      processes: draft.processes.map((process) =>
        process.id === 'process-1-3'
          ? { ...process, parentId: 'process-1-1' }
          : process.id === 'process-1-4'
            ? { ...process, parentId: 'process-1-3' }
            : process,
      ),
    })
    expect(
      changed.processes.find((process) => process.id === 'process-1-4')
        ?.parentId,
    ).toBe('process-1-3')
    await expect(
      api.updatePlanDraft({
        draftId: changed.id,
        version: changed.version,
        processes: changed.processes.map((process) =>
          process.id === 'process-1-3'
            ? { ...process, parentId: 'process-1-4' }
            : process,
        ),
      }),
    ).rejects.toMatchObject({ problem: { code: 'invalid-hierarchy' } })
  })
})
