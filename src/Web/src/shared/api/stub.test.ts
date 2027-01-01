import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStubApi } from './stub'
import { masterDefinitions } from './catalog'
import { WorkspaceDatabase } from './database'
import Dexie from 'dexie'
import { defaultPreferences, resourceNames, seedData } from './seed'
import type {
  AttributeValue,
  CreateInput,
  FieldDefinition,
  MasterDefinition,
  Process,
} from './types'

const clients: ReturnType<typeof createStubApi>[] = []
function client(name = crypto.randomUUID()) {
  const api = createStubApi({ databaseName: name })
  clients.push(api)
  return api
}
afterEach(async () => {
  for (const api of clients.splice(0)) await api.dispose()
  vi.restoreAllMocks()
})

async function publishValues(
  api: ReturnType<typeof client>,
  masterId: string,
  values: Record<string, AttributeValue>,
) {
  const master = await api.get('masters', masterId)
  const draft = await api.update('masters', masterId, {
    version: master.version,
    values: { ...master.values, ...values },
  })
  const trial = await api.trialMaster(masterId, draft.version, {})
  const change = await api.requestMasterPublication({
    masterId,
    version: draft.version,
    trialId: trial.id,
    reason: 'Configured policy',
    idempotencyKey: crypto.randomUUID(),
  })
  return api.decideChange({
    changeId: change.id,
    version: change.version,
    decision: 'approve',
    reason: 'Approved configuration',
  })
}

describe('project list risk', () => {
  afterEach(() => vi.useRealTimers())
  it('uses the same visible, rolled-up rows as the summary and filtered lists across pages', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-03-31T15:00:00Z'))
    const api = client()
    api.setScenario({ roles: ['guest'], projectIds: ['project-4'] })
    const projects = await api.list('projects', { includeRisk: true })
    expect(projects.total).toBe(1)
    const { id: projectId, risk } = projects.items[0]
    const filters = {
      projectId,
      conditions: [
        { field: 'isDelayed', operator: 'eq', value: true } as const,
      ],
      limit: 60,
    }
    const first = await api.list('processes', filters)
    expect(first.nextCursor).toBeTruthy()
    const next = await api.list('processes', {
      ...filters,
      cursor: first.nextCursor!,
    })
    expect(
      [...first.items, ...next.items].every(
        (row) => row.status !== 'completed',
      ),
    ).toBe(true)
    const summary = await api.getProjectSummary(projectId)
    expect(risk?.delayedCount).toBe(first.total)
    expect(risk?.delayedCount).toBe(
      summary.metrics.find((m) => m.id === 'delayed')?.value,
    )
    expect(risk?.openAlertCount).toBe(
      (await api.list('alerts', { projectId, status: 'open' })).total,
    )
    expect(risk?.nextMilestone).toBeNull()
    expect((await api.get('projects', projectId)).risk).toBeUndefined()
  })

  it('uses the local date, recognizes the next milestone, and applies published risk thresholds independently of counts', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-09T15:00:00Z')) // Nov 10 in Tokyo
    const api = client()
    const read = async () =>
      (
        await api.list('projects', {
          projectId: 'project-1',
          includeRisk: true,
        })
      ).items[0].risk
    expect(await read()).toMatchObject({
      atRisk: true,
      delayedCount: 1,
      maxDelayDays: 1,
      openAlertCount: 1,
      nextMilestone: {
        source: 'wbs',
        id: 'wbs-1-5',
        date: '2026-11-21',
        names: { ja: '引渡し' },
      },
    })
    expect((await api.getProjectMetadata()).showCompletedProjects).toBe(false)
    await publishValues(api, 'master-progress-policy', {
      projectProgress: 'manual',
    })
    await publishValues(api, 'master-presentation', {
      riskDelayDays: 2,
      riskOpenAlerts: false,
      showCompletedProjects: true,
    })
    expect((await api.getProjectMetadata()).showCompletedProjects).toBe(true)
    expect(await read()).toMatchObject({
      atRisk: false,
      delayedCount: 1,
      maxDelayDays: 1,
      openAlertCount: 1,
    })
    vi.setSystemTime(new Date('2026-11-10T15:00:00Z'))
    expect(await read()).toMatchObject({ atRisk: true, maxDelayDays: 2 })
  })

  it('shows the WBS completion date when milestone dates follow linked processes', async () => {
    const api = client()
    const milestone = await api.get('wbs', 'wbs-1-5')
    await api.update('wbs', milestone.id, {
      version: milestone.version,
      processIds: ['process-1-3', 'process-1-2'],
    })
    await publishValues(api, 'master-progress-policy', { wbsProgress: 'same' })
    const projected = await api.get('wbs', milestone.id)
    expect(projected.endDate).toBe('2026-11-13')
    const { items } = await api.list('projects', {
      projectId: milestone.projectId,
      includeRisk: true,
    })
    expect(items[0].risk?.nextMilestone).toMatchObject({
      source: 'wbs',
      id: milestone.id,
      date: projected.endDate,
    })
  })

  it('rejects invalid alert switches and non-positive or fractional thresholds', async () => {
    const api = client()
    const master = await api.get('masters', 'master-presentation')
    for (const [key, value] of [
      ['riskOpenAlerts', 'false'],
      ['showCompletedProjects', 1],
      ['riskDelayDays', 0],
      ['riskDelayDays', 1.5],
    ] as const) {
      await expect(
        api.update('masters', master.id, {
          version: master.version,
          values: { ...master.values, [key]: value },
        }),
      ).rejects.toMatchObject({
        problem: { status: 422, errors: { [key]: ['invalid-value'] } },
      })
    }
  })
})

