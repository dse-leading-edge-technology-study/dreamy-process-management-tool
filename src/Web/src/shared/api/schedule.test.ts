import 'fake-indexeddb/auto'
import { afterEach, expect, it } from 'vitest'
import { WorkspaceDatabase } from './database'
import { createStubApi } from './stub'
import { scheduleCalendar, workingDayPredicate } from './schedule'
import type { Process, Change } from './types'

let api: ReturnType<typeof createStubApi>
const projectId = 'project-1'
const period = { startDate: '2027-01-18', endDate: '2027-01-22' }
const processId = 'process-1-3'
async function setup(
  overrides: Record<string, Partial<Process>>,
  choices: Record<string, Record<string, string>> = {},
) {
  const databaseName = crypto.randomUUID()
  const db = new WorkspaceDatabase(databaseName)
  await db.initialize()
  for (const [id, fields] of Object.entries(overrides)) {
    const row = (await db.read('processes', id))!
    await db.put('processes', { ...row, ...fields })
  }
  for (const [id, settings] of Object.entries(choices)) {
    const master = (await db.read('masters', id))!
    await db.put('masters', {
      ...master,
      values: { ...master.values, ...settings },
    })
  }
  db.close()
  api = createStubApi({ databaseName })
  return {
    projectId,
    baseVersion: (await api.get('projects', projectId)).version,
    reason: 'Replan',
    edits: [],
  }
}
afterEach(async () => {
  await api?.dispose()
})

async function approve(preview: Change) {
  const pending = await api.submitChange({
    previewId: preview.id,
    reason: 'Replan',
    idempotencyKey: crypto.randomUUID(),
  })
  await api.decideChange({
    changeId: pending.id,
    version: pending.version,
    reason: 'Reviewed',
    decision: 'approve',
  })
}

it('preserves five working days on relative moves and shifts successors past weekends', async () => {
  const input = await setup({
    [processId]: period,
    'process-1-4': { startDate: '2027-01-25', endDate: '2027-01-29' },
  })
  const preview = await api.previewChange({
    ...input,
    skipHolidays: true,
    cascade: true,
    workingDays: 5,
    edits: [{ processId, startDate: '2027-01-23', endDate: '2027-01-27' }],
  })
  expect(
    preview.diffs.find((d) => d.entityId === processId)?.after,
  ).toMatchObject({ startDate: '2027-01-25', endDate: '2027-01-29' })
  expect(
    preview.diffs.find((d) => d.entityId === 'process-1-4')?.after,
  ).toMatchObject({ startDate: '2027-02-01', endDate: '2027-02-05' })
})

it('counts working days in both directions and respects holidays', () => {
  const calendar = scheduleCalendar({
    workingWeekdays: [1, 2, 3, 4, 5],
    holidays: ['2027-01-25'],
  })
  expect(calendar.move('2027-01-22', 1)).toBe('2027-01-26')
  expect(calendar.move('2027-01-26', -1)).toBe('2027-01-22')
  expect(calendar.relocate(period, '2027-01-22').endDate).toBe('2027-01-29')
  expect(() =>
    scheduleCalendar({ workingWeekdays: [], holidays: [] }),
  ).toThrow()
})

it('counts explicit workdays when moving and preserving duration across a holiday', () => {
  const overrides = {
    workingWeekdays: [1, 2, 3, 4, 5],
    holidays: ['2027-01-25'],
    calendarDetails: {
      workingDates: ['2027-01-23'],
      importHolidays: true,
      holidayNames: {},
      overtime: {},
      leave: [],
    },
  }
  const calendar = scheduleCalendar(overrides)
  expect(calendar.move('2027-01-22', 1)).toBe('2027-01-23')
  expect(calendar.move('2027-01-26', -1)).toBe('2027-01-23')
  expect(calendar.relocate(period, '2027-01-23')).toEqual({
    startDate: '2027-01-23',
    endDate: '2027-01-29',
  })

  const exceptionsOnly = { ...overrides, workingWeekdays: [] }
  const working = workingDayPredicate(exceptionsOnly)
  expect(working('2027-01-22')).toBe(false)
  expect(working('2027-01-23')).toBe(true)
  expect(() => scheduleCalendar(exceptionsOnly)).toThrow()
  expect(workingDayPredicate(undefined)('2027-01-22')).toBe(true)
  expect(workingDayPredicate(undefined)('2027-01-23')).toBe(false)
})

it('recalculates successors of aggregated parents and retains other parent edits', async () => {
  const parent = 'process-1-1'
  const input = await setup({
    [parent]: { actualStartDate: null },
    'process-1-4': { dependencies: [] },
    'process-1-5': {
      parentId: null,
      dependencies: [parent],
      startDate: '2027-02-03',
      endDate: '2027-02-04',
    },
  })
  const preview = await api.previewChange({
    ...input,
    cascade: true,
    patches: [{ processId: parent, changes: { barColor: '#aaaaaa' } }],
    edits: [{ processId, startDate: '2027-02-08', endDate: '2027-02-09' }],
  })
  expect(preview.diffs.find((d) => d.entityId === parent)?.after).toMatchObject(
    { endDate: '2027-02-09', barColor: '#aaaaaa' },
  )
  expect(
    preview.diffs.find((d) => d.entityId === 'process-1-5')?.after,
  ).toMatchObject({ startDate: '2027-02-10' })
})

