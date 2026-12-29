import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { seedData } from './seed'
import { WorkspaceDatabase } from './database'
import { createStubApi } from './stub'
import type { Master, Process } from './types'
import {
  inspectPlan,
  inspectionRules,
  inspectionErrors,
  scopedInspection,
} from './planInspection'

const seed = seedData()
const calendar = seed.masters.find((row) => row.kind === 'calendar')!
const policy = seed.masters.find((row) => row.kind === 'version-policy')!
const process = (id: string, patch: Partial<Process> = {}): Process => ({
  ...seed.processes[2],
  id,
  code: 'P-' + id,
  parentId: null,
  startDate: '2026-11-02',
  endDate: '2026-11-04',
  dependencies: [],
  ...patch,
})

it('reports all eight checks and all offending fields on active processes only', () => {
  const rows = [
    process('parent'),
    process('early', {
      parentId: 'parent',
      startDate: '2026-11-01',
      dependencies: ['parent'],
    }),
    process('isolated', {
      effort: null,
      assigneeIds: [],
      resourceIds: [],
      status: 'completed',
    }),
    process('holiday', {
      startDate: '2026-11-21',
      endDate: '2026-11-23',
      effort: 0,
    }),
    process('reversed', {
      startDate: '2026-11-05',
      actualStartDate: '2026-11-04',
      actualEndDate: '2026-11-03',
    }),
    process('A', { dependencies: ['B'] }),
    process('B', { dependencies: ['C'] }),
    process('C', { dependencies: ['A'] }),
    process('after', { dependencies: ['C'] }),
    process('deleted', {
      deletedAt: '2026-11-09T00:00:00.000Z',
      dependencies: ['isolated'],
    }),
  ]
  const report = inspectPlan(rows, [calendar])
  expect(report.total).toBe(9)
  expect(new Set(report.findings.map((row) => row.rule))).toEqual(
    new Set(inspectionRules.map(([key]) => key)),
  )
  const forRule = (rule: string) =>
    report.findings.filter((row) => row.rule === rule)
  expect(forRule('checkCycle').map((row) => row.processId)).toEqual([
    'A',
    'B',
    'C',
  ])
  expect(forRule('checkParent')).toMatchObject([
    { processId: 'early', relatedCodes: ['P-parent'] },
  ])
  expect(forRule('checkPredecessor')).toContainEqual(
    expect.objectContaining({ processId: 'early', relatedCodes: ['P-parent'] }),
  )
  expect(forRule('checkPlanning')).toMatchObject([
    { processId: 'isolated', details: ['assignees', 'resources', 'effort'] },
  ])
  expect(forRule('checkIsolated')).toContainEqual(
    expect.objectContaining({ processId: 'isolated', severity: 'warning' }),
  )
  expect(
    forRule('checkIsolated').some((row) =>
      ['parent', 'early', 'after'].includes(row.processId),
    ),
  ).toBe(false)
  expect(forRule('checkActual')).toMatchObject([
    { processId: 'isolated', details: ['actualStart', 'actualEnd'] },
  ])
  expect(forRule('checkHolidays')).toMatchObject([{ processId: 'holiday' }])
  expect(forRule('checkDateOrder')).toMatchObject([
    {
      processId: 'reversed',
      severity: 'error',
      details: ['planned', 'actual'],
    },
  ])
  expect(report.findings.some((row) => row.processId === 'deleted')).toBe(false)
})

it('does not warn about a weekend-only plan that includes an explicit workday', () => {
  const rows = [
    process('weekend', { startDate: '2026-11-21', endDate: '2026-11-22' }),
    process('sunday', { startDate: '2026-11-22', endDate: '2026-11-22' }),
  ]
  const report = inspectPlan(rows, [
    {
      ...calendar,
      calendarDetails: {
        workingDates: ['2026-11-21'],
        importHolidays: true,
        holidayNames: {},
        overtime: {},
        leave: [],
      },
    },
  ])
  expect(
    report.findings.filter((row) => row.rule === 'checkHolidays'),
  ).toMatchObject([{ processId: 'sunday' }])
})

it('respects FS, SS, FF and SF links, lag, calendar overrides and a known zero effort', () => {
  const prior = process('prior')
  const successor = (
    type: 'FS' | 'SS' | 'FF' | 'SF',
    lag: number,
    date: string,
  ) =>
    process(type, {
      startDate: date,
      endDate: date,
      effort: 0,
      dependencyLinks: [{ processId: 'prior', type, lag }],
    })
  for (const row of [
    successor('FS', 0, '2026-11-05'),
    successor('SS', 1, '2026-11-03'),
    successor('FF', 0, '2026-11-04'),
    successor('SF', -1, '2026-11-01'),
  ]) {
    const weekdayOverride = {
      ...calendar,
      workingWeekdays: [0, 1, 2, 3, 4, 5, 6],
    }
    expect(inspectPlan([prior, row], [weekdayOverride]).findings).toEqual([])
    const links = row.dependencyLinks!.map((link) => ({
      ...link,
      lag: link.lag + 1,
    }))
    expect(
      inspectPlan(
        [prior, { ...row, dependencyLinks: links }],
        [weekdayOverride],
      ).findings,
    ).toMatchObject([{ processId: row.id, rule: 'checkPredecessor' }])
  }
})