describe('configured WBS and generation behavior', () => {
  it('returns localized alert-family labels from server configuration metadata', async () => {
    const definition = (await client().getMasterDefinitions()).find(
      (definition) => definition.kind === 'alert-rule',
    )!
    expect(
      definition.fields
        .find((field) => field.id === 'event')
        ?.options?.find((option) => option.code === 'drawing')?.names,
    ).toEqual({ ja: '図面', en: 'Drawing' })
  })
  it('preserves explicit single-process progress when same-mode effort is zero', async () => {
    const api = client()
    await publishValues(api, 'master-progress-policy', { wbsProgress: 'same' })
    const row = await api.get('wbs', 'wbs-1-3')
    const updated = await api.update('wbs', row.id, {
      version: row.version,
      progress: 80,
      effort: 0,
    })
    expect(updated.progress).toBe(80)
    expect(updated.remainingEffort).toBe(0)
  })
  it('keeps master code and unit canonical until a trial with the draft schema is approved', async () => {
    const api = client()
    const master = await api.get('masters', 'template-standard')
    const draft = await api.update('masters', master.id, {
      version: master.version,
      code: 'REVIEWED',
      unit: 'kg',
      schema: [
        {
          id: 'testQuantity',
          names: { ja: '検証数量', en: 'Test quantity' },
          type: 'number',
          required: true,
          editable: true,
          searchable: false,
          defaultValue: null,
        },
      ],
    })
    expect(draft).toMatchObject({
      code: master.code,
      unit: master.unit,
      draft: { code: 'REVIEWED', unit: 'kg' },
    })
    const invalid = await api.trialMaster(master.id, draft.version, {})
    expect(invalid.errors.testQuantity).toEqual(['required'])
    const valid = await api.trialMaster(master.id, draft.version, {
      testQuantity: 3,
    })
    const pending = await api.requestMasterPublication({
      masterId: master.id,
      version: draft.version,
      trialId: valid.id,
      reason: 'Reviewed schema',
      idempotencyKey: 'draft-schema',
    })
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Approved',
    })
    expect(await api.get('masters', master.id)).toMatchObject({
      code: 'REVIEWED',
      unit: 'kg',
    })
  })
  it.each([
    ['ratio', { weight1: 1, weight2: 2, weight3: 3 }, [2.7, 5.3, 8]],
    ['fixed', { effort1: 2, effort2: 6, effort3: 8 }, [2, 6, 8]],
    ['manual', { effort1: 2, effort2: 6, effort3: 8 }, [2, 6, 8]],
    ['duration', {}, [5.3, 5.3, 5.4]],
    ['quantity', { quantity1: 1, quantity2: 2, quantity3: 1 }, [4, 8, 4]],
    ['capacity', { capacity1: 4, capacity2: 2, capacity3: 2 }, [8, 4, 4]],
  ] as [string, Record<string, AttributeValue>, number[]][])(
    'uses published %s allocation inputs without inventing missing weights',
    async (method, values, expected) => {
      const api = client()
      await publishValues(api, 'master-allocation', { ...values, method })
      const project = await api.get('projects', 'project-1')
      const preview = await api.trialGeneration({
        projectId: project.id,
        baseVersion: project.version,
        startDate: '2026-12-01',
      })
      expect(
        preview.generationDetails?.allocation?.rows.map((row) => row.effort),
      ).toEqual(expected)
      expect(
        preview.generationDetails?.allocation?.allocatedEffort,
      ).toBeCloseTo(16)
    },
  )
  it.each([
    { method: 'ratio', weight1: 0, weight2: 0, weight3: 0 },
    { method: 'fixed', effort1: 1, effort2: 1, effort3: 1 },
    { method: 'capacity', capacity1: null, capacity2: null, capacity3: null },
    { rounding: 0 },
    { unit: null },
  ] as Record<string, AttributeValue>[])(
    'refuses incomplete or impossible allocation configuration %#',
    async (values) => {
      const api = client()
      await publishValues(api, 'master-allocation', values)
      const project = await api.get('projects', 'project-1')
      await expect(
        api.trialGeneration({
          projectId: project.id,
          baseVersion: project.version,
          startDate: '2026-12-01',
        }),
      ).rejects.toMatchObject({ problem: { code: 'invalid-allocation' } })
      expect(
        (await api.list('processes', { projectId: project.id })).items.filter(
          (row) => row.source === 'generated',
        ),
      ).toHaveLength(0)
    },
  )
  it('uses optional configured base dates and rejects template-validity violations', async () => {
    const api = client()
    await publishValues(api, 'template-standard', {
      baseDateRequired: false,
      baseDateSource: 'project-start',
    })
    const project = await api.get('projects', 'project-1')
    expect(
      await api.getGenerationRules(project.id, 'template-standard'),
    ).toMatchObject({ baseDateRequired: false })
    const preview = await api.trialGeneration({
      projectId: project.id,
      baseVersion: project.version,
    })
    expect((preview.diffs[0].after as { startDate: string }).startDate).toBe(
      project.startDate,
    )
    await publishValues(api, 'template-standard', { validFrom: '2027-01-01' })
    await expect(
      api.trialGeneration({
        projectId: project.id,
        baseVersion: project.version,
        startDate: '2026-12-01',
      }),
    ).rejects.toMatchObject({ problem: { code: 'template-outside-validity' } })
  })
  it('approves complete WBS date and non-date edits atomically and retains linked membership', async () => {
    const api = client()
    const row = await api.get('wbs', 'wbs-1-3'),
      project = await api.get('projects', 'project-1')
    const preview = await api.previewWbsChange({
      projectId: project.id,
      baseVersion: project.version,
      wbsId: row.id,
      version: row.version,
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      reason: 'Complete edit',
      patches: { name: 'Reviewed task', progress: 40, processIds: [] },
    })
    const pending = await api.submitChange({
      previewId: preview.id,
      reason: 'Complete edit',
      idempotencyKey: 'wbs-edit',
    })
    expect((await api.get('wbs', row.id)).name).toBe(row.name)
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Approved',
    })
    expect(await api.get('wbs', row.id)).toMatchObject({
      name: 'Reviewed task',
      startDate: '2026-12-01',
      progress: 40,
      processIds: [],
    })
    expect((await api.get('processes', 'process-1-3')).wbsId).toBeNull()
    const current = await api.get('wbs', row.id)
    await api.update('wbs', row.id, {
      version: current.version,
      processIds: ['process-1-3'],
    })
    expect((await api.get('processes', 'process-1-3')).wbsId).toBe(row.id)
  })
  it('projects same-mode dates and applies protected exclusions before atomic approval', async () => {
    const api = client()
    await publishValues(api, 'master-progress-policy', { wbsProgress: 'same' })
    const row = await api.get('wbs', 'wbs-1-3'),
      project = await api.get('projects', 'project-1')
    const preview = await api.previewWbsChange({
      projectId: project.id,
      baseVersion: project.version,
      wbsId: row.id,
      version: row.version,
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      reason: 'Mapped edit',
      patches: { progress: 70, effort: 2, name: 'Mapped task' },
    })
    const pending = await api.submitChange({
      previewId: preview.id,
      reason: 'Mapped edit',
      idempotencyKey: 'mapped-edit',
    })
    expect((await api.get('processes', 'process-1-3')).startDate).toBe(
      row.startDate,
    )
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Approved',
    })
    expect(await api.get('wbs', row.id)).toMatchObject({
      startDate: '2026-12-01',
      progress: 70,
      effort: 2,
    })
    expect(await api.get('processes', 'process-1-3')).toMatchObject({
      startDate: '2026-12-01',
      progress: 70,
      effort: 2,
    })
  })
  it('returns configured milestone, predecessor and stale-progress warnings without changing actuals', async () => {
    const api = client()
    await publishValues(api, 'master-alert-rule', { staleProgressDays: 1 })
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2030-01-01T00:00:00Z'))
    const row = await api.get('wbs', 'wbs-1-5')
    const updated = await api.update('wbs', row.id, {
      version: row.version,
      dependencies: ['wbs-1-3'],
    })
    expect(updated.warnings?.map((warning) => warning.code)).toEqual(
      expect.arrayContaining([
        'milestone-delay',
        'predecessor-incomplete',
        'stale-progress',
      ]),
    )
    expect(updated.actualEndDate).toBe(row.actualEndDate)
  })
  it('persists issued document metadata and validates referenced issue documents', async () => {
    const name = crypto.randomUUID(),
      api = client(name)
    const document = await api.uploadAttachment({
      projectId: 'project-1',
      name: 'Issued report',
      content: btoa('Synthetic text'),
      fileName: 'report.txt',
      mediaType: 'text/plain',
      contentEncoding: 'base64',
      idempotencyKey: 'issued-document',
      issuedAt: '2026-11-01',
      issueInfo: 'Customer review',
    })
    expect(await client(name).get('jobs', document.id)).toMatchObject({
      issuedAt: '2026-11-01',
      issueInfo: 'Customer review',
    })
    const row = await api.get('wbs', 'wbs-1-3')
    const issue = {
      id: 'decision',
      title: 'Review',
      status: 'resolved' as const,
      responsibleId: null,
      documentIds: [document.id],
      dueDate: '2000-01-01',
    }
    const updated = await api.update('wbs', row.id, {
      version: row.version,
      issueRecords: [issue],
    })
    expect(
      updated.warnings?.some((warning) => warning.code === 'overdue-issue'),
    ).toBe(false)
    await expect(
      api.update('wbs', row.id, {
        version: updated.version,
        issueRecords: [{ ...issue, documentIds: ['missing'] }],
      }),
    ).rejects.toMatchObject({ problem: { status: 404 } })
  })
  it('migrates persisted v1 preferences and a pending proposal without replacing canonical or draft data', async () => {
    const source = client(),
      project = await source.get('projects', 'project-1')
    const preview = await source.previewChange({
      projectId: project.id,
      baseVersion: project.version,
      reason: 'Preserve pending work',
      edits: [
        {
          processId: 'process-1-3',
          startDate: '2026-12-05',
          endDate: '2026-12-06',
        },
      ],
    })
    const pending = await source.submitChange({
      previewId: preview.id,
      reason: 'Preserve pending work',
      idempotencyKey: 'legacy-proposal',
    })
    const name = crypto.randomUUID(),
      old = new Dexie(name)
    old.version(1).stores({ entities: '&key,resource', metadata: '&key' })
    await old.open()
    const data = seedData()
    data.projects[0].name = 'User-authored legacy project'
    const oldPreferences: Partial<typeof defaultPreferences> = {
      ...defaultPreferences,
      locale: 'en',
      theme: 'dark',
    }
    delete oldPreferences.timeFormat
    await old.table('entities').bulkPut(
      resourceNames.flatMap((resource) =>
        data[resource].map((entity) => ({
          key: `${resource}:${entity.id}`,
          resource,
          entity,
        })),
      ),
    )
    await old.table('entities').put({
      key: `changes:${pending.id}`,
      resource: 'changes',
      entity: pending,
    })
    await old.table('metadata').bulkPut([
      { key: 'schemaVersion', value: 1 },
      { key: 'initialized', value: true },
      { key: 'session', value: true },
      { key: 'preferences', value: oldPreferences },
    ])
    old.close()
    const migrated = client(name)
    expect((await migrated.get('projects', project.id)).name).toBe(
      'User-authored legacy project',
    )
    expect(await migrated.getPreferences()).toMatchObject({
      locale: 'en',
      theme: 'dark',
      timeFormat: 'HH:mm',
    })
    expect(await migrated.get('changes', pending.id)).toMatchObject({
      status: 'pending',
      reason: pending.reason,
      diffs: pending.diffs,
    })
    expect((await migrated.get('processes', 'process-1-3')).startDate).toBe(
      data.processes.find((process) => process.id === 'process-1-3')!.startDate,
    )
    await migrated.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Approve retained work',
    })
    expect((await migrated.get('processes', 'process-1-3')).startDate).toBe(
      '2026-12-05',
    )
  })
  it('finalizes a guarded immutable version using the published unit and returns the idempotent result', async () => {
    const api = client()
    const source = (await api.list('versions', { projectId: 'project-1' }))
      .items[0]
    const project = await api.get('projects', 'project-1')
    const input = {
      projectId: project.id,
      sourceVersionId: source.id,
      version: source.version,
      baseVersion: project.version,
      name: 'Reviewed baseline',
      tags: ['reviewed'],
      description: 'Synthetic reviewed snapshot',
      baseline: true,
      idempotencyKey: 'finalize-review',
    }
    const finalized = await api.finalizeVersion(input)
    expect(finalized.id).not.toBe(source.id)
    expect(finalized.snapshot).toEqual(source.snapshot)
    expect(finalized.finalization).toMatchObject({
      unit: 'project',
      sourceVersionId: source.id,
      finalizedBy: 'user-local',
    })
    expect(await api.finalizeVersion(input)).toEqual(finalized)
    expect((await api.get('versions', source.id)).snapshot).toEqual(
      source.snapshot,
    )
  })
  it('rejects unknown process display modes without replacing user preferences', async () => {
    const api = client()
    const saved = await api.savePreferences({
      ...(await api.getPreferences()),
      processMode: 'horizontal',
    })
    await expect(
      api.savePreferences({ ...saved, processMode: 'invalid' as 'list' }),
    ).rejects.toMatchObject({ problem: { status: 422 } })
    expect(await api.getPreferences()).toEqual(saved)
  })
  it('provides project metadata and persists independent date and time preferences', async () => {
    const api = client()
    const metadata = await api.getProjectMetadata('project-1')
    expect(metadata).toMatchObject({ canEdit: true, canCreate: true })
    expect(metadata.fields.map((field) => field.id)).toEqual(
      expect.arrayContaining([
        'department',
        'orderNumbers',
        'productionNumbers',
      ]),
    )
    const preferences = await api.getPreferences()
    expect(preferences.timeFormat).toBe('HH:mm')
    const saved = await api.savePreferences({
      ...preferences,
      timeFormat: 'h:mm a',
      dateFormat: 'dd/MM/yyyy',
    })
    expect(await api.getPreferences()).toMatchObject({
      timeFormat: 'h:mm a',
      dateFormat: 'dd/MM/yyyy',
    })
    await expect(
      api.savePreferences({ ...saved, timeFormat: 'invalid' as 'HH:mm' }),
    ).rejects.toMatchObject({ problem: { status: 422 } })
  })
  it('keeps an acronym term capitalized in built-in master labels', () => {
    const role = masterDefinitions({
      version: 1,
      ja: { project: 'EPIC' },
      en: { project: 'EPIC', projects: 'EPICs' },
    }).find((definition) => definition.kind === 'role')
    expect(
      role?.fields.find((field) => field.id === 'projectIds')?.names.en,
    ).toBe('Shared EPICs')
  })
  it('shares published process icons without exposing drafts, and restricts company settings to administrators', async () => {
    const db = crypto.randomUUID()
    const api = client(db)
    const { settings, processTypes } = await api.getProcessIcons()
    expect(settings).toMatchObject({
      allowOverrides: false,
      colorMode: 'type',
      colors: {},
    })
    expect(processTypes).toMatchObject([{ id: 'WORK', icon: 'square' }])
    const process = await api.get('processes', 'process-1-3')
    const override = { version: process.version, iconOverride: 'wrench' }
    await expect(
      api.update('processes', process.id, override),
    ).rejects.toMatchObject({ problem: { status: 403 } })
    const invalidColors: Record<string, string>[] = [
      { wrench: 'orange' },
      { unknown: '#efefef' },
    ]
    for (const colors of invalidColors)
      await expect(
        api.saveProcessIcons({ ...settings, colors }),
      ).rejects.toMatchObject({ problem: { status: 422 } })
    const saved = await api.saveProcessIcons({
      ...settings,
      allowOverrides: true,
      colorMode: 'icon',
      colors: { wrench: '#b34421' },
    })
    await expect(api.saveProcessIcons(settings)).rejects.toMatchObject({
      problem: { status: 412 },
    })
    const employee = client(db)
    employee.setScenario({ roles: ['employee'] })
    expect(await employee.getProcessIcons()).toEqual(saved)
    await expect(
      employee.saveProcessIcons(saved.settings),
    ).rejects.toMatchObject({ problem: { status: 403 } })
    await expect(
      employee.update('processes', process.id, {
        ...override,
        iconOverride: 'invalid',
      }),
    ).rejects.toMatchObject({ problem: { status: 422 } })
    const changed = await employee.update('processes', process.id, override)
    expect(changed.iconOverride).toBe('wrench')
    const type = await api.get('masters', 'master-process-type')
    await expect(
      api.update('masters', type.id, {
        version: type.version,
        values: { ...type.values, icon: 'invalid' },
      }),
    ).rejects.toMatchObject({ problem: { status: 422 } })
    const draft = await api.update('masters', type.id, {
      version: type.version,
      values: { ...type.values, icon: 'flag' },
    })
    expect((await employee.getProcessIcons()).processTypes).toEqual(
      processTypes,
    )
    const trial = await api.trialMaster(type.id, draft.version, {})
    const request = await api.requestMasterPublication({
      masterId: type.id,
      version: draft.version,
      trialId: trial.id,
      reason: 'Icon',
      idempotencyKey: crypto.randomUUID(),
    })
    await api.decideChange({
      changeId: request.id,
      version: request.version,
      decision: 'approve',
      reason: 'Approved',
    })
    expect((await employee.getProcessIcons()).processTypes).toMatchObject([
      { id: 'WORK', icon: 'flag' },
    ])
    const disabled = await api.saveProcessIcons({
      ...saved.settings,
      allowOverrides: false,
    })
    const moved = await employee.update('processes', process.id, {
      version: changed.version,
      progress: 22,
    })
    expect(moved.iconOverride).toBe('wrench')
    await expect(
      employee.update('processes', process.id, {
        version: moved.version,
        iconOverride: null,
      }),
    ).rejects.toMatchObject({ problem: { status: 403 } })
    await api.saveProcessIcons({ ...disabled.settings, allowOverrides: true })
    expect(
      (
        await employee.update('processes', process.id, {
          version: moved.version,
          iconOverride: null,
        })
      ).iconOverride,
    ).toBeNull()
  })
  it('stores one company terminology that only administrators can change', async () => {
    const api = client()
    const initial = await api.getTerminology()
    expect(initial).toMatchObject({
      ja: { project: '案件' },
      en: { project: 'Project', projects: 'Projects' },
    })
    expect(
      (await api.getProjectMetadata('project-1')).fields.find(
        (field) => field.id === 'code',
      )?.names,
    ).toEqual({ ja: '案件番号', en: 'Project number' })
    const saved = await api.saveTerminology({
      ...initial,
      ja: { project: ' 工事 ' },
      en: { project: 'Construction', projects: 'Constructions' },
    })
    expect(saved).toMatchObject({
      version: initial.version + 1,
      ja: { project: '工事' },
    })
    expect(
      (await api.getProjectMetadata('project-1')).fields.find(
        (field) => field.id === 'name',
      )?.names,
    ).toEqual({ ja: '工事名', en: 'Construction name' })
    const builtInLabel = (definitions: MasterDefinition[], kind: string) =>
      definitions
        .find((definition) => definition.kind === kind)
        ?.fields.find((field) => ['projectId', 'projectIds'].includes(field.id))
        ?.names
    const definitions = await api.getMasterDefinitions()
    expect(builtInLabel(definitions, 'scope')).toEqual({
      ja: '工事',
      en: 'Construction',
    })
    expect(builtInLabel(definitions, 'role')).toEqual({
      ja: '共有工事',
      en: 'Shared constructions',
    })
    await expect(api.saveTerminology(initial)).rejects.toMatchObject({
      problem: { status: 412 },
    })
    for (const ja of ['', '{{x}}', 'あ'.repeat(21)])
      await expect(
        api.saveTerminology({ ...saved, ja: { project: ja } }),
      ).rejects.toMatchObject({ problem: { status: 422 } })
    api.setScenario({ roles: ['employee'] })
    expect((await api.getTerminology()).ja.project).toBe('工事')
    await expect(api.saveTerminology(saved)).rejects.toMatchObject({
      problem: { status: 403 },
    })
  })
  it('exposes effective generation rules and requires overwrite choice only on regeneration', async () => {
    const api = client()
    expect(
      await api.getGenerationRules('project-1', 'template-standard'),
    ).toEqual({ baseDateRequired: true, overwritePolicyRequired: false })
    const project = await api.get('projects', 'project-1')
    const preview = await api.trialGeneration({
      projectId: project.id,
      baseVersion: project.version,
      startDate: '2026-12-01',
    })
    const pending = await api.applyGeneration({
      previewId: preview.id,
      reason: 'Initial generation',
      idempotencyKey: 'initial-generation',
    })
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Approved',
    })
    expect(
      (await api.getGenerationRules(project.id, 'template-standard'))
        .overwritePolicyRequired,
    ).toBe(true)
    const latest = await api.get('projects', project.id)
    await expect(
      api.trialGeneration({
        projectId: project.id,
        baseVersion: latest.version,
        startDate: '2026-12-01',
      }),
    ).rejects.toMatchObject({ problem: { errors: { policy: ['required'] } } })
  })
  it('maps same-mode progress to canonical processes and rejects bypassing schedule approval', async () => {
    const api = client()
    const policy = (
      await api.list('masters', {
        conditions: [
          { field: 'kind', operator: 'eq', value: 'progress-policy' },
        ],
      })
    ).items[0]
    await publishValues(api, policy.id, { wbsProgress: 'same' })
    const row = await api.get('wbs', 'wbs-1-3')
    await api.update('wbs', row.id, { version: row.version, progress: 73 })
    expect((await api.get('processes', 'process-1-3')).progress).toBe(73)
    const current = await api.get('wbs', row.id)
    await expect(
      api.update('wbs', row.id, {
        version: current.version,
        startDate: '2026-12-01',
      }),
    ).rejects.toMatchObject({ problem: { code: 'preview-required' } })
    expect((await api.get('processes', 'process-1-3')).startDate).toBe(
      row.startDate,
    )
  })
  it('validates issue references and returns persisted, localized overdue and gate warnings', async () => {
    const api = client()
    const row = await api.get('wbs', 'wbs-1-3')
    await expect(
      api.update('wbs', row.id, {
        version: row.version,
        issueRecords: [
          {
            id: 'bad',
            title: 'Invalid',
            status: 'open',
            responsibleId: null,
            relatedProcessIds: ['process-2-3'],
          },
        ],
      }),
    ).rejects.toMatchObject({ problem: { code: 'cross-project-reference' } })
    const changed = await api.update('wbs', row.id, {
      version: row.version,
      gate: 'pending',
      issueRecords: [
        {
          id: 'risk',
          kind: 'risk',
          title: 'Synthetic risk',
          dueDate: '2000-01-01',
          response: 'Review',
          status: 'open',
          responsibleId: 'user-local',
          relatedProcessIds: ['process-1-3'],
          documentIds: [],
        },
      ],
    })
    expect(changed.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'overdue-issue', issueId: 'risk' }),
        expect.objectContaining({ code: 'gate-unapproved' }),
      ]),
    )
  })
  it('returns actual parent-preserving allocation detail from the published policy', async () => {
    const api = client()
    const project = await api.get('projects', 'project-1')
    const preview = await api.trialGeneration({
      projectId: project.id,
      baseVersion: project.version,
      startDate: '2026-12-01',
      policy: 'preserve-manual',
      effortMultiplier: 1 / 16,
    })
    expect(preview.generationDetails?.allocation).toMatchObject({
      method: 'equal',
      parentEffort: 1,
      allocatedEffort: 1,
      roundingUnit: 0.1,
      residualTarget: 'last',
    })
    expect(
      preview.generationDetails?.allocation?.rows.map((row) => row.effort),
    ).toEqual([0.3, 0.3, 0.4])
    expect(
      preview.diffs.map((diff) => (diff.after as { effort: number }).effort),
    ).toEqual([0.3, 0.3, 0.4])
  })
})