it('keeps all added predecessors through approval and replaces only repeated links', async () => {
  const input = await setup({ 'process-1-5': { dependencies: [] } })
  const target = 'process-1-5'
  const preview = await api.previewChange({
    ...input,
    dependencies: [processId, 'process-1-4', processId].map(
      (predecessorId, lag) => ({
        processId: target,
        predecessorId,
        type: 'FS',
        lag,
      }),
    ),
  })
  const expected = {
    dependencies: [processId, 'process-1-4'],
    dependencyLinks: [
      { processId: 'process-1-4', lag: 1 },
      { processId, lag: 2 },
    ],
  }
  expect(preview.diffs[0].after).toMatchObject(expected)
  await approve(preview)
  expect(await api.get('processes', target)).toMatchObject(expected)
})

it('moves allocation periods once, retains demand and clears excluded allocations on copy', async () => {
  const resourceId = 'resource-person-1'
  const input = await setup({
    [processId]: {
      ...period,
      dueDate: '2027-01-23',
      resourceIds: [resourceId],
      resourceAllocations: [
        {
          id: 'a',
          resourceId,
          role: 'main',
          plannedEffort: 40,
          requiredPersons: null,
          requiredMachines: null,
          allocationRate: null,
          unit: 'h',
          effectiveStartDate: period.startDate,
          effectiveEndDate: period.endDate,
          assigneeIds: [],
          responsibleId: null,
        },
      ],
    },
  })
  const dates = { startDate: '2027-01-25', endDate: '2027-01-29' }
  const preview = await api.previewChange({
    ...input,
    edits: [{ processId, ...dates }],
  })
  expect(preview.diffs[0].after).toMatchObject({
    resourceAllocations: [
      { effectiveStartDate: dates.startDate, effectiveEndDate: dates.endDate },
    ],
  })
  await approve(preview)
  const { items } = await api.getCapacity(projectId, dates)
  expect(
    items
      .filter((row) => row.resourceId === resourceId)
      .map((row) => row.demand),
  ).toEqual([8, 8, 8, 8, 8])
  const version = (await api.get('processes', processId)).version
  const args = {
    processId,
    version,
    baseDate: '2027-02-01',
    name: 'Copy',
    includeChildren: false,
  }
  const copy = await api.duplicateProcess(args)
  expect(copy).toMatchObject({
    dueDate: '2027-01-30',
    resourceAllocations: [
      { effectiveStartDate: '2027-02-01', effectiveEndDate: '2027-02-05' },
    ],
  })
  expect(
    await api.duplicateProcess({ ...args, copyResources: false }),
  ).toMatchObject({ resourceIds: [], resourceAllocations: [] })
})

it.each([
  ['working', 'preserve-duration', '2027-01-26', '2027-02-01'],
  ['calendar', 'preserve-duration', '2027-01-25', '2027-01-29'],
  ['calendar', 'adjust', '2027-01-25', '2027-01-28'],
])(
  'applies calendar policy %s / %s to relative moves',
  async (shiftUnit, shiftDuration, startDate, endDate) => {
    const input = await setup(
      { [processId]: period },
      { 'calendar-standard': { shiftUnit, shiftDuration } },
    )
    const preview = await api.previewChange({
      ...input,
      workingDays: 6,
      skipHolidays: true,
      edits: [{ processId, startDate: '2027-01-24', endDate: '2027-01-28' }],
    })
    expect(preview.diffs[0].after).toMatchObject({ startDate, endDate })
  },
)

it('keeps dated allocations on explicit request and exposes the warning policy to the duplicate dialog', async () => {
  const resourceId = 'resource-person-1'
  const allocation = {
    id: 'fixed-period',
    resourceId,
    role: 'main' as const,
    plannedEffort: 40,
    requiredPersons: null,
    requiredMachines: null,
    allocationRate: null,
    unit: 'h',
    effectiveStartDate: period.startDate,
    effectiveEndDate: period.endDate,
    assigneeIds: [],
    responsibleId: null,
  }
  const input = await setup(
    {
      [processId]: {
        ...period,
        resourceIds: [resourceId],
        resourceAllocations: [allocation],
      },
    },
    { 'master-capacity-policy': { allocationMove: 'keep' } },
  )
  const preview = await api.previewChange({
    ...input,
    edits: [{ processId, startDate: '2027-02-01', endDate: '2027-02-05' }],
  })
  expect(preview.diffs[0].after).toMatchObject({
    resourceAllocations: [allocation],
  })
  expect((await api.getProcessMetadata(projectId)).allocations?.keepDates).toBe(
    true,
  )
  const version = (await api.get('processes', processId)).version
  const copy = await api.duplicateProcess({
    processId,
    version,
    name: 'Keep dates',
    includeChildren: false,
    copyResources: true,
    baseDate: '2027-02-01',
  })
  expect(copy.resourceAllocations?.[0]).toMatchObject({
    effectiveStartDate: period.startDate,
    effectiveEndDate: period.endDate,
  })
})
