import { expect, it, vi } from 'vitest'
import ExcelJS from 'exceljs'
import type { ListFilters, Process, WorkspaceApi } from '../../shared/api'
import { i18n } from '../../shared/i18n'
import { exportDisplayTable } from '../documents/exports'
import type { ProcessTableDisplay } from '../processes/tableValues'
import { collectAll } from './collectAll'
import {
  displayRows,
  editableViewFilters,
  orderedViewRows,
  ViewChangedError,
} from './processView'
import { parseWorkbook } from './workbook'

const row = (
  id: string,
  order: number,
  status: Process['status'],
  parentId: string | null = null,
): Process => ({
  names: { ja: '=1+1', en: '=1+1' },
  description: '',
  version: 1,
  updatedAt: '2026-01-01',
  wbsId: null,
  startDate: '2026-01-01',
  endDate: '2026-01-03',
  actualStartDate: null,
  actualEndDate: null,
  fixed: false,
  effort: 0,
  unit: 'h',
  dependencies: [],
  milestone: false,
  calendarId: 'default',
  source: 'manual',
  generationKey: null,
  projectId: 'p',
  id,
  parentId,
  order,
  status,
  code: '001',
  name: '=1+1',
  progress: 0,
  attributes: { flag: false, quantity: 0 },
  resourceIds: ['r'],
  assigneeIds: ['u'],
})
const source = [
  row('x', 4, 'blocked', 'b'),
  row('a', 1, 'blocked'),
  row('b', 2, 'completed'),
  row('c', 3, 'blocked', 'a'),
]
const view = {
  columns: [{ key: 'name', label: 'Process name' }],
  groupBy: 'status',
  expandedIds: [],
}
const options = {
  locale: 'en' as const,
  t: i18n.getFixedT('en', 'processes'),
  display: {
    formatNumber: (value: number, rules?: Intl.NumberFormatOptions) =>
      value.toLocaleString('en', rules),
  } as ProcessTableDisplay['display'],
}

it('preserves sort order within groups and honors collapsed subtrees before grouping', () => {
  expect(orderedViewRows(source, view).map((r) => r.id)).toEqual([
    'x',
    'a',
    'c',
    'b',
  ])
  expect(
    orderedViewRows(source, { ...view, expandedIds: ['a'] }).map((r) => r.id),
  ).toEqual(['a', 'c', 'b'])
  expect(
    orderedViewRows(source, {
      ...view,
      hierarchy: { collapsedIds: ['a'] },
    }).map((r) => r.id),
  ).toEqual(['a', 'b', 'x'])
  expect(
    orderedViewRows(source, {
      ...view,
      hierarchy: { levels: 1, collapsedIds: [] },
    }).map((r) => r.id),
  ).toEqual(['a', 'b'])
  expect(orderedViewRows(source, { ...view, groupBy: '' })).toEqual(source)
})

it('makes a status equality editable without changing compound OR conditions or date criteria', () => {
  const filters: ListFilters = {
    search: 'scope',
    startDate: '2026-11-01',
    sorts: [{ field: 'code', direction: 'desc' }],
    conditions: [
      { field: 'status', operator: 'eq', value: 'completed' },
      { field: 'startDate', operator: 'gte', value: '2026-11-02' },
    ],
  }
  expect(editableViewFilters(filters)).toEqual({
    ...filters,
    status: 'completed',
    conditions: filters.conditions?.slice(1),
  })
  const disjunction = { ...filters, conjunction: 'or' as const }
  expect(editableViewFilters(disjunction)).toBe(disjunction)
})

it('exports ordered values including references and zero, with text-only cells that cannot be imported as updates', async () => {
  const api = {
    getProcessMetadata: async () => ({
      attributes: [
        { id: 'flag', type: 'boolean' },
        { id: 'quantity', type: 'number' },
      ],
      assignees: [{ id: 'u', names: { en: 'Ellie' } }],
    }),
    list: vi.fn(async (resource: string) => ({
      items:
        resource === 'resources' ? [{ id: 'r', names: { en: 'Mill' } }] : [],
      nextCursor: null,
      total: 0,
    })),
  } as unknown as WorkspaceApi
  const columns = [
    'code',
    'name',
    'status',
    'progress',
    'assignees',
    'resource',
    'attributes.quantity',
    'attributes.flag',
  ].map((key) => ({ key, label: key.toUpperCase() }))
  const data = await displayRows(
    api,
    'p',
    [source[0]],
    { ...view, columns },
    options,
  )
  expect(Object.values(data[0])).toEqual([
    '001',
    '=1+1',
    'Blocked',
    '0.0%',
    'Ellie',
    'Mill',
    '0',
    'No',
  ])
  const report = await exportDisplayTable('process-view', columns, data, {
    locale: 'en',
    format: 'xlsx',
  })
  const buffer = Uint8Array.from(atob(report.content), (c) =>
    c.charCodeAt(0),
  ).buffer
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(buffer)
  const sheet = book.getWorksheet('process-view')!
  expect(sheet.getRow(1).hidden).toBe(true)
  expect(sheet.getCell('A3').value).toBe('001')
  expect(sheet.getCell('B3').value).toBe('=1+1')
  expect(sheet.getCell('B3').formula).toBeUndefined()
  expect((await parseWorkbook(buffer)).errors[0]?.code).toBe('template')
  await expect(
    displayRows(
      api,
      'p',
      source,
      { ...view, columns: [{ key: 'attributes.removed', label: 'Old' }] },
      options,
    ),
  ).rejects.toThrow(ViewChangedError)
})

it('stops an invalid cursor chain without producing a partial file', async () => {
  const api = {
    list: vi
      .fn()
      .mockResolvedValue({ items: [], nextCursor: 'same', total: 1 }),
  } as unknown as WorkspaceApi
  await expect(collectAll(api, 'processes')).rejects.toThrow('cursor')
  expect(api.list).toHaveBeenCalledTimes(2)
})