describe('hierarchical process rollup', () => {
  async function hierarchy() {
    const api = client()
    await publishValues(api, 'master-progress-policy', {
      missingWeight: 'exclude',
      zeroWeight: 'simple-average',
    })
    const middle = await api.get('processes', 'process-1-3')
    const child = (id: string, effort: number, progress: number) =>
      api.create('processes', {
        projectId: middle.projectId,
        id,
        name: id,
        names: { ja: id, en: id },
        description: '',
        code: id,
        parentId: middle.id,
        wbsId: null,
        order: 0,
        status: progress === 100 ? 'completed' : 'in-progress',
        startDate: middle.startDate,
        endDate: middle.endDate,
        actualStartDate: null,
        actualEndDate: progress === 100 ? middle.endDate : null,
        fixed: false,
        progress,
        effort,
        unit: 'h',
        resourceIds: [],
        assigneeIds: [],
        dependencies: [],
        milestone: false,
        calendarId: middle.calendarId,
        attributes: {},
        source: 'manual',
        generationKey: null,
      })
    await child('leaf-a', 10, 50)
    await child('leaf-b', 6, 100)
    return api
  }
  it('keeps weighted project progress and remaining hours consistent across reloads without alerts', async () => {
    const databaseName = crypto.randomUUID()
    const api = client(databaseName)
    const seed = seedData()
    const project = await api.create('projects', {
      ...seed.projects[0],
      id: 'qa-project',
      code: 'QA',
      progress: 0,
    })
    const add = (
      code: string,
      effort: number,
      progress: number,
      parentId: string | null = null,
    ) =>
      api.create('processes', {
        ...seed.processes[0],
        id: code,
        code,
        projectId: project.id,
        parentId,
        wbsId: null,
        effort,
        progress,
        status: progress === 100 ? 'completed' : 'not-started',
        actualEndDate: progress === 100 ? '2026-11-21' : null,
        actualStartDate: null,
      })
    const totals = async (reader = api) =>
      Object.fromEntries(
        (await reader.getProjectSummary(project.id)).metrics.map(
          ({ id, value }) => [id, value],
        ),
      )

    await add('done', 24, 100)
    expect(await totals()).toMatchObject({
      progress: 100,
      'remaining-effort': 0,
    })
    const group = await add('group', 42, 50)
    await add('prepare', 5.3, 0, group.id)
    await add('build', 5.3, 0, group.id)
    await add('verify', 5.4, 0, group.id)
    const expected = {
      progress: 60,
      'planned-effort': 40,
      'remaining-effort': 16,
    }
    expect(await totals()).toMatchObject(expected)
    expect(await totals(client(databaseName))).toMatchObject(expected)
    expect((await api.get('projects', project.id)).progress).toBe(0)
  })
  it('distinguishes missing, zero, and manually entered project progress under the published policy', async () => {
    const api = client()
    const progress = async () =>
      (await api.getProjectSummary('project-1')).metrics.find(
        (m) => m.id === 'progress',
      )!.value
    // The initial project has a leaf with no effort and a stored progress of 42.
    expect(await progress()).toBeNull()
    await publishValues(api, 'master-progress-policy', {
      missingWeight: 'exclude',
    })
    expect(await progress()).toBe(0)
    for (const id of ['process-1-2', 'process-1-3', 'process-1-4']) {
      const process = await api.get('processes', id)
      await api.update('processes', id, { version: process.version, effort: 0 })
    }
    expect(await progress()).toBeNull()
    await publishValues(api, 'master-progress-policy', { zeroWeight: 'manual' })
    expect(await progress()).toBe(42)
  })
  it('uses the same progress in the list, editor and summary under the published policy', async () => {
    const api = client()
    const read = async (id: string) => {
      const row = (await api.list('projects')).items.find(
        (item) => item.id === id,
      )!
      const summary = await api.getProjectSummary(id)
      expect(row.progressDisplay).toEqual(summary.project.progressDisplay)
      expect((await api.get('projects', id)).progressDisplay).toEqual(
        row.progressDisplay,
      )
      expect(summary.metrics.find((m) => m.id === 'progress')?.value).toBe(
        row.progressDisplay!.value,
      )
      return row.progressDisplay
    }
    expect(await read('project-1')).toMatchObject({
      value: null,
      source: 'processes',
    })
    expect(await read('project-4')).toMatchObject({
      value: expect.any(Number),
      source: 'processes',
    })
    const editor = async () =>
      (await api.getProjectMetadata('project-1')).fields.find(
        (f) => f.id === 'progress',
      )?.editable
    expect(await editor()).toBe(false)
    await publishValues(api, 'master-progress-policy', {
      projectProgress: 'manual',
    })
    expect(await read('project-1')).toEqual({ value: 42, source: 'manual' })
    expect(await editor()).toBe(true)
    const row = await api.get('projects', 'project-1')
    await api.update('projects', row.id, { version: row.version, progress: 0 })
    expect(await read('project-1')).toEqual({ value: 0, source: 'manual' })
    await publishValues(api, 'master-progress-policy', {
      projectProgress: 'processes',
    })
    expect(await read('project-1')).toMatchObject({
      value: null,
      source: 'processes',
    })
  })
  it('sums only leaf effort over three levels and counts unset leaves', async () => {
    const api = await hierarchy()
    const metric = async () =>
      (await api.getProjectSummary('project-1')).metrics.find(
        (row) => row.id === 'planned-effort',
      )
    // Leaves: process-1-2 and 1-4 (16 h each), leaf-a 10 h, leaf-b 6 h and
    // process-1-5 without effort. Parent process-1-3 keeps its own 16 h.
    expect(await metric()).toMatchObject({ value: 48, missingCount: 1 })
    await publishValues(api, 'master-progress-policy', {
      missingEffort: 'zero',
    })
    expect(await metric()).toMatchObject({ value: 48, missingCount: 0 })
  })
  it('aggregates parent progress and status from children and blocks direct edits', async () => {
    const api = await hierarchy()
    const middle = await api.get('processes', 'process-1-3')
    expect(middle).toMatchObject({
      aggregated: true,
      progress: 68.75,
      status: 'in-progress',
    })
    expect(middle.permissions?.editableFields).not.toContain('progress')
    expect(middle.permissions?.editableFields).not.toContain('status')
    expect(await api.get('processes', 'process-1-1')).toMatchObject({
      progress: (68.75 * 16) / 48,
      status: 'in-progress',
    })
    await expect(
      api.update('processes', middle.id, {
        version: middle.version,
        progress: 10,
      }),
    ).rejects.toMatchObject({ problem: { code: 'aggregated-field' } })
    const leaf = await api.get('processes', 'leaf-a')
    expect(leaf.aggregated).toBeUndefined()
    await api.update('processes', leaf.id, {
      version: leaf.version,
      actualEndDate: leaf.endDate,
      progress: 100,
      status: 'completed',
    })
    expect(await api.get('processes', 'process-1-3')).toMatchObject({
      progress: 100,
      status: 'completed',
    })
    const top = (
      await api.list('processes', { projectId: 'project-1', parentId: null })
    ).items[0]
    expect(top).toMatchObject({
      id: 'process-1-1',
      progress: 1600 / 48,
      status: 'in-progress',
    })
  })
  it('never persists derived parent values when a parent is saved', async () => {
    const stored = await client().get('processes', 'process-1-3')
    const api = await hierarchy()
    const middle = await api.get('processes', 'process-1-3')
    const saved = await api.update('processes', middle.id, {
      version: middle.version,
      progress: middle.progress,
      status: middle.status,
      name: 'Renamed parent',
    })
    expect(saved).toMatchObject({ aggregated: true, progress: 68.75 })
    for (const id of ['leaf-a', 'leaf-b']) {
      const leaf = await api.get('processes', id)
      await api.delete('processes', id, leaf.version)
    }
    const restored = await api.get('processes', 'process-1-3')
    expect(restored).toMatchObject({
      name: 'Renamed parent',
      progress: stored.progress,
      status: stored.status,
    })
    expect(restored.aggregated).toBeUndefined()
  })
})

