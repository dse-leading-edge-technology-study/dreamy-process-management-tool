import { Blob as NodeBlob } from 'node:buffer'
import { createElement } from 'react'
import ExcelJS from 'exceljs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { syntheticUser } from '../../shared/api/seed'
import type { Session, User } from '../../shared/api'
import { capacityReport } from '../capacity/capacityReport'
import { capacityStatus } from '../capacity/capacity'
import {
  mayExport,
  prepareReport,
  ReportChanged,
  ReportForbidden,
  tableReport,
} from './viewReport'

afterEach(() => vi.unstubAllGlobals())
const session = (overrides: Partial<User> = {}): Session => ({
  authenticated: true,
  user: { ...syntheticUser, ...overrides },
})
const report = {
  columns: [{ key: 'title', label: '対象' }],
  rows: [{ title: '=1+1' }],
  projectIds: ['project-1', 'project-2'],
}
const load = (
  getSession: () => Promise<Session>,
  signal = new AbortController().signal,
) =>
  prepareReport(
    { getSession },
    syntheticUser.id,
    'my-draft',
    'ja',
    () => report,
    signal,
  )

describe('cross-project reports', () => {
  it('takes only displayed columns in table order and maps non-text badges explicitly', () => {
    const one = {
      id: 'private-1',
      title: 'One',
      projectId: 'project-1',
      draft: { secret: 'private' },
    }
    const two = {
      ...one,
      id: 'private-2',
      title: 'Two',
      projectId: 'project-2',
    }
    const table = {
      columns: [
        { key: 'title', label: 'Title' },
        {
          key: 'status',
          label: 'Status',
          render: () => createElement('span', {}, 'Done'),
        },
        {
          key: 'actions',
          kind: 'actions' as const,
          label: 'Actions',
          render: () => 'Delete',
        },
      ],
      rows: [one],
      order: (rows: readonly (typeof one)[]) => [...rows].reverse(),
    }
    expect(() => tableReport(table, (row) => row.projectId)).toThrow(
      ReportChanged,
    )
    const out = tableReport(
      table,
      (row) => row.projectId,
      { status: () => 'Done' },
      [one, two],
    )
    expect(out.columns).toEqual([
      { key: 'title', label: 'Title' },
      { key: 'status', label: 'Status' },
    ])
    expect(out.rows).toEqual([
      { title: 'Two', status: 'Done' },
      { title: 'One', status: 'Done' },
    ])
    expect(out.projectIds).toEqual(['project-2', 'project-1'])
    expect(JSON.stringify(out)).not.toContain('private')
  })

  it('does not read a download-only workbook back into memory for history storage', async () => {
    vi.stubGlobal('Blob', NodeBlob)
    const read = vi.spyOn(NodeBlob.prototype, 'arrayBuffer')
    try {
      const file = await load(async () => session())
      expect(file.blob.size).toBeGreaterThan(0)
      expect(file).not.toHaveProperty('content')
      expect(read).not.toHaveBeenCalled()
    } finally {
      read.mockRestore()
    }
  })

  it('retains formula-looking text as a string and never stores project IDs as metadata', async () => {
    vi.stubGlobal('Blob', NodeBlob)
    const api = vi.fn(async () => session())
    const file = await load(api)
    expect(api).toHaveBeenCalledTimes(2)
    expect(file.fileName).toBe('my-draft.xlsx')
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(await file.blob.arrayBuffer())
    const sheet = workbook.getWorksheet('my-draft')!
    expect(sheet.getRow(1).hidden).toBe(true)
    expect(sheet.getCell('A2').value).toBe('対象')
    expect(sheet.getCell('A3').value).toBe('=1+1')
    expect(sheet.getCell('A3').type).toBe(ExcelJS.ValueType.String)
    expect(
      JSON.stringify(workbook.getWorksheet('metadata')!.getSheetValues()),
    ).not.toContain('project-')
  })

  it('requires an authenticated, non-guest employee or administrator', () => {
    expect(mayExport(undefined)).toBe(false)
    expect(mayExport({ authenticated: false, user: syntheticUser })).toBe(false)
    expect(mayExport(session({ roles: ['guest', 'admin'] }))).toBe(false)
    expect(mayExport(session({ roles: ['approver'] }))).toBe(false)
    expect(mayExport(session({ roles: ['admin'] }))).toBe(true)
    expect(mayExport(session({ roles: ['employee'] }))).toBe(true)
  })

  it('rejects scope loss even for a single project before starting', async () => {
    const api = vi.fn(async () => session({ projectIds: ['project-1'] }))
    await expect(load(api)).rejects.toThrow(ReportForbidden)
    expect(api).toHaveBeenCalledTimes(1)
  })

  it.each([
    session({ roles: ['guest'] }),
    session({ id: 'someone-else' }),
    session({ projectIds: ['project-1'] }),
    { authenticated: false, user: null },
  ])(
    'discards a prepared file when authorization changes (%#)',
    async (next) => {
      vi.stubGlobal('Blob', NodeBlob)
      const api = vi
        .fn()
        .mockResolvedValueOnce(session())
        .mockResolvedValueOnce(next)
      await expect(load(api)).rejects.toThrow(ReportForbidden)
      expect(api).toHaveBeenCalledTimes(2)
    },
  )

  it('aborts while rechecking the scope, even if the API ignores cancellation', async () => {
    vi.stubGlobal('Blob', NodeBlob)
    const controller = new AbortController()
    const api = vi
      .fn()
      .mockResolvedValueOnce(session())
      .mockImplementationOnce(async () => {
        controller.abort()
        return session()
      })
    await expect(load(api, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
  })

  it('rejects an empty or changed table', async () => {
    await expect(
      prepareReport(
        { getSession: async () => session() },
        syntheticUser.id,
        'alerts',
        'ja',
        () => ({ ...report, rows: [] }),
        new AbortController().signal,
      ),
    ).rejects.toThrow(ReportChanged)
  })

  it('clips weekly buckets at both ends, keeps units distinct and preserves missing values', () => {
    const one = {
      resourceId: 'r',
      date: '2026-10-05',
      capacity: 8,
      demand: 2,
      processIds: ['internal'],
      unit: 'h',
      contributions: [{ incomplete: true, processId: 'internal', demand: 2 }],
    }
    const two = { ...one, date: '2026-10-12', capacity: 0, demand: null }
    const hidden = { ...one, resourceId: 'hidden' }
    const result = capacityReport({
      timelineRows: [{ id: 'r', label: 'Crew' }],
      cellsByResource: new Map([
        [
          'r',
          new Map([
            [two.date, [two]],
            [one.date, [one, { ...one, unit: 'kg' }]],
          ]),
        ],
        ['hidden', new Map([[one.date, [hidden]]])],
      ]),
      period: { startDate: '2026-10-07', endDate: '2026-10-15' },
      scale: 'week',
      projectIds: ['project-1'],
      periodLabel: (p) => p.startDate + ' / ' + p.endDate,
      statusOf: (row) =>
        capacityStatus(row.capacity, row.demand, {
          warningThreshold: 80,
          overloadThreshold: 100,
        }),
      t: (key) => key,
    })
    expect(result.rows).toMatchObject([
      {
        resource: 'Crew',
        period: '2026-10-07 / 2026-10-11',
        unit: 'h',
        demand: 2,
        ratio: 25,
        status: 'normal',
        incompleteCount: 1,
      },
      { unit: 'kg', ratio: 25 },
      {
        period: '2026-10-12 / 2026-10-15',
        capacity: 0,
        demand: null,
        ratio: null,
        status: 'unknown',
      },
    ])
    expect(JSON.stringify(result)).not.toMatch(/hidden|internal/)
  })
})
