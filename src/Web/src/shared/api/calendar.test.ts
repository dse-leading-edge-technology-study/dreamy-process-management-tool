import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { WorkspaceDatabase } from './database'
import { createStubApi, type StubApi } from './stub'
import type { CalendarDetails, Master } from './types'

let api: StubApi
let db: WorkspaceDatabase
const id = 'calendar-standard'
const resourceId = 'resource-person-1'
const period = { startDate: '2027-01-21', endDate: '2027-01-24' }
const leave = { date: '2027-01-22', resourceId, name: 'Paid leave' }
const details: CalendarDetails = {
  importHolidays: false,
  holidayNames: { '2027-01-21': { ja: '休業', en: 'Closure' } },
  workingDates: ['2027-01-22', '2027-01-23'],
  overtime: { '2027-01-22': 1, '2027-01-23': 2.5 },
  leave: [leave],
}

beforeEach(async () => {
  db = new WorkspaceDatabase(crypto.randomUUID())
  await db.initialize()
  api = createStubApi({ databaseName: db.name })
})
afterEach(async () => {
  await api.dispose()
  await db.delete()
})

async function save(calendarDetails: CalendarDetails) {
  const calendar = await api.get('masters', id)
  return api.update('masters', id, {
    version: calendar.version,
    holidays: ['2027-01-21'],
    calendarDetails,
  })
}
async function request(draft: Master) {
  const trial = await api.trialMaster(id, draft.version, {})
  expect(trial.errors).toEqual({})
  return api.requestMasterPublication({
    masterId: id,
    version: draft.version,
    trialId: trial.id,
    reason: 'Calendar',
    idempotencyKey: crypto.randomUUID(),
  })
}

it('publishes the calendar atomically, retaining assigned effort during personal leave', async () => {
  const process = (await db.read('processes', 'process-1-3'))!
  await db.put('processes', {
    ...process,
    ...period,
    resourceIds: [resourceId],
    effort: 16,
  })
  const team = (await db.read('resources', 'resource-1'))!
  await db.put('resources', { ...team, unit: 'd' })
  const draft = await save(details)
  expect(draft.calendarDetails).toBeUndefined()
  expect(draft.draft?.calendarDetails).toEqual(details)
  const change = await request(draft)
  const personal = async () =>
    (await api.getCapacity('project-1', period)).items.filter(
      (row) => row.resourceId === resourceId,
    )
  expect((await personal()).map((row) => row.capacity)).toEqual([8, 8, 0, 0])
  await api.decideChange({
    changeId: change.id,
    version: change.version,
    decision: 'approve',
    reason: 'Approved',
  })
  await api.dispose()
  api = createStubApi({ databaseName: db.name })
  expect((await api.get('masters', id)).calendarDetails).toEqual(details)
  expect(await personal()).toMatchObject([
    { capacity: 0, demand: 0 },
    { capacity: 0, demand: 8, remaining: -8 },
    { capacity: 10.5, demand: 8, remaining: 2.5 },
    { capacity: 0, demand: 0 },
  ])
  const all = await api.getProjectCapacity(['project-1', 'project-3'], period)
  const capacities = (id: string) =>
    all.items.filter((row) => row.resourceId === id).map((row) => row.capacity)
  expect(capacities(resourceId)).toEqual([0, 0, 10.5, 0])
  expect(capacities('resource-person-2')).toEqual([0, 9, 10.5, 0])
  expect(capacities(team.id)).toEqual([0, 8, 8, 0])
  expect(capacities('resource-3')).toEqual([null, null, null, null])
  const history = await api.getSettingsHistory()
  expect(history.map((event) => event.action)).toEqual(['publish', 'draft'])
  for (const event of history) {
    expect(event.fields).toContainEqual(
      expect.objectContaining({
        field: 'calendarDetails.leave.0.resourceId',
        afterName: { ja: '佐藤 一郎', en: 'Ichiro Sato' },
      }),
    )
    expect(event.fields).toContainEqual(
      expect.objectContaining({
        field: 'calendarDetails.leave.0.name',
        after: leave.name,
      }),
    )
  }
})