describe('persistent workspace adapter', () => {
  it('records a project view without adding an edit or a version', async () => {
    const api = client()
    const count = async () => ({
      edited: (await api.list('activities', { limit: 1000 })).items.filter(
        (item) => item.kind === 'edited',
      ).length,
      versions: (await api.list('versions', { limit: 1000 })).items.length,
    })
    const before = await count()
    await api.create('activities', {
      userId: 'user-local',
      projectId: 'project-1',
      entityId: 'project-1',
      resource: 'projects',
      kind: 'viewed',
      title: 'Viewed project',
      draft: null,
    })
    expect(await count()).toEqual(before)
  })
  it('persists real edits, guards versions, restores deletion and preserves zero/null', async () => {
    const name = crypto.randomUUID()
    const api = client(name)
    const row = await api.get('processes', 'process-1-3')
    const updated = await api.update('processes', row.id, {
      version: row.version,
      name: 'Changed',
      effort: 0,
    })
    await expect(
      api.update('processes', row.id, { version: row.version, name: 'Stale' }),
    ).rejects.toMatchObject({ problem: { status: 412 } })
    const reopened = client(name)
    expect(await reopened.get('processes', row.id)).toMatchObject({
      name: 'Changed',
      effort: 0,
    })
    const deleted = await reopened.delete('processes', row.id, updated.version)
    await expect(reopened.get('processes', row.id)).rejects.toMatchObject({
      problem: { status: 404 },
    })
    const restored = await reopened.restore(
      'processes',
      row.id,
      deleted.version,
    )
    expect(restored.deletedAt).toBeNull()
    expect(
      (
        await reopened.update('processes', row.id, {
          version: restored.version,
          effort: null,
        })
      ).effort,
    ).toBeNull()
  })
  it('keeps canonical dates unchanged through pending, excludes actual/fixed and commits on approval', async () => {
    const api = client()
    const project = await api.get('projects', 'project-1')
    const row = await api.get('processes', 'process-1-3')
    const preview = await api.previewChange({
      projectId: project.id,
      baseVersion: project.version,
      reason: 'Move',
      edits: [1, 2, 3].map((i) => ({
        processId: `process-1-${i}`,
        startDate: '2026-12-01',
        endDate: '2026-12-04',
      })),
    })
    expect(preview.exclusions).toEqual(
      expect.arrayContaining([
        { entityId: 'process-1-1', reason: 'actual-protected' },
        { entityId: 'process-1-2', reason: 'fixed' },
      ]),
    )
    const pending = await api.submitChange({
      previewId: preview.id,
      reason: 'Move',
      idempotencyKey: 'move',
    })
    expect((await api.get('processes', row.id)).startDate).toBe(row.startDate)
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Approved',
    })
    expect((await api.get('processes', row.id)).startDate).toBe('2026-12-01')
    expect(
      (await api.list('versions', { projectId: project.id })).total,
    ).toBeGreaterThan(1)
  })
  it('does not permit schedule bypass or hidden project discovery', async () => {
    const api = client()
    const row = await api.get('processes', 'process-1-3')
    await expect(
      api.update('processes', row.id, {
        version: row.version,
        startDate: '2026-12-01',
      }),
    ).rejects.toMatchObject({ problem: { code: 'preview-required' } })
    api.setScenario({ roles: ['guest'], projectIds: ['project-1'] })
    expect((await api.list('projects')).items.map((p) => p.id)).toEqual([
      'project-1',
    ])
    await expect(api.get('projects', 'project-2')).rejects.toMatchObject({
      problem: { status: 404 },
    })
    await expect(
      api.update('processes', row.id, { version: row.version, name: 'No' }),
    ).rejects.toMatchObject({ problem: { status: 403 } })
  })
  it('validates import rows and reprocesses only failed rows', async () => {
    const api = client()
    const job = await api.createImport({
      projectId: 'project-1',
      name: 'Import',
      format: 'xlsx',
      idempotencyKey: 'file',
      rows: [
        {
          code: '00001',
          name: 'New',
          startDate: '2026-12-01',
          endDate: '2026-12-02',
          effort: 0,
        },
        {
          code: '00002',
          name: 'Invalid',
          startDate: 'bad',
          endDate: '2026-12-02',
        },
      ],
    })
    expect(job.rows[1].status).toBe('failed')
    const committed = await api.commitImport(job.id, job.version)
    expect(committed.rows[0].status).toBe('applied')
    expect(committed.status).toBe('failed')
    const retried = await api.retryJob(job.id, committed.version, 'retry', [
      {
        code: '00002',
        name: 'Fixed',
        startDate: '2026-12-03',
        endDate: '2026-12-04',
        effort: null,
      },
    ])
    const done = await api.commitImport(retried.id, retried.version)
    expect(done.status).toBe('completed')
    const rows = (
      await api.list('processes', { projectId: 'project-1', search: '0000' })
    ).items
    expect(rows).toHaveLength(2)
    expect(rows.map((r) => r.code).sort()).toEqual(['00001', '00002'])
  })
  it('binds cursors to search and stores preferences across clients', async () => {
    const name = crypto.randomUUID()
    const api = client(name)
    const page = await api.list('processes', {
      projectId: 'project-1',
      limit: 2,
    })
    expect(page.items).toHaveLength(2)
    const next = await api.list('processes', {
      projectId: 'project-1',
      limit: 2,
      cursor: page.nextCursor!,
    })
    expect(next.items[0].id).not.toBe(page.items[0].id)
    await expect(
      api.list('processes', {
        projectId: 'project-2',
        limit: 2,
        cursor: page.nextCursor!,
      }),
    ).rejects.toMatchObject({ problem: { status: 400 } })
    const prefs = await api.getPreferences()
    await api.savePreferences({ ...prefs, locale: 'en', theme: 'dark' })
    expect(await client(name).getPreferences()).toMatchObject({
      locale: 'en',
      theme: 'dark',
    })
  })
  it('preserves master canonical values until trial publication is approved', async () => {
    const api = client()
    const master = await api.get('masters', 'template-standard')
    const trial = await api.trialMaster(master.id, master.version, {
      ...master.values,
      baseEffort: 32,
    })
    const change = await api.requestMasterPublication({
      masterId: master.id,
      version: master.version,
      trialId: trial.id,
      reason: 'Update',
      idempotencyKey: 'publish',
    })
    expect((await api.get('masters', master.id)).values.baseEffort).toBe(16)
    await api.decideChange({
      changeId: change.id,
      version: change.version,
      decision: 'approve',
      reason: 'Reviewed',
    })
    expect((await api.get('masters', master.id)).values.baseEffort).toBe(32)
  })
  it('never downloads unscanned attachments and keeps real content', async () => {
    const api = client()
    const job = await api.uploadAttachment({
      projectId: 'project-1',
      processId: 'process-1-3',
      name: 'Document',
      content: 'SGVsbG8=',
      contentEncoding: 'base64',
      fileName: 'hello.txt',
      mediaType: 'text/plain',
      idempotencyKey: 'attachment',
    })
    await expect(api.downloadJob(job.id)).rejects.toMatchObject({
      problem: { code: 'download-unavailable' },
    })
    const scanned = await api.setAttachmentScan(job.id, job.version, 'clean')
    expect(scanned.status).toBe('completed')
    expect((await api.downloadJob(job.id)).content).toBe('SGVsbG8=')
  })
  it('restores dependent links on undo without clobbering later edits', async () => {
    const api = client()
    const row = await api.get('processes', 'process-1-3')
    const before = await api.get('processes', 'process-1-4')
    const deleted = await api.delete('processes', row.id, row.version)
    expect((await api.get('processes', before.id)).dependencies).not.toContain(
      row.id,
    )
    await api.restore('processes', row.id, deleted.version)
    expect((await api.get('processes', before.id)).dependencies).toContain(
      row.id,
    )
  })
  it('deduplicates submission and decisions with receipts and rejects a changed body', async () => {
    const api = client()
    const project = await api.get('projects', 'project-1')
    const preview = await api.previewChange({
      projectId: project.id,
      baseVersion: project.version,
      reason: 'Move',
      edits: [
        {
          processId: 'process-1-3',
          startDate: '2026-12-01',
          endDate: '2026-12-02',
        },
      ],
    })
    const input = {
      previewId: preview.id,
      reason: 'Move',
      idempotencyKey: 'submit',
    }
    const pending = await api.submitChange(input)
    expect((await api.submitChange(input)).id).toBe(pending.id)
    await expect(
      api.submitChange({ ...input, reason: 'Different' }),
    ).rejects.toMatchObject({ problem: { status: 409 } })
    const decision = {
      changeId: pending.id,
      version: pending.version,
      decision: 'approve' as const,
      reason: 'OK',
      idempotencyKey: 'decide',
    }
    const approved = await api.decideChange(decision)
    expect((await api.decideChange(decision)).id).toBe(approved.id)
    expect(await api.getOperationReceipt('decide')).toMatchObject({
      status: 'accepted',
      result: { status: 'approved' },
    })
  })
  it('rejects a stale preview without partially applying changes', async () => {
    const api = client()
    const project = await api.get('projects', 'project-1')
    const row = await api.get('processes', 'process-1-3')
    const preview = await api.previewChange({
      projectId: project.id,
      baseVersion: project.version,
      reason: 'Move',
      edits: [
        { processId: row.id, startDate: '2026-12-01', endDate: '2026-12-02' },
      ],
    })
    await api.update('processes', row.id, {
      version: row.version,
      name: 'Updated',
    })
    await expect(
      api.submitChange({
        previewId: preview.id,
        reason: 'Move',
        idempotencyKey: 'stale',
      }),
    ).rejects.toMatchObject({ problem: { code: 'stale-change-set' } })
    expect((await api.get('processes', row.id)).startDate).toBe(row.startDate)
  })
  it('does not expose master approval or failed/unknown receipts to a guest', async () => {
    const api = client()
    const trial = await api.trialMaster('template-standard', 1, {
      baseEffort: 32,
    })
    await api.requestMasterPublication({
      masterId: 'template-standard',
      version: 1,
      trialId: trial.id,
      reason: 'Change',
      idempotencyKey: 'master',
    })
    api.setScenario({ roles: ['guest'], projectIds: ['project-1'] })
    expect((await api.list('changes')).items).toHaveLength(0)
    api.setScenario({ failure: 'unknown' })
    await expect(
      api.update('processes', 'process-1-3', { version: 1, name: 'Unknown' }),
    ).rejects.toMatchObject({ problem: { code: 'result-unknown' } })
    expect(await api.getOperationReceipt('missing')).toEqual({
      status: 'unknown',
      result: null,
    })
    api.setScenario({})
    expect((await api.get('processes', 'process-1-3')).name).not.toBe('Unknown')
  })
  it('supports Japanese cursors, meaningful empty searches and working-day capacity with zero versus unknown', async () => {
    const api = client()
    const page = await api.list('processes', { search: '設計', limit: 1 })
    expect(page.nextCursor).not.toBeNull()
    await expect(
      api.list('processes', {
        search: '設計',
        limit: 1,
        cursor: page.nextCursor!,
      }),
    ).resolves.toBeDefined()
    const empty = await api.list('processes', {
      projectId: 'project-1',
      conditions: [{ field: 'effort', operator: 'empty', value: null }],
    })
    expect(empty.items).toHaveLength(2)
    const zero = await api.getCapacity('project-2', {
      startDate: '2026-11-10',
      endDate: '2026-11-10',
    })
    const unknown = await api.getCapacity('project-3', {
      startDate: '2026-11-10',
      endDate: '2026-11-10',
    })
    expect(zero.items[0]).toMatchObject({
      capacity: 0,
      remaining: expect.any(Number),
    })
    expect(unknown.items[0]).toMatchObject({ capacity: null, remaining: null })
  })
  it('aggregates shared resources once and rejects out-of-scope projects', async () => {
    const name = crypto.randomUUID()
    const database = new WorkspaceDatabase(name)
    await database.initialize()
    const date = '2026-11-16'
    const period = { startDate: date, endDate: date }
    const projects = ['project-1', 'project-2']
    const processIds = ['process-1-4', 'process-2-4']
    for (const id of processIds) {
      const process = (await database.read('processes', id))!
      await database.put('processes', {
        ...process,
        ...period,
        effort: 8,
        resourceIds: ['resource-person-1'],
      })
    }
    database.close()
    const api = client(name)
    const read = vi.spyOn(WorkspaceDatabase.prototype, 'all')
    const result = await api.getProjectCapacity(projects, period)
    expect(read.mock.calls.filter(([key]) => key === 'processes')).toHaveLength(
      1,
    )
    const shared = result.items.filter(
      (row) => row.resourceId === 'resource-person-1',
    )
    expect(shared).toEqual([
      expect.objectContaining({
        capacity: 8,
        demand: 16,
        remaining: -8,
        processIds,
      }),
    ])
    expect(result.items.some((row) => row.resourceId === 'resource-3')).toBe(
      false,
    )
    api.setScenario({ projectIds: ['project-1'] })
    await expect(
      api.getProjectCapacity(projects, period),
    ).rejects.toMatchObject({
      problem: { status: 404 },
    })
    const single = await api.getProjectCapacity(['project-1'], period)
    expect(
      single.items.find((row) => row.resourceId === 'resource-person-1'),
    ).toMatchObject({
      capacity: 8,
      demand: 8,
      remaining: 0,
      processIds: ['process-1-4'],
    })
  })
  it('counts seeded resource assignments within the project period', async () => {
    const api = client()
    const project = await api.get('projects', 'project-1')
    const { items } = await api.getCapacity(project.id, {
      startDate: project.startDate,
      endDate: project.endDate,
    })
    expect(items).toContainEqual(
      expect.objectContaining({
        resourceId: 'resource-1',
        date: '2026-11-16',
        capacity: 8,
        demand: 8,
        processIds: ['process-1-4'],
      }),
    )
  })
  it('surfaces database initialization failure without changing to memory', async () => {
    vi.spyOn(WorkspaceDatabase.prototype, 'open').mockRejectedValue(
      new Error('Blocked'),
    )
    const api = client()
    await expect(api.list('projects')).rejects.toMatchObject({
      problem: { code: 'indexeddb-initialization-failed', status: 503 },
    })
    await expect(api.signIn()).rejects.toMatchObject({
      problem: { code: 'indexeddb-initialization-failed' },
    })
  })
  it('preserves published master values and names through draft and approval', async () => {
    const api = client()
    const original = await api.get('masters', 'template-standard')
    const draft = await api.update('masters', original.id, {
      version: original.version,
      name: 'Candidate',
      values: { baseEffort: 40 },
    })
    expect(draft).toMatchObject({
      name: original.name,
      values: original.values,
      draftValues: { baseEffort: 40 },
    })
    const trial = await api.trialMaster(draft.id, draft.version, {
      multiplier: 2,
    })
    const pending = await api.requestMasterPublication({
      masterId: draft.id,
      version: draft.version,
      trialId: trial.id,
      reason: 'New',
      idempotencyKey: 'pub',
    })
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'OK',
    })
    expect(await api.get('masters', draft.id)).toMatchObject({
      name: 'Candidate',
      values: { baseEffort: 40 },
      draftValues: null,
    })
  })
  it('routes imported schedule updates to approval and maintains original workbook row numbers', async () => {
    const api = client()
    const process = await api.get('processes', 'process-1-3')
    const job = await api.createImport({
      projectId: process.projectId,
      name: 'Reschedule',
      format: 'xlsx',
      idempotencyKey: 'import-approval',
      rows: [
        {
          _row: 7,
          id: process.id,
          code: process.code,
          version: process.version,
          action: 'update',
          name: process.name,
          startDate: '2026-12-01',
          endDate: '2026-12-03',
        },
      ],
    })
    const confirmed = await api.commitImport(job.id, job.version)
    expect(confirmed.rows[0]).toMatchObject({ row: 7, status: 'pending' })
    expect((await api.get('processes', process.id)).startDate).toBe(
      process.startDate,
    )
    const change = await api.get('changes', confirmed.rows[0].approvalId!)
    await api.decideChange({
      changeId: change.id,
      version: change.version,
      decision: 'approve',
      reason: 'OK',
    })
    expect((await api.get('jobs', job.id)).status).toBe('completed')
    expect((await api.get('processes', process.id)).startDate).toBe(
      '2026-12-01',
    )
  })
  it('reopens asynchronous export jobs and downloads only persisted completed content', async () => {
    const databaseName = crypto.randomUUID(),
      api = client(databaseName)
    const job = await api.createExport({
      projectId: 'project-1',
      name: 'Workbook',
      format: 'xlsx',
      content: 'UEs=',
      contentEncoding: 'base64',
      fileName: 'project.xlsx',
      mediaType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      idempotencyKey: 'export',
    })
    expect(job.status).toBe('pending')
    await expect(api.downloadJob(job.id)).rejects.toMatchObject({
      problem: { code: 'download-unavailable' },
    })
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000)
    const reopened = client(databaseName)
    expect((await reopened.get('jobs', job.id)).status).toBe('completed')
    expect((await reopened.downloadJob(job.id)).content).toBe('UEs=')
  })
  it('generates preview candidates and protects manual edits on regeneration', async () => {
    const api = client()
    const project = await api.get('projects', 'project-1')
    const input = {
      projectId: project.id,
      baseVersion: project.version,
      startDate: '2026-12-01',
      policy: 'preserve-manual' as const,
    }
    const preview = await api.trialGeneration(input)
    expect(preview.diffs).toHaveLength(3)
    const change = await api.applyGeneration({
      previewId: preview.id,
      reason: 'Generate',
      idempotencyKey: 'generate',
    })
    await api.decideChange({
      changeId: change.id,
      version: change.version,
      decision: 'approve',
      reason: 'OK',
    })
    const generated = await api.get('processes', preview.diffs[0].entityId)
    const edited = await api.update('processes', generated.id, {
      version: generated.version,
      name: 'Manual edit',
    })
    const current = await api.get('projects', project.id)
    const next = await api.trialGeneration({
      ...input,
      baseVersion: current.version,
    })
    expect(next.generationDetails?.allocation?.rows).toContainEqual(
      expect.objectContaining({
        entityId: generated.id,
        retainedProcess: {
          code: edited.code,
          name: edited.name,
          names: edited.names,
        },
      }),
    )
    expect(next.exclusions).toContainEqual({
      entityId: generated.id,
      reason: 'manual-protected',
    })
  })
  it('restores deleted rows through version preview without rewriting historical snapshots', async () => {
    const api = client()
    const row = await api.get('processes', 'process-1-3')
    const original = await api.get('versions', 'version-1-1')
    await api.delete('processes', row.id, row.version)
    const project = await api.get('projects', row.projectId)
    const preview = await api.previewRestore({
      projectId: project.id,
      baseVersion: project.version,
      versionId: original.id,
      scope: 'processes',
      reason: 'Restore',
    })
    const pending = await api.submitChange({
      previewId: preview.id,
      reason: 'Restore',
      idempotencyKey: 'restore-version',
    })
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'OK',
    })
    expect(await api.get('processes', row.id)).toMatchObject({
      name: row.name,
      deletedAt: null,
    })
    expect(await api.get('versions', original.id)).toEqual(original)
  })
  it('transforms real integration source rows with provenance and explicit missing-source failure', async () => {
    const api = client()
    const initial = await api.get('integrations', 'integration-1')
    expect(
      (await api.runIntegration(initial.id, initial.version, true)).status,
    ).toBe('failed')
    const integration = await api.update('integrations', initial.id, {
      version: initial.version,
      mappingColumns: [
        {
          source: 'amount',
          target: 'effort',
          type: 'number',
          defaultValue: null,
          expression: 'value * 1.2',
        },
        { source: 'code', target: 'code', type: 'text', defaultValue: null },
        {
          source: 'optional',
          target: 'optional',
          type: 'number',
          defaultValue: 5,
        },
      ],
    })
    expect(
      await api.testMapping(integration.id, integration.version, {
        amount: '10',
        code: '00001',
        optional: null,
      }),
    ).toEqual({
      values: { effort: 12, code: '00001', optional: null },
      errors: {},
    })
    const job = await api.runIntegration(
      integration.id,
      integration.version,
      false,
    )
    expect(job).toMatchObject({
      status: 'completed',
      provenance: {
        sourceId: integration.id,
        mappingVersion: integration.mappingVersion,
        trial: false,
      },
    })
    expect(job.rows[0].outputValues).toMatchObject({
      effort: 12,
      code: '00001',
      optional: null,
    })
  })
  it('fills legacy blank WBS numbers once without changing user data or other projects', async () => {
    const db = new WorkspaceDatabase(crypto.randomUUID())
    try {
      await db.initialize()
      const root = (await db.read('wbs', 'wbs-1-1'))!
      const child = (await db.read('wbs', 'wbs-1-2'))!
      const other = (await db.read('wbs', 'wbs-2-1'))!
      await db.put('wbs', { ...root, code: '' })
      await db.put('wbs', { ...child, code: ' ' })
      await db.metadata.put({ key: 'schemaVersion', value: 12 })
      await db.initialize()
      expect(await db.read('wbs', root.id)).toEqual(root)
      expect(await db.read('wbs', child.id)).toEqual({ ...child, code: '1.1' })
      expect(await db.read('wbs', other.id)).toEqual(other)
      const repaired = await db.all('wbs')
      await db.initialize()
      expect(await db.all('wbs')).toEqual(repaired)
    } finally {
      await db.delete()
    }
  })
  it('numbers new tasks under preserve and reserves moved numbers across the project', async () => {
    const databaseName = crypto.randomUUID()
    const api = client(databaseName)
    const projectId = 'project-4'
    const { defaults } = await api.getWbsMetadata(projectId)
    const task = {
      ...defaults,
      projectId,
      name: 'Task',
      names: { ja: '作業', en: 'Task' },
      description: '',
      code: '',
      parentId: null,
      order: 1,
      startDate: null,
      endDate: null,
      assigneeIds: [],
      processIds: [],
      comments: [],
      progressBasis: '',
    }
    const root = await api.create('wbs', task)
    const other = await api.create('wbs', { ...task, order: 2 })
    expect([root.code, other.code]).toEqual(['1', '2'])
    const child = await api.create('wbs', { ...task, parentId: root.id })
    expect(child.code).toBe('1.1')
    const moved = await api.update('wbs', child.id, {
      version: child.version,
      parentId: other.id,
    })
    expect(moved.code).toBe(child.code)
    const next = await api.create('wbs', { ...task, parentId: root.id })
    expect(next.code).toBe('1.2')
    const renumbered = await api.update('wbs', child.id, {
      version: moved.version,
      numberingPolicy: 'renumber',
    })
    expect(renumbered.code).toBe('2.1')
    const reopened = client(databaseName)
    const saved = (await reopened.list('wbs', { projectId })).items
    expect(saved.map((row) => row.code).sort()).toEqual([
      '1',
      '1.2',
      '2',
      '2.1',
    ])
  })
  it('supports nullable WBS dates, metadata-driven creation and numbering', async () => {
    const api = client()
    const metadata = await api.getWbsMetadata('project-1')
    const row = await api.create('wbs', {
      projectId: 'project-1',
      name: 'Unscheduled',
      names: { ja: 'Unscheduled', en: 'Unscheduled' },
      description: '',
      code: 'temporary',
      parentId: null,
      order: 7,
      ...metadata.defaults,
      numberingPolicy: 'renumber',
      startDate: null,
      endDate: null,
      assigneeIds: [],
      processIds: [],
      progressBasis: '',
      comments: [],
    })
    // The seeded root and its children already hold preserved numbers 1–5.
    expect((await api.get('wbs', row.id)).code).toBe('6')
    expect((await api.get('wbs', row.id)).startDate).toBeNull()
  })
  it('duplicates a hierarchy, real documents and assignments with safe actual-value defaults', async () => {
    const api = client()
    const root = await api.get('processes', 'process-1-1')
    await api.uploadAttachment({
      projectId: root.projectId,
      processId: root.id,
      name: 'Drawing',
      content: 'SGVsbG8=',
      contentEncoding: 'base64',
      fileName: 'drawing.txt',
      mediaType: 'text/plain',
      idempotencyKey: 'copy-document',
    })
    const copy = await api.duplicateProcess({
      processId: root.id,
      version: root.version,
      includeChildren: true,
      name: 'New assembly',
      baseDate: '2026-12-01',
      copyDependencies: true,
      copyResources: true,
      copyDocuments: true,
      copyComments: true,
      orderNumber: '00099',
      productionNumber: 'P-99',
    })
    expect(copy).toMatchObject({
      name: 'New assembly',
      startDate: '2026-12-01',
      actualStartDate: null,
      fixed: false,
      progress: 0,
    })
    expect(
      (await api.list('processes', { parentId: copy.id })).items,
    ).toHaveLength(4)
    expect(
      (await api.list('jobs')).items.some(
        (job) => job.processId === copy.id && job.content === 'SGVsbG8=',
      ),
    ).toBe(true)
    await expect(
      api.duplicateProcess({
        processId: root.id,
        version: root.version,
        includeChildren: false,
        name: 'Unsafe',
        copyActuals: true,
      }),
    ).rejects.toMatchObject({
      problem: { code: 'actual-copy-requires-exception' },
    })
  })
  it('creates a project and retains membership and linked data across clients', async () => {
    const name = crypto.randomUUID(),
      api = client(name)
    const original = await api.get('projects', 'project-1')
    const input = Object.fromEntries(
      Object.entries(original).filter(
        ([key]) => !['id', 'version', 'updatedAt', 'deletedAt'].includes(key),
      ),
    ) as CreateInput<'projects'>
    const project = await api.create('projects', {
      ...input,
      code: 'PJ-NEW',
      name: 'New project',
    })
    expect(
      (await client(name).list('projects')).items.some(
        (row) => row.id === project.id,
      ),
    ).toBe(true)
    const process = await api.get('processes', 'process-1-3')
    const copy = await api.duplicateProcess({
      processId: process.id,
      version: process.version,
      includeChildren: false,
      targetProjectId: project.id,
      name: 'Independent',
      copyResources: false,
      copyDependencies: false,
      copyComments: false,
    })
    expect(copy).toMatchObject({
      projectId: project.id,
      wbsId: null,
      parentId: null,
      resourceIds: [],
      dependencies: [],
    })
    await expect(
      api.delete(
        'projects',
        project.id,
        (await api.get('projects', project.id)).version,
      ),
    ).rejects.toMatchObject({ problem: { code: 'project-has-processes' } })
    expect(await api.get('processes', copy.id)).toMatchObject({
      projectId: project.id,
    })
    await publishValues(api, 'master-version-policy', {
      projectDeletion: 'cascade',
    })
    await api.delete(
      'projects',
      project.id,
      (await api.get('projects', project.id)).version,
    )
    await expect(api.get('processes', copy.id)).rejects.toMatchObject({
      problem: { status: 404 },
    })
  })
  it('previews dependencies, working-day adjustments, cascading and nondate bulk edits together', async () => {
    const api = client(),
      project = await api.get('projects', 'project-1')
    const preview = await api.previewChange({
      projectId: project.id,
      baseVersion: project.version,
      reason: 'Replan',
      cascade: true,
      skipHolidays: true,
      edits: [
        {
          processId: 'process-1-3',
          startDate: '2026-11-21',
          endDate: '2026-11-23',
        },
      ],
      patches: [
        {
          processId: 'process-1-3',
          changes: { barColor: '#ff0000', status: 'blocked' },
        },
      ],
      dependencies: [
        {
          processId: 'process-1-4',
          predecessorId: 'process-1-3',
          type: 'FS',
          lag: 2,
        },
      ],
    })
    const after = preview.diffs.find(
      (diff) => diff.entityId === 'process-1-3',
    )!.after!
    expect(after).toMatchObject({
      startDate: '2026-11-24',
      endDate: '2026-11-24',
      barColor: '#ff0000',
      status: 'blocked',
    })
    const pending = await api.submitChange({
      previewId: preview.id,
      reason: 'Review',
      idempotencyKey: 'replan',
    })
    const returned = await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'return',
      reason: 'Revise',
    })
    expect(returned.status).toBe('returned')
    expect((await api.get('processes', 'process-1-3')).barColor).not.toBe(
      '#ff0000',
    )
    await expect(
      api.previewChange({
        projectId: project.id,
        baseVersion: project.version,
        reason: 'Cycle',
        edits: [],
        dependencies: [
          {
            processId: 'process-1-3',
            predecessorId: 'process-1-4',
            type: 'FS',
            lag: 0,
          },
        ],
      }),
    ).rejects.toMatchObject({ problem: { code: 'dependency-cycle' } })
  })
  it.each(['auto-resolve', 'manual-resolve'])(
    'retains alert history when a delay clears under %s',
    async (mode) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-18T06:00:00Z'))
      try {
        const api = client()
        if (mode === 'manual-resolve')
          await publishValues(api, 'master-alert-rule', {
            delayResolution: mode,
          })
        const row = await api.get('processes', 'process-1-3')
        const original = await api.get('alerts', 'alert-1')
        await api.getProjectSummary(row.projectId)
        expect(await api.get('alerts', original.id)).toEqual(original)
        await api.update('processes', row.id, {
          version: row.version,
          status: 'completed',
          progress: 100,
          actualEndDate: '2026-11-17',
        })
        const stored = await api.get('alerts', original.id)
        expect(stored.notificationStatus).toBe(original.notificationStatus)
        expect(stored.names).toEqual(original.names)
        if (mode === 'manual-resolve') expect(stored).toEqual(original)
        else
          expect(stored).toMatchObject({
            status: 'resolved',
            version: original.version + 1,
            resolvedAt: new Date().toISOString(),
          })
        const summary = await api.getProjectSummary(row.projectId)
        expect(summary.delayResolution).toBe(mode)
        const count = (id: string) =>
          summary.metrics.find((m) => m.id === id)?.value
        expect(count('delayed')).toBe(2)
        expect(count('alerts')).toBe(mode === 'manual-resolve' ? 3 : 2)
        if (mode === 'manual-resolve') {
          await api.transitionAlert(original.id, original.version, 'resolved')
          expect(
            (await api.getProjectSummary(row.projectId)).metrics.find(
              (m) => m.id === 'alerts',
            )?.value,
          ).toBe(2)
        }
      } finally {
        vi.useRealTimers()
      }
    },
  )
  it('keeps alert resolution separate from notification retry and enforces authorization', async () => {
    const api = client(),
      alert = await api.get('alerts', 'alert-1')
    const acknowledged = await api.transitionAlert(
      alert.id,
      alert.version,
      'acknowledged',
    )
    const pending = await api.resendNotification(alert.id, acknowledged.version)
    expect(pending).toMatchObject({
      status: 'acknowledged',
      notificationStatus: 'pending',
    })
    const resolved = await api.transitionAlert(
      alert.id,
      pending.version,
      'resolved',
    )
    await expect(
      api.resendNotification(alert.id, resolved.version),
    ).rejects.toMatchObject({ problem: { code: 'alert-resolved' } })
    api.setScenario({ roles: [] })
    await expect(
      api.transitionAlert(alert.id, resolved.version, 'open'),
    ).rejects.toMatchObject({ problem: { status: 403 } })
  })
  it('reports stale and invalid personal settings without persisting invalid values', async () => {
    const api = client(),
      preferences = await api.getPreferences()
    await expect(
      api.savePreferences({ ...preferences, timeZone: 'Invalid/Zone' }),
    ).rejects.toMatchObject({
      problem: { errors: { timeZone: ['invalid-time-zone'] } },
    })
    await expect(
      api.savePreferences({ ...preferences, capacityAxis: 'bad' as 'shared' }),
    ).rejects.toMatchObject({ problem: { code: 'invalid-preferences' } })
    await expect(
      api.savePreferences({ ...preferences, locale: 'bad' as 'ja' }),
    ).rejects.toMatchObject({ problem: { code: 'invalid-preferences' } })
    await api.savePreferences({ ...preferences, locale: 'en' })
    await expect(api.savePreferences(preferences)).rejects.toMatchObject({
      problem: { status: 412 },
    })
    expect((await api.getPreferences()).locale).toBe('en')
  })
  it('rejects invalid entity shapes and dynamic attribute types with field errors', async () => {
    const api = client(),
      row = await api.get('processes', 'process-1-3')
    await expect(
      api.update('processes', row.id, { version: row.version, progress: 101 }),
    ).rejects.toMatchObject({
      problem: { status: 422, errors: { progress: expect.any(Array) } },
    })
    await expect(
      api.update('processes', row.id, {
        version: row.version,
        attributes: { quantity: 'not a number' },
      }),
    ).rejects.toMatchObject({
      problem: {
        status: 422,
        errors: { 'attributes.quantity': expect.any(Array) },
      },
    })
  })
  it('requires current trial results and expectations before master publication', async () => {
    const api = client(),
      master = await api.get('masters', 'template-standard')
    const draft = await api.update('masters', master.id, {
      version: master.version,
      values: { expression: 'value * factor' },
    })
    const failed = await api.trialMaster(draft.id, draft.version, {
      value: 10,
      factor: 1.2,
      expectedEffort: 13,
    })
    expect(failed.results).toMatchObject({ effort: 12, difference: -1 })
    await expect(
      api.requestMasterPublication({
        masterId: draft.id,
        version: draft.version,
        trialId: failed.id,
        reason: 'Publish',
        idempotencyKey: 'bad-trial',
      }),
    ).rejects.toMatchObject({ problem: { code: 'trial-errors' } })
    const valid = await api.trialMaster(draft.id, draft.version, {
      value: 10,
      factor: 1.2,
      expectedEffort: 12,
    })
    await api.update('masters', draft.id, {
      version: draft.version,
      values: { expression: 'value * 2' },
    })
    await expect(
      api.requestMasterPublication({
        masterId: draft.id,
        version: draft.version + 1,
        trialId: valid.id,
        reason: 'Publish',
        idempotencyKey: 'old-trial',
      }),
    ).rejects.toMatchObject({ problem: { code: 'stale-trial' } })
  })
  it('retries held integration units from original input while preserving successful rows', async () => {
    const api = client(),
      original = await api.get('integrations', 'integration-1')
    const integration = await api.update('integrations', original.id, {
      version: original.version,
      retryCount: 0,
      mappingColumns: [
        {
          source: 'amount',
          target: 'effort',
          type: 'number',
          defaultValue: null,
        },
      ],
    })
    await api.testMapping(integration.id, integration.version, {
      amount: 'bad',
    })
    const held = await api.runIntegration(
      integration.id,
      integration.version,
      false,
    )
    expect(held.status).toBe('held')
    const repaired = await api.retryJob(held.id, held.version, 'repair-held', [
      { _row: 1, amount: '12' },
    ])
    expect(repaired).toMatchObject({
      status: 'completed',
      rows: [{ row: 1, values: { effort: 12 }, status: 'applied' }],
    })
    expect(
      (await api.list('jobs', { integrationId: integration.id, limit: 1 }))
        .total,
    ).toBe(1)
  })
  it('returns metadata-driven forms and diagnoses connections and mapping conversions', async () => {
    const api = client()
    const definitions = await api.getMasterDefinitions()
    const definition = await api.getIntegrationDefinition()
    const metadata = await api.getProcessMetadata('project-1')
    // Attribute definitions are edited in their own section, so the generic
    // settings only keep the validity period (#94).
    expect(
      definitions
        .find((item) => item.kind === 'attribute')!
        .fields.map((field) => field.id),
    ).toEqual(['validFrom', 'validTo'])
    expect(definition.methodFields!.database).toContain('primaryKey')
    expect(metadata).toMatchObject({
      canEdit: true,
      defaults: { calendarId: 'calendar-standard' },
    })
    const initial = await api.get('integrations', 'integration-1')
    const integration = await api.update('integrations', initial.id, {
      version: initial.version,
      method: 'rest',
      mappingColumns: [
        { source: 'date', target: 'date', type: 'date', defaultValue: null },
        {
          source: 'enabled',
          target: 'enabled',
          type: 'boolean',
          defaultValue: null,
        },
      ],
    })
    expect(
      await api.testConnection(integration.id, integration.version),
    ).toEqual({ success: false, errors: ['endpoint-required'] })
    expect(
      await api.testMapping(integration.id, integration.version, {
        date: '2026-12-01',
        enabled: 'false',
      }),
    ).toEqual({ values: { date: '2026-12-01', enabled: false }, errors: {} })
    const secret = await api.saveIntegrationSecret(
      integration.id,
      integration.version,
      'synthetic-test-token',
    )
    expect(secret.hasSecret).toBe(true)
    expect(JSON.stringify(secret)).not.toContain('synthetic-test-token')
  })
  it('migrates old IndexedDB records without discarding user-authored content', async () => {
    const name = crypto.randomUUID(),
      old = new Dexie(name)
    old.version(1).stores({ entities: '&key,resource', metadata: '&key' })
    await old.open()
    const project = { ...seedData().projects[0], name: 'User-authored plan' }
    await old.table('entities').put({
      key: `projects:${project.id}`,
      resource: 'projects',
      entity: project,
    })
    const legacyPreferences = Object.fromEntries(
      Object.entries(defaultPreferences).filter(
        ([key]) =>
          !['density', 'progressFractionDigits', 'progressRounding'].includes(
            key,
          ),
      ),
    )
    await old.table('metadata').bulkPut([
      { key: 'initialized', value: true },
      { key: 'schemaVersion', value: 1 },
      { key: 'session', value: true },
      { key: 'preferences', value: legacyPreferences },
    ])
    old.close()
    const migrated = client(name)
    expect((await migrated.get('projects', project.id)).name).toBe(
      'User-authored plan',
    )
    expect(
      (await migrated.getProcessMetadata(project.id)).processTypes,
    ).not.toHaveLength(0)
    expect(await migrated.getPreferences()).toMatchObject({
      density: 'compact',
      progressFractionDigits: 1,
      progressRounding: 'round',
    })
    expect((await migrated.list('projects')).items).toHaveLength(1)
    expect((await migrated.list('processes')).items).toHaveLength(0)
    expect((await migrated.list('jobs')).items).toHaveLength(0)
  })
  it.each([9, 10, 11])(
    'retires the legacy resource placeholder once from schema %i',
    async (schema) => {
      const db = new WorkspaceDatabase(crypto.randomUUID())
      try {
        await db.initialize()
        const seed = seedData()
        const placeholder = {
          ...seed.masters.find((row) => row.kind === 'resource')!,
          id: 'master-resource',
          name: '資源',
          names: { ja: '資源', en: 'Resources' },
          code: 'RESOURCE',
        }
        const other = { ...placeholder, id: 'custom' }
        await db.put('masters', other)
        await db.put('masters', placeholder)
        if (schema !== 9)
          await db.put('resources', {
            ...seed.resources[0],
            id: placeholder.id,
            name: placeholder.name,
            names: placeholder.names,
            code: placeholder.code,
          })
        await db.metadata.put({ key: 'schemaVersion', value: schema })
        await db.initialize()
        const master = await db.read('masters', placeholder.id)
        expect(master?.deletedAt).toBeTruthy()
        expect((await db.read('resources', placeholder.id))?.deletedAt).toBe(
          schema === 9 ? undefined : master?.deletedAt,
        )
        expect(await db.read('masters', other.id)).toEqual(other)
        await db.initialize()
        expect(await db.read('masters', placeholder.id)).toEqual(master)
      } finally {
        await db.delete()
      }
    },
  )
  it('keeps a user-edited resource with the old placeholder ID', async () => {
    const db = new WorkspaceDatabase(crypto.randomUUID())
    try {
      await db.initialize()
      const edited = {
        ...seedData().masters.find((row) => row.kind === 'resource')!,
        id: 'master-resource',
        code: 'RESOURCE',
        version: 2,
      }
      await db.put('masters', edited)
      await db.metadata.put({ key: 'schemaVersion', value: 11 })
      await db.initialize()
      expect(await db.read('masters', edited.id)).toEqual(edited)
    } finally {
      await db.delete()
    }
  })
  it.each(['upgrade', 'fallback'] as const)(
    'migrates resource parents only into master values via %s',
    async (mode) => {
      const name = crypto.randomUUID()
      const old = new Dexie(name)
      old.version(mode === 'upgrade' ? 9 : 10).stores({
        entities: '&key,resource',
        metadata: '&key',
      })
      await old.open()
      const resource = {
        ...seedData().resources[0],
        parentId: 'custom-parent',
        name: 'Custom resource',
      }
      await old.table('entities').put({
        key: `resources:${resource.id}`,
        resource: 'resources',
        entity: resource,
      })
      await old.table('metadata').bulkPut([
        { key: 'initialized', value: true },
        { key: 'schemaVersion', value: 9 },
      ])
      old.close()
      const database = new WorkspaceDatabase(name)
      try {
        await database.initialize()
        const master = await database.read('masters', resource.id)
        expect(master).toMatchObject({
          name: 'Custom resource',
          values: { parentId: 'custom-parent' },
        })
        expect(master).not.toHaveProperty('parentId')
        expect(await database.read('resources', resource.id)).toEqual(resource)
      } finally {
        await database.delete()
      }
    },
  )
  it('rejects restoration when the published parent was deleted despite a different draft parent', async () => {
    const name = crypto.randomUUID()
    const database = new WorkspaceDatabase(name)
    await database.initialize()
    const seed = seedData()
    const resource = seed.resources[0]
    const master = seed.masters.find((item) => item.id === resource.id)!
    for (const id of ['parent-old', 'parent-new', 'child']) {
      const isChild = id === 'child'
      await database.put('resources', {
        ...resource,
        id,
        projectId: null,
        parentId: isChild ? 'parent-old' : null,
        deletedAt: isChild ? '2026-12-01T00:00:00.000Z' : null,
      })
      await database.put('masters', {
        ...master,
        id,
        deletedAt: isChild ? '2026-12-01T00:00:00.000Z' : null,
        values: { ...master.values, parentId: isChild ? 'parent-old' : null },
        ...(isChild ? { draftValues: { parentId: 'parent-new' } } : {}),
      })
    }
    database.close()
    const api = client(name)
    const oldParent = await api.get('masters', 'parent-old')
    await api.delete('masters', oldParent.id, oldParent.version)
    await expect(
      api.restore('masters', 'child', master.version),
    ).rejects.toMatchObject({ problem: { code: 'invalid-parent' } })
  })
  it('publishes a child under an existing project-scoped resource', async () => {
    const api = client()
    const parent = await api.get('resources', 'resource-1')
    const source = await api.get('masters', parent.id)
    const input = Object.fromEntries(
      Object.entries(source).filter(
        ([key]) => !['id', 'version', 'updatedAt', 'deletedAt'].includes(key),
      ),
    ) as CreateInput<'masters'>
    const child = await api.create('masters', {
      ...input,
      id: 'resource-child',
      code: 'CHILD',
      status: 'draft',
      values: { ...source.values, parentId: parent.id },
    })
    const trial = await api.trialMaster(child.id, child.version, {})
    expect(trial.errors).toEqual({})
    const change = await api.requestMasterPublication({
      masterId: child.id,
      version: child.version,
      trialId: trial.id,
      reason: 'Publish child',
      idempotencyKey: crypto.randomUUID(),
    })
    await api.decideChange({
      changeId: change.id,
      version: change.version,
      decision: 'approve',
      reason: 'Approved child',
    })
    expect(await api.get('resources', child.id)).toMatchObject({
      parentId: parent.id,
      projectId: parent.projectId,
    })
  })
  it('preserves the project scope when publishing edits to an existing resource', async () => {
    const api = client()
    const parent = await api.get('resources', 'resource-1')
    await publishValues(api, parent.id, { capacity: 6 })
    expect(await api.get('resources', parent.id)).toMatchObject({
      projectId: parent.projectId,
      capacity: 6,
    })
  })
  it('allows a project-scoped resource to move under a shared parent', async () => {
    const api = client()
    await publishValues(api, 'resource-1', {
      parentId: 'resource-person-1',
    })
    expect(await api.get('resources', 'resource-1')).toMatchObject({
      projectId: 'project-1',
      parentId: 'resource-person-1',
    })
  })
  it('hides unpublished resource drafts under project-scoped parents from other projects', async () => {
    const api = client()
    const source = await api.get('masters', 'resource-1')
    const input = Object.fromEntries(
      Object.entries(source).filter(
        ([key]) => !['id', 'version', 'updatedAt', 'deletedAt'].includes(key),
      ),
    ) as CreateInput<'masters'>
    const parentDraft = await api.create('masters', {
      ...input,
      id: 'resource-parent-draft',
      code: 'PARENT-DRAFT',
      status: 'draft',
      values: { ...source.values, parentId: 'resource-1' },
    })
    const childDraft = await api.create('masters', {
      ...input,
      id: 'resource-child-draft',
      code: 'CHILD-DRAFT',
      status: 'draft',
      values: { ...source.values, parentId: parentDraft.id },
    })

    api.setScenario({ roles: ['employee'], projectIds: ['project-2'] })
    const resources = await api.list('masters', {
      conditions: [{ field: 'kind', operator: 'eq', value: 'resource' }],
    })
    expect(resources.items.map((master) => master.id)).not.toContain(
      childDraft.id,
    )
    await expect(api.get('masters', childDraft.id)).rejects.toMatchObject({
      problem: { status: 404 },
    })
  })
  it('removes persisted parent choices from resource master reads', async () => {
    const api = client()
    const master = await api.get('masters', 'resource-person-1')
    const parentField: FieldDefinition = {
      id: 'parentId',
      type: 'select',
      names: { ja: '親資源', en: 'Parent resource' },
      required: false,
      editable: true,
      searchable: false,
      defaultValue: null,
      options: [
        {
          code: 'project-private-resource',
          names: { ja: '限定資源', en: 'Private resource' },
        },
      ],
    }
    await api.update('masters', master.id, {
      version: master.version,
      schema: [parentField],
    })
    api.setScenario({ roles: ['employee'], projectIds: [] })

    const listed = await api.list('masters', {
      conditions: [{ field: 'id', operator: 'eq', value: master.id }],
    })
    const listedField = listed.items[0].draft?.schema?.find(
      (field) => field.id === 'parentId',
    )
    const fetched = await api.get('masters', master.id)
    const fetchedField = fetched.draft?.schema?.find(
      (field) => field.id === 'parentId',
    )

    expect(listedField).not.toHaveProperty('options')
    expect(fetchedField).not.toHaveProperty('options')
  })
  it('hides project-scoped resource masters outside the caller project scope', async () => {
    const api = client()
    api.setScenario({ roles: ['employee'], projectIds: ['project-1'] })
    const resources = await api.list('masters', {
      conditions: [{ field: 'kind', operator: 'eq', value: 'resource' }],
    })
    expect(resources.items.map((master) => master.id)).toContain('resource-1')
    expect(resources.items.map((master) => master.id)).not.toContain(
      'resource-2',
    )
    await expect(api.get('masters', 'resource-2')).rejects.toMatchObject({
      problem: { status: 404 },
    })
  })
  it('rejects incompatible persisted schemas rather than resetting or opening memory storage', async () => {
    const name = crypto.randomUUID(),
      database = new WorkspaceDatabase(name)
    await database.open()
    await database.metadata.bulkPut([
      { key: 'initialized', value: true },
      { key: 'schemaVersion', value: 99 },
    ])
    database.close()
    await expect(client(name).list('projects')).rejects.toMatchObject({
      problem: { code: 'indexeddb-schema-incompatible' },
    })
  })
  it('cancels delayed requests and exposes explicit failure and expired-session scenarios', async () => {
    const api = client()
    await api.getSession()
    api.setScenario({ delayMs: 100 })
    const controller = new AbortController(),
      request = api.list('projects', {}, controller.signal)
    const timeout = setTimeout(() => controller.abort(), 10)
    await expect(request).rejects.toMatchObject({ name: 'AbortError' })
    clearTimeout(timeout)
    api.setScenario({ failure: 'network' })
    await expect(api.list('projects')).rejects.toMatchObject({
      problem: { status: 503 },
    })
    api.setScenario({ failure: 'validation' })
    await expect(
      api.update('processes', 'process-1-3', { version: 1, name: 'No' }),
    ).rejects.toMatchObject({
      problem: { errors: { name: ['invalid-value'] } },
    })
    api.setScenario({ expired: true })
    expect(await api.getSession()).toEqual({ authenticated: false, user: null })
    await expect(api.signIn()).rejects.toMatchObject({
      problem: { code: 'account-unavailable' },
    })
    api.setScenario({})
    expect((await api.signIn()).authenticated).toBe(true)
  })
  it('rejects cross-project links, invalid hierarchies and protected deletion without partial writes', async () => {
    const api = client(),
      process = await api.get('processes', 'process-1-3')
    await expect(
      api.update('processes', process.id, {
        version: process.version,
        parentId: 'process-2-1',
      }),
    ).rejects.toMatchObject({ problem: { code: 'cross-project-reference' } })
    await expect(
      api.update('processes', process.id, {
        version: process.version,
        parentId: process.id,
      }),
    ).rejects.toMatchObject({ problem: { code: 'invalid-hierarchy' } })
    await expect(
      api.update('processes', process.id, {
        version: process.version,
        wbsId: 'wbs-2-3',
      }),
    ).rejects.toMatchObject({ problem: { code: 'cross-project-reference' } })
    await expect(
      api.update('processes', process.id, {
        version: process.version,
        resourceIds: ['resource-2'],
      }),
    ).rejects.toMatchObject({ problem: { code: 'cross-project-reference' } })
    await expect(
      api.delete('processes', 'process-1-1', 1),
    ).rejects.toMatchObject({ problem: { code: 'protected-process' } })
    await expect(api.delete('wbs', 'wbs-1-3', 1)).rejects.toMatchObject({
      problem: { code: 'in-use' },
    })
    await expect(
      api.delete('resources', 'resource-1', 1),
    ).rejects.toMatchObject({ problem: { code: 'in-use' } })
    expect((await api.get('processes', process.id)).version).toBe(
      process.version,
    )
  })
  it('compares immutable versions and persists allowed baseline metadata without rewriting snapshots', async () => {
    const api = client(),
      before = await api.get('versions', 'version-1-1'),
      row = await api.get('processes', 'process-1-3')
    await api.update('processes', row.id, {
      version: row.version,
      name: 'Revised',
    })
    const versions = await api.list('versions', {
      projectId: row.projectId,
      sort: 'number',
      direction: 'desc',
    })
    const diffs = await api.compareVersions(
      row.projectId,
      before.id,
      versions.items[0].id,
    )
    expect(diffs.find((diff) => diff.entityId === row.id)).toMatchObject({
      before: { name: row.name },
      after: { name: 'Revised' },
    })
    const changed = await api.update('versions', before.id, {
      version: before.version,
      baseline: true,
      tags: ['baseline'],
      name: 'Named baseline',
    })
    expect(changed.snapshot).toEqual(before.snapshot)
    await expect(
      api.update('versions', before.id, {
        version: changed.version,
        snapshot: before.snapshot,
      }),
    ).rejects.toMatchObject({ problem: { code: 'immutable-version' } })
    await expect(
      api.delete('versions', before.id, changed.version),
    ).rejects.toMatchObject({ problem: { code: 'immutable-history' } })
  })
  it('exposes the realistic seed through the stub read APIs', async () => {
    const api = client()
    const meta = await api.getProcessMetadata('project-4')
    const assignees = meta.assignees ?? []
    const ids = assignees.map((a) => a.id)
    for (let i = 1; i <= 10; i++) expect(ids).toContain(`resource-person-${i}`)
    expect(assignees.find((a) => a.id === 'resource-person-1')).toMatchObject({
      names: { ja: '佐藤 一郎' },
    })
    const rows = (
      await api.list('processes', { projectId: 'project-4', limit: 500 })
    ).items
    expect(
      rows.every((row) => row.assigneeIds.every((id) => ids.includes(id))),
    ).toBe(true)
    const overdue = rows.filter(
      (row) =>
        row.effort !== null &&
        row.endDate! < '2026-11-26' &&
        row.progress < 100,
    )
    expect(overdue.length).toBeGreaterThan(0)
    const warned = (
      await api.list('processes', {
        projectId: 'project-4',
        limit: 500,
        conditions: [{ field: 'hasWarning', operator: 'eq', value: true }],
      })
    ).items
    expect(new Set(warned.map((row) => row.id))).toEqual(
      new Set(overdue.map((row) => row.id)),
    )
    // The saved history above describes the seed date. The summary uses today's
    // schedule, including visible parent processes with incomplete children.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T06:00:00Z'))
    try {
      const summary = await api.getProjectSummary('project-4')
      expect(summary.metrics.find((m) => m.id === 'delayed')?.value).toBe(
        rows.filter(
          (row) => row.status !== 'completed' && row.endDate < '2026-12-10',
        ).length,
      )
    } finally {
      vi.useRealTimers()
    }
    const p3 = await api.get('projects', 'project-3')
    const p3rows = (await api.list('processes', { projectId: 'project-3' }))
      .items
    expect(p3rows.length).toBeGreaterThan(0)
    for (const row of p3rows) {
      expect(row.startDate! >= p3.startDate!).toBe(true)
      expect(row.endDate! <= p3.endDate!).toBe(true)
    }
    const p3wbs = (await api.list('wbs', { projectId: 'project-3' })).items
    expect(p3wbs.every((row) => row.startDate! >= p3.startDate!)).toBe(true)
  })
  it('applies typed AND/OR search, date windows, warning existence and stable multi-sort before pagination', async () => {
    const api = client()
    const filtered = await api.list('processes', {
      projectIds: ['project-1', 'project-2'],
      parentId: null,
      status: 'not-started',
      assigneeId: 'user-local',
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      sorts: [
        { field: 'progress', direction: 'desc' },
        { field: 'id', direction: 'asc' },
      ],
    })
    expect(filtered.items.map((row) => row.id)).toEqual([
      'process-1-1',
      'process-2-1',
    ])
    expect(
      (await api.list('processes', { assigneeId: 'unassigned-user' })).items,
    ).toHaveLength(0)
    expect(
      (
        await api.list('processes', {
          projectId: 'project-1',
          status: 'completed',
        })
      ).items,
    ).toHaveLength(0)
    expect(
      (
        await api.list('processes', {
          projectId: 'project-1',
          startDate: '2026-12-01',
        })
      ).items,
    ).toHaveLength(0)
    expect(
      (
        await api.list('processes', {
          projectId: 'project-1',
          endDate: '2026-10-01',
        })
      ).items,
    ).toHaveLength(0)
    expect(
      (
        await api.list('processes', {
          projectId: 'project-1',
          conditions: [{ field: 'hasWarning', operator: 'eq', value: true }],
        })
      ).items.map((row) => row.id),
    ).toEqual(['process-1-3'])
    expect(
      (
        await api.list('processes', {
          projectId: 'project-1',
          conditions: [
            { field: 'name', operator: 'contains', value: '組' },
            { field: 'code', operator: 'startsWith', value: 'PJ-2026' },
            { field: 'effort', operator: 'notEmpty', value: null },
            { field: 'effort', operator: 'gte', value: 10 },
            { field: 'effort', operator: 'lte', value: 20 },
            { field: 'endDate', operator: 'gte', value: '2026-11-01' },
          ],
        })
      ).items.map((row) => row.id),
    ).toEqual(['process-1-3'])
    expect(
      (
        await api.list('processes', {
          projectId: 'project-1',
          conjunction: 'or',
          conditions: [
            { field: 'name', operator: 'eq', value: 'Missing' },
            { field: 'fixed', operator: 'eq', value: true },
          ],
        })
      ).items.map((row) => row.id),
    ).toEqual(['process-1-2'])
    expect(
      (
        await api.list('processes', {
          projectId: 'project-1',
          conditions: [{ field: 'effort', operator: 'lte', value: null }],
        })
      ).items,
    ).toHaveLength(0)
    await expect(api.list('processes', { limit: 0 })).rejects.toMatchObject({
      problem: { code: 'invalid-limit' },
    })
    await expect(
      api.list('processes', { startDate: 'invalid' }),
    ).rejects.toMatchObject({ problem: { code: 'invalid-query-date' } })
    await expect(
      api.list('processes', { endDate: 'invalid' }),
    ).rejects.toMatchObject({ problem: { code: 'invalid-query-date' } })
    await expect(
      api.list('processes', { cursor: 'not-a-cursor' }),
    ).rejects.toMatchObject({ problem: { code: 'invalid-cursor' } })
  })
  it('searches changes against an authorized baseline without relying on UI computations', async () => {
    const api = client(),
      project = await api.get('projects', 'project-1')
    const preview = await api.previewChange({
      projectId: project.id,
      baseVersion: project.version,
      reason: 'Shift',
      edits: [
        {
          processId: 'process-1-3',
          startDate: '2026-12-01',
          endDate: '2026-12-03',
        },
      ],
    })
    const pending = await api.submitChange({
      previewId: preview.id,
      reason: 'Shift',
      idempotencyKey: 'baseline-shift',
    })
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'OK',
    })
    const result = await api.list('processes', {
      projectId: project.id,
      baselineId: 'version-1-1',
      conditions: [
        { field: 'baselineStartDelta', operator: 'gte', value: 1 },
        { field: 'baselineEndDelta', operator: 'gte', value: 1 },
      ],
    })
    expect(result.items.map((row) => row.id)).toEqual(['process-1-3'])
    await expect(
      api.list('processes', {
        projectId: project.id,
        baselineId: 'version-2-1',
      }),
    ).rejects.toMatchObject({ problem: { status: 404 } })
  })
  it('rejects malformed dates and non-admin mutations while keeping protected canonical state', async () => {
    const api = client(),
      project = await api.get('projects', 'project-1')
    await expect(
      api.previewChange({
        projectId: project.id,
        baseVersion: project.version,
        reason: 'Bad',
        edits: [
          {
            processId: 'process-1-3',
            startDate: '2026-12-03',
            endDate: '2026-12-01',
          },
        ],
      }),
    ).rejects.toMatchObject({
      problem: { errors: { endDate: ['reversed-period'] } },
    })
    await expect(
      api.previewChange({
        projectId: project.id,
        baseVersion: project.version,
        reason: 'Bad',
        edits: [
          {
            processId: 'process-1-3',
            startDate: '2026-12-01',
            endDate: 'not-date',
          },
        ],
      }),
    ).rejects.toMatchObject({
      problem: { errors: { endDate: ['invalid-date'] } },
    })
    await expect(
      api.update('processes', 'process-1-3', {
        version: undefined as unknown as number,
        name: 'No',
      }),
    ).rejects.toMatchObject({ problem: { status: 428 } })
    api.setScenario({ roles: ['employee'] })
    expect(
      (await api.getMasterDefinitions()).every(
        (definition) => definition.capabilities?.canEdit === false,
      ),
    ).toBe(true)
    api.setScenario({ roles: ['guest'], projectIds: [project.id] })
    expect((await api.getProcessMetadata(project.id)).editableFields).toEqual(
      [],
    )
    expect(
      (await api.get('processes', 'process-1-3')).permissions?.canEdit,
    ).toBe(false)
    await expect(
      api.decideChange({
        changeId: 'unknown',
        version: 1,
        decision: 'approve',
        reason: 'No',
      }),
    ).rejects.toMatchObject({ problem: { code: 'approver-required' } })
  })
  it('validates required, precision, option and date rules from published attribute definitions', async () => {
    const api = client(),
      master = await api.get('masters', 'master-attribute')
    const definitions = [
      {
        id: 'quantity',
        names: { ja: '数量', en: 'Quantity' },
        type: 'number' as const,
        required: true,
        editable: true,
        searchable: true,
        defaultValue: null,
        minimum: 1,
        maximum: 3,
        precision: 0,
      },
      {
        id: 'customCode',
        names: { ja: 'コード', en: 'Code' },
        type: 'select' as const,
        required: false,
        editable: true,
        searchable: true,
        defaultValue: null,
        options: [{ code: 'A', names: { ja: 'A', en: 'A' } }],
      },
      {
        id: 'date',
        names: { ja: '日付', en: 'Date' },
        type: 'date' as const,
        required: false,
        editable: true,
        searchable: true,
        defaultValue: null,
      },
      {
        id: 'note',
        names: { ja: '注記', en: 'Note' },
        type: 'text' as const,
        required: false,
        editable: true,
        searchable: true,
        defaultValue: null,
        maxLength: 2,
      },
      {
        id: 'enabled',
        names: { ja: '有効', en: 'Enabled' },
        type: 'boolean' as const,
        required: false,
        editable: true,
        searchable: true,
        defaultValue: null,
      },
    ]
    const draft = await api.update('masters', master.id, {
      version: master.version,
      definitions,
    })
    const trial = await api.trialMaster(draft.id, draft.version, draft.values)
    const pending = await api.requestMasterPublication({
      masterId: draft.id,
      version: draft.version,
      trialId: trial.id,
      reason: 'Definitions',
      idempotencyKey: 'attribute-definitions',
    })
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'OK',
    })
    const row = await api.get('processes', 'process-1-3')
    for (const attributes of [
      {},
      { quantity: 0 },
      { quantity: 4 },
      { quantity: 1.5 },
      { quantity: 1, customCode: 'B' },
      { quantity: 1, date: 'bad' },
      { quantity: 1, note: 'long' },
      { quantity: 1, enabled: 'yes' },
    ] as Record<string, AttributeValue>[]) {
      await expect(
        api.update('processes', row.id, { version: row.version, attributes }),
      ).rejects.toMatchObject({ problem: { status: 422 } })
    }
    expect(
      (
        await api.update('processes', row.id, {
          version: row.version,
          attributes: {
            quantity: 2,
            customCode: 'A',
            date: '2026-12-01',
            note: 'ok',
            enabled: false,
          },
        })
      ).attributes.enabled,
    ).toBe(false)
  })
  it('refuses export retry when no file content exists rather than completing a phantom artifact', async () => {
    const api = client()
    await expect(
      api.retryJob('job-2', 1, 'missing-export'),
    ).rejects.toMatchObject({ problem: { code: 'content-unavailable' } })
    expect(await api.downloadJob('job-1')).toMatchObject({
      contentEncoding: 'utf8',
    })
  })
})

