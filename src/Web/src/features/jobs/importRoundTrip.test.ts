import 'fake-indexeddb/auto'
import { Blob as NodeBlob } from 'node:buffer'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { importedProcess } from '../../shared/api/processImport'
import { createStubApi } from '../../shared/api/stub'
import { exportProcesses } from '../documents/exports'
import { parseWorkbook } from './workbook'

const projectId = 'project-1'
let api: ReturnType<typeof createStubApi>
beforeEach(() => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await api.dispose()
})
function input() {
  return {
    projectId,
    format: 'xlsx',
    name: 'Round trip',
    idempotencyKey: crypto.randomUUID(),
  }
}
const dates = { startDate: '2026-11-10', endDate: '2026-11-13' }
it('round trips status, progress, actual dates, hierarchy and dependencies through a real workbook and approval', async () => {
  vi.stubGlobal('Blob', NodeBlob)
  const row = await api.get('processes', 'process-1-3')
  const edits = {
    name: 'Assembly II',
    progress: 80,
    status: 'in-progress' as const,
    actualStartDate: '2026-11-10',
    parentId: null,
    dependencies: ['process-1-1'],
    milestone: true,
  }
  const file = await exportProcesses([{ ...row, ...edits }], {
    locale: 'ja',
    format: 'xlsx',
  })
  const parsed = await parseWorkbook(await file.blob.arrayBuffer())
  expect(parsed.errors).toEqual([])
  const job = await api.createImport({
    ...input(),
    rows: parsed.rows.map((row) => ({ ...row.values, _row: row.row })),
  })
  expect(job.rows[0].errors).toEqual({})
  const committed = await api.commitImport(job.id, job.version)
  expect(committed.rows[0].status).toBe('pending')
  expect((await api.get('processes', row.id)).name).toBe(row.name)
  const pending = await api.get('changes', committed.rows[0].approvalId!)
  await api.decideChange({
    changeId: pending.id,
    version: pending.version,
    decision: 'approve',
    reason: 'Reviewed',
  })
  expect(await api.get('processes', row.id)).toMatchObject({
    ...edits,
    names: { ja: edits.name, en: edits.name },
  })
})

it('persists new process fields, including zero and false, and keeps copy names in sync', async () => {
  const values = {
    ...dates,
    name: 'New task',
    code: 'X-1',
    progress: 50,
    status: 'in-progress',
    milestone: true,
    description: 'Example',
    parentId: 'process-1-1',
    dependencies: '["process-1-3"]',
    order: 0,
    fixed: false,
    resourceIds: null,
    attributes: null,
  }
  const job = await api.createImport({ ...input(), rows: [values] })
  const result = await api.commitImport(job.id, job.version)
  expect(result.rows[0].status).toBe('applied')
  const saved = await api.get('processes', result.rows[0].after!.id)
  expect(saved).toMatchObject({
    ...values,
    dependencies: ['process-1-3'],
    resourceIds: [],
    attributes: {},
  })
  const copy = await api.duplicateProcess({
    processId: saved.id,
    version: saved.version,
    includeChildren: false,
    name: 'Second task',
  })
  expect(copy.names).toEqual({ ja: copy.name, en: copy.name })
})
it('flags changed read-only columns, duplicate codes and foreign IDs before committing and allows repair', async () => {
  const row = await api.get('processes', 'process-1-3')
  const update = {
    ...dates,
    id: row.id,
    version: row.version,
    name: 'Changed',
    code: row.code,
  }
  const job = await api.createImport({
    ...input(),
    rows: [
      { ...update, _row: 7, source: 'generated' },
      { ...update, _row: 8, code: 'PJ-2026-001-4' },
      { ...update, _row: 9, id: 'process-2-3' },
    ],
  })
  expect(job.rows.map((r) => [r.row, Object.keys(r.errors)])).toEqual([
    [7, ['source']],
    [8, ['code']],
    [9, ['id', 'code']],
  ])
  const retry = await api.retryJob(job.id, job.version, crypto.randomUUID(), [
    { ...update, _row: 7 },
    { ...dates, name: 'Added', code: 'NEW', _row: 8 },
    { ...dates, name: 'Added 2', code: 'NEW2', _row: 9 },
  ])
  expect((await api.commitImport(job.id, retry.version)).status).toBe(
    'completed',
  )
  expect((await api.get('processes', row.id)).names.ja).toBe('Changed')
})