it('rejects invalid dates, contradictions, duplicates and invalid leave targets on draft save', async () => {
  const person = (await db.read('resources', resourceId))!
  await db.put('resources', { ...person, calendarId: 'other' })
  const invalid: Partial<CalendarDetails>[] = [
    { workingDates: ['2027-02-29'], overtime: {} },
    { workingDates: ['2027-01-21'], overtime: {} },
    { workingDates: ['2027-01-22', '2027-01-22'], overtime: {} },
    { holidayNames: { '2027-01-23': { ja: '休業', en: 'Closed' } } },
    { overtime: { '2027-01-22': 25 } },
    { overtime: { '2027-01-22': 0 } },
    { overtime: { '2027-01-24': 1 } },
    { leave: [{ ...leave, date: '2027-02-29' }] },
    {
      leave: [leave, leave].map((row) => ({
        ...row,
        resourceId: 'resource-person-2',
      })),
    },
  ]
  for (const patch of invalid)
    await expect(
      save({ ...details, leave: [], ...patch }),
    ).rejects.toMatchObject({
      problem: { status: 422, code: 'validation-failed' },
    })
  for (const target of [resourceId, 'resource-1', 'missing'])
    await expect(
      save({ ...details, leave: [{ ...leave, resourceId: target }] }),
    ).rejects.toMatchObject({
      problem: { status: 422, code: 'calendar-resource' },
    })
  expect((await api.get('masters', id)).draft).toBeUndefined()
})

it('preserves private leave during other calendar edits without disclosing it', async () => {
  const person = (await db.read('resources', resourceId))!
  await db.put('resources', { ...person, projectId: 'project-1' })
  const change = await request(await save(details))
  api.setScenario({ projectIds: ['project-2'] })
  expect((await api.get('masters', id)).draft?.calendarDetails?.leave).toEqual(
    [],
  )
  expect(await api.getSettingsHistory()).toEqual([])
  await expect(api.get('changes', change.id)).rejects.toMatchObject({
    problem: { status: 404 },
  })
  await expect(
    save({ ...details, leave: [{ ...leave, name: 'Override' }] }),
  ).rejects.toMatchObject({
    problem: { code: 'calendar-resource' },
  })
  const otherEdit = await save({ ...details, leave: [], importHolidays: true })
  expect(otherEdit.draft?.calendarDetails?.leave).toEqual([])
  await expect(request(otherEdit)).rejects.toMatchObject({
    problem: { status: 403 },
  })
  api.setScenario({})
  expect((await api.get('masters', id)).draft?.calendarDetails).toEqual({
    ...details,
    importHolidays: true,
  })
  await db.put('resources', { ...person, deletedAt: new Date().toISOString() })
  expect((await save(details)).draft?.calendarDetails).toEqual(details)
})

it('allows project members to publish a shared calendar after a project with leave is archived', async () => {
  const person = (await db.read('resources', resourceId))!
  const project = (await db.read('projects', 'project-1'))!
  await db.put('resources', { ...person, projectId: project.id })
  await save(details)
  await db.put('projects', { ...project, deletedAt: new Date().toISOString() })
  api.setScenario({ projectIds: ['project-2'] })
  expect((await api.get('masters', id)).draft?.calendarDetails?.leave).toEqual(
    [],
  )
  api.setScenario({ projectIds: [project.id] })
  await expect(
    save({ ...details, leave: [{ ...leave, date: '2027-01-25' }] }),
  ).rejects.toMatchObject({ problem: { code: 'calendar-resource' } })
  const draft = await save({ ...details, importHolidays: true })
  const change = await request(draft)
  await api.decideChange({
    changeId: change.id,
    version: change.version,
    decision: 'approve',
    reason: 'Reviewed existing leave',
  })
  expect((await api.get('masters', id)).calendarDetails?.leave).toEqual([leave])
})