describe('project custom attributes', () => {
  async function publishAttributes(
    api: ReturnType<typeof client>,
    definitions: FieldDefinition[],
  ) {
    const master = (await api.list('masters', { limit: 1000 })).items.find(
      (item) => item.kind === 'attribute',
    )!
    const draft = await api.update('masters', master.id, {
      version: master.version,
      definitions: [...(master.definitions ?? []), ...definitions],
    })
    const trial = await api.trialMaster(master.id, draft.version, {})
    const change = await api.requestMasterPublication({
      masterId: master.id,
      version: draft.version,
      trialId: trial.id,
      reason: 'Project attributes',
      idempotencyKey: crypto.randomUUID(),
    })
    await api.decideChange({
      changeId: change.id,
      version: change.version,
      decision: 'approve',
      reason: 'Approved configuration',
    })
  }
  const attribute = (
    id: string,
    target: FieldDefinition['target'],
    extra: Partial<FieldDefinition> = {},
  ): FieldDefinition => ({
    id,
    names: { ja: id, en: id },
    type: 'text',
    required: false,
    editable: true,
    searchable: true,
    defaultValue: null,
    target,
    ...extra,
  })
  it('rejects standard IDs in schema-backed attribute masters on creation', async () => {
    const api = client()
    const master = await api.get('masters', 'master-attribute')
    await expect(
      api.create('masters', {
        ...master,
        id: 'legacy-attribute',
        status: 'draft',
        definitions: undefined,
        schema: [attribute('name', 'process')],
      }),
    ).rejects.toMatchObject({
      problem: { status: 422, code: 'attribute-standard-field' },
    })
    await expect(api.get('masters', 'legacy-attribute')).rejects.toMatchObject({
      problem: { status: 404 },
    })
  })
  it.each([
    ['project', 'status'],
    ['process', 'name'],
    [undefined, 'code'],
  ] as const)(
    'rejects %s standard attribute ID %s without saving',
    async (target, id) => {
      const api = client()
      const master = await api.get('masters', 'master-attribute')
      await expect(
        api.update('masters', master.id, {
          version: master.version,
          definitions: [...(master.definitions ?? []), attribute(id, target)],
        }),
      ).rejects.toMatchObject({
        problem: { status: 422, code: 'attribute-standard-field' },
      })
      expect(await api.get('masters', master.id)).toEqual(master)
    },
  )
  it('separates project and process attributes and validates project values', async () => {
    const api = client()
    await publishAttributes(api, [
      attribute('model', 'project', { required: true, defaultValue: 'A1' }),
    ])
    const projectMetadata = await api.getProjectMetadata()
    expect(projectMetadata.attributes?.map((item) => item.id)).toEqual([
      'model',
    ])
    expect(projectMetadata.defaults.attributes).toEqual({ model: 'A1' })
    expect(
      (await api.getProcessMetadata('project-1')).attributes.map(
        (item) => item.id,
      ),
    ).not.toContain('model')
    const project = await api.get('projects', 'project-1')
    await expect(
      api.update('projects', project.id, {
        version: project.version,
        attributes: { ...project.attributes, model: null },
      }),
    ).rejects.toMatchObject({
      problem: { errors: { 'attributes.model': ['required'] } },
    })
    const saved = await api.update('projects', project.id, {
      version: project.version,
      attributes: { ...project.attributes, model: 'B2' },
    })
    expect(saved.attributes.model).toBe('B2')
    expect(
      (await api.list('projects', { search: 'b2' })).items.map(
        (item) => item.id,
      ),
    ).toEqual(['project-1'])
  })
  it('copies project values into new processes only when configured', async () => {
    const api = client()
    await publishAttributes(api, [
      attribute('model', 'project'),
      attribute('model', 'process'),
      attribute('plant', 'project', { copyToProcess: false }),
      attribute('plant', 'process'),
    ])
    const project = await api.get('projects', 'project-1')
    await api.update('projects', project.id, {
      version: project.version,
      attributes: { ...project.attributes, model: 'M-1', plant: 'P-1' },
    })
    const template = (await api.list('processes', { projectId: project.id }))
      .items[0]
    const input = Object.fromEntries(
      Object.entries(template).filter(
        ([key]) => !['id', 'version', 'updatedAt'].includes(key),
      ),
    ) as Omit<typeof template, 'id' | 'version' | 'updatedAt'>
    const created = await api.create('processes', {
      ...input,
      code: 'COPY-1',
      wbsId: null,
      parentId: null,
      dependencies: [],
      generationKey: null,
      attributes: {},
    })
    expect(created.attributes).toMatchObject({ model: 'M-1' })
    expect(created.attributes.plant).toBeUndefined()
    // The process editor sends every editable attribute with its default.
    const edited = await api.create('processes', {
      ...input,
      code: 'COPY-2',
      wbsId: null,
      parentId: null,
      dependencies: [],
      generationKey: null,
      attributes: { model: null, plant: null },
    })
    expect(edited.attributes).toMatchObject({ model: 'M-1', plant: null })
    const current = await api.get('projects', project.id)
    await api.update('projects', project.id, {
      version: current.version,
      attributes: { ...current.attributes, model: 'M-2' },
    })
    expect((await api.get('processes', created.id)).attributes.model).toBe(
      'M-1',
    )
  })
  it('copies valid project values on generation and import and skips invalid ones', async () => {
    const api = client()
    const options = (...codes: string[]) =>
      codes.map((code) => ({ code, names: { ja: code, en: code } }))
    await publishAttributes(api, [
      attribute('model', 'project'),
      attribute('model', 'process'),
      attribute('grade', 'project', {
        type: 'select',
        options: options('A', 'B'),
      }),
      attribute('grade', 'process', { type: 'select', options: options('A') }),
      attribute('size', 'project', { type: 'number' }),
      attribute('size', 'process', { type: 'number', maximum: 10 }),
    ])
    const project = await api.get('projects', 'project-1')
    const updated = await api.update('projects', project.id, {
      version: project.version,
      attributes: { ...project.attributes, model: 'M-1', grade: 'B', size: 20 },
    })
    const preview = await api.trialGeneration({
      projectId: project.id,
      baseVersion: updated.version,
      startDate: '2026-12-01',
      policy: 'preserve-manual',
    })
    const generated = preview.diffs.filter((diff) => !diff.before)
    expect(generated.length).toBeGreaterThan(0)
    for (const diff of generated) {
      const attributes = (diff.after as Process).attributes
      expect(attributes.model).toBe('M-1')
      expect(attributes.grade).toBeUndefined()
      expect(attributes.size).toBeUndefined()
    }
    const job = await api.createImport({
      projectId: project.id,
      name: 'Import',
      format: 'xlsx',
      idempotencyKey: 'project-attribute-import',
      rows: [
        {
          code: 'IMP-1',
          name: 'Imported',
          startDate: '2026-12-01',
          endDate: '2026-12-02',
          effort: 1,
        },
      ],
    })
    const committed = await api.commitImport(job.id, job.version)
    expect(committed.status).toBe('completed')
    const imported = (
      await api.list('processes', { projectId: project.id, limit: 1000 })
    ).items.find((item) => item.code === 'IMP-1')!
    expect(imported.attributes.model).toBe('M-1')
    expect(imported.attributes.grade).toBeUndefined()
    expect(imported.attributes.size).toBeUndefined()
  })
})

it('orders process subtrees before filtering out parents and slicing cursor pages', async () => {
  const api = client()
  const filters = {
    projectId: 'project-4',
    search: '作業',
    limit: 4,
    sorts: [],
  }
  const first = await api.list('processes', filters)
  const next = await api.list('processes', {
    ...filters,
    cursor: first.nextCursor!,
  })
  expect([...first.items, ...next.items].map((row) => row.id)).toEqual(
    ['1-1', '1-2', '1-3', '1-4', '1-5', '2-1', '2-2', '2-3'].map(
      (suffix) => 'process-1x-1-' + suffix,
    ),
  )
})