it('moves detailed allocation periods together with the imported schedule after approval', async () => {
  const target = await api.get('processes', 'process-1-3')
  const row = await api.update('processes', target.id, {
    version: target.version,
    resourceAllocations: [
      {
        id: 'period',
        resourceId: 'resource-person-1',
        role: 'main',
        plannedEffort: 16,
        requiredPersons: null,
        requiredMachines: null,
        allocationRate: null,
        unit: 'h',
        effectiveStartDate: target.startDate,
        effectiveEndDate: target.endDate,
        assigneeIds: [],
        responsibleId: null,
      },
    ],
  })
  const next = { startDate: '2027-01-04', endDate: '2027-01-11' }
  const fixed = importedProcess(row, { ...next, name: row.name }, true)
  expect(fixed).toMatchObject(next)
  expect(fixed.resourceAllocations).toEqual(row.resourceAllocations)
  const job = await api.createImport({
    ...input(),
    rows: [{ id: row.id, name: row.name, version: row.version, ...next }],
  })
  const pending = await api.commitImport(job.id, job.version)
  expect(pending.rows[0].status).toBe('pending')
  expect((await api.get('processes', row.id)).startDate).toBe(row.startDate)
  const change = await api.get('changes', pending.rows[0].approvalId!)
  await api.decideChange({
    changeId: change.id,
    version: change.version,
    decision: 'approve',
    reason: 'Reviewed',
  })
  expect(
    (await api.get('processes', row.id)).resourceAllocations,
  ).toMatchObject([
    { effectiveStartDate: next.startDate, effectiveEndDate: next.endDate },
  ])
})

it('rejects an Excel deletion still referenced by a process outside the workbook before confirmation', async () => {
  const predecessor = await api.get('processes', 'process-1-4')
  const job = await api.createImport({
    ...input(),
    rows: [
      {
        _row: 14,
        action: 'delete',
        id: predecessor.id,
        version: predecessor.version,
        code: predecessor.code,
      },
    ],
  })
  expect(job.rows[0]).toMatchObject({
    row: 14,
    status: 'failed',
    errors: { action: ['process-in-use'] },
  })
  const result = await api.commitImport(job.id, job.version)
  expect(result.rows[0].approvalId).toBeUndefined()
  expect((await api.get('processes', predecessor.id)).deletedAt).toBeFalsy()
})
it('allows related processes to be removed together without leaving a dangling link', async () => {
  const rows = await Promise.all(
    ['process-1-4', 'process-1-5'].map(async (id) => {
      const process = await api.get('processes', id)
      return {
        id,
        version: process.version,
        action: 'delete',
        code: process.code,
      }
    }),
  )
  const job = await api.createImport({ ...input(), rows })
  expect(job.rows.map((row) => row.status)).toEqual(['valid', 'valid'])
  const committed = await api.commitImport(job.id, job.version)
  expect(committed.rows.map((row) => row.status)).toEqual([
    'pending',
    'pending',
  ])
  expect(committed.rows[0].approvalId).toBe(committed.rows[1].approvalId)
})

it('keeps the whole predecessor chain when a dependent outside the workbook survives', async () => {
  const rows = await Promise.all(
    ['process-1-3', 'process-1-4'].map(async (id) => {
      const process = await api.get('processes', id)
      return {
        id,
        version: process.version,
        action: 'delete',
        code: process.code,
      }
    }),
  )
  const job = await api.createImport({ ...input(), rows })
  expect(job.rows.map((row) => row.errors.action)).toEqual([
    ['process-in-use'],
    ['process-in-use'],
  ])
})

it('permits an explicit unlink in the same workbook, but not when that update fails at commit', async () => {
  const predecessor = await api.get('processes', 'process-1-4')
  const successor = await api.get('processes', 'process-1-5')
  const removal = {
    action: 'delete',
    id: predecessor.id,
    code: predecessor.code,
    version: predecessor.version,
  }
  const unlink = {
    action: 'update',
    id: successor.id,
    code: successor.code,
    version: successor.version,
    name: successor.name,
    startDate: successor.startDate,
    endDate: successor.endDate,
    dependencies: '[]',
  }
  const job = await api.createImport({ ...input(), rows: [removal, unlink] })
  expect(job.rows.map((row) => row.status)).toEqual(['valid', 'valid'])
  const approved = await api.commitImport(job.id, job.version)
  expect(approved.rows.map((row) => row.status)).toEqual(['pending', 'pending'])
  const invalid = await api.createImport({
    ...input(),
    rows: [removal, { ...unlink, resourceIds: '["missing"]' }],
  })
  const failed = await api.commitImport(invalid.id, invalid.version)
  expect(failed.rows.map((row) => row.status)).toEqual(['failed', 'failed'])
  expect(failed.rows[0].errors.action).toEqual(['process-in-use'])
  expect(failed.rows[0].approvalId).toBeUndefined()
})