it('reports exactly the strongly connected members even for self-loops, link-only edges and long chains', () => {
  const rows = Array.from({ length: 12000 }, (_, index) =>
    process(String(index), { dependencies: index ? [String(index - 1)] : [] }),
  )
  rows[0].dependencyLinks = [{ type: 'SS', lag: 0, processId: '2' }]
  rows.push(process('self', { dependencies: ['self'] }))
  const findings = inspectPlan(rows, []).findings
  expect(
    findings
      .filter((row) => row.rule === 'checkCycle')
      .map((row) => row.processId),
  ).toEqual(['0', '1', '2', 'self'])
})

it('uses only published settings and scopes findings after checking cross-scope relationships', () => {
  const rows = [process('a'), process('b', { dependencies: ['a'] })]
  const configured: Master = {
    ...policy,
    values: {
      ...policy.values,
      checkPredecessor: 'warning',
      allowFinalizeWithErrors: false,
    },
  }
  const report = inspectPlan(rows, [configured])
  expect(report.allowFinalizeWithErrors).toBe(false)
  expect(scopedInspection(report, ['b']).findings).toMatchObject([
    { processId: 'b', severity: 'warning' },
  ])
  expect(scopedInspection(report, ['a']).findings).toEqual([])
  expect(
    inspectPlan(rows, [{ ...configured, status: 'draft' }]).findings[0]
      .severity,
  ).toBe('error')
  expect(
    inspectPlan(rows, [{ ...policy, values: { checkPredecessor: 'off' } }])
      .findings,
  ).toEqual([])
})

it('enforces confirmation and a changed policy on the specific source, without modifying the current plan', async () => {
  const databaseName = crypto.randomUUID()
  const db = new WorkspaceDatabase(databaseName)
  const api = createStubApi({ databaseName })
  try {
    await db.initialize()
    const project = await api.get('projects', 'project-1')
    const source = (await db.read('versions', 'version-1-1'))!
    source.snapshot.processes[2].actualStartDate = '2026-11-14'
    source.snapshot.processes[2].actualEndDate = '2026-11-13'
    await db.put('versions', source)
    const current = await api.inspectPlan(project.id)
    expect(inspectionErrors(current)).toHaveLength(0)
    const reviewed = await api.inspectPlan(project.id, source.id)
    expect(inspectionErrors(reviewed)).toEqual(['process-1-3:checkDateOrder'])
    const input = {
      projectId: project.id,
      baseVersion: project.version,
      version: source.version,
      sourceVersionId: source.id,
      name: 'Reviewed plan',
      description: '',
      baseline: false,
      tags: [],
      idempotencyKey: crypto.randomUUID(),
    }
    await expect(api.finalizeVersion(input)).rejects.toMatchObject({
      problem: { code: 'plan-confirmation-required' },
    })
    const confirmed = {
      ...input,
      confirmedPlanErrors: inspectionErrors(reviewed),
    }
    await db.put('masters', {
      ...policy,
      values: { ...policy.values, allowFinalizeWithErrors: false },
    })
    await expect(api.finalizeVersion(confirmed)).rejects.toMatchObject({
      problem: { code: 'plan-finalization-blocked' },
    })
    expect((await api.list('versions', { projectId: project.id })).total).toBe(
      1,
    )
    await db.put('masters', {
      ...policy,
      values: { ...policy.values, checkPlanning: 'error' },
    })
    await expect(api.finalizeVersion(confirmed)).rejects.toMatchObject({
      problem: { code: 'plan-confirmation-required' },
    })
    await db.put('masters', policy)
    const written = await api.finalizeVersion(confirmed)
    expect(written.snapshot).toEqual(source.snapshot)
    expect((await api.finalizeVersion(confirmed)).id).toBe(written.id)
    expect(await api.inspectPlan(project.id)).toEqual(current)
    await expect(
      api.inspectPlan(project.id, 'version-2-1'),
    ).rejects.toMatchObject({ problem: { status: 404 } })
    api.setScenario({ projectIds: ['project-2'] })
    await expect(api.inspectPlan(project.id)).rejects.toMatchObject({
      problem: { status: 404 },
    })
  } finally {
    db.close()
    await api.dispose()
  }
})

it('checks beyond the first page and adds configurable options to existing version policies without rewriting stored values', async () => {
  const databaseName = crypto.randomUUID()
  const db = new WorkspaceDatabase(databaseName)
  const api = createStubApi({ databaseName })
  try {
    await db.initialize()
    const report = await api.inspectPlan('project-4')
    expect(report.total).toBeGreaterThan(100)
    const old = {
      ...policy,
      schema: policy.schema?.filter((field) => field.id === 'unit'),
      values: { unit: 'process' },
    }
    await db.put('masters', old)
    const available = await api.get('masters', old.id)
    expect(available.schema?.map((field) => field.id)).toEqual(
      expect.arrayContaining([
        ...inspectionRules.map(([id]) => id),
        'allowFinalizeWithErrors',
      ]),
    )
    expect(await db.read('masters', old.id)).toEqual(old)
  } finally {
    db.close()
    await api.dispose()
  }
})
