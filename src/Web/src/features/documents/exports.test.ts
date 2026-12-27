import { readFile } from 'node:fs/promises'
import { Blob as NodeBlob } from 'node:buffer'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import ExcelJS from 'exceljs'
import {
  decodePDFRawStream,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
} from 'pdf-lib'
import type { Process, Project } from '../../shared/api/types'
import {
  decodeDownload,
  downloadFile,
  exportComparison,
  exportProcesses,
  exportSummary,
  exportTemplate,
} from './exports'
import { parseWorkbook, repairFailedRows } from '../jobs/workbook'

beforeAll(async () => {
  vi.stubGlobal('Blob', NodeBlob)
  const font = await readFile(
    join('public', 'fonts', 'NotoSansCJKjp-Regular.otf'),
  )
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(font)),
  )
})
afterAll(() => vi.unstubAllGlobals())

const process = {
  id: '00001',
  version: 2,
  updatedAt: '2026-11-25T00:00:00Z',
  projectId: '00002',
  code: '00003',
  name: '=日本語',
  names: { ja: '=日本語', en: '=Japanese' },
  description: '+SUM(A1)',
  parentId: null,
  wbsId: null,
  order: 0,
  status: 'not-started',
  startDate: '2026-11-01',
  endDate: '2026-11-30',
  actualStartDate: null,
  actualEndDate: null,
  fixed: false,
  progress: 0,
  effort: null,
  unit: 'h',
  resourceIds: [],
  assigneeIds: [],
  dependencies: [],
  milestone: false,
  calendarId: '01',
  attributes: { note: '@危険', zero: 0, none: null },
  source: 'manual',
  generationKey: null,
} satisfies Process
const project = {
  id: '00002',
  version: 1,
  updatedAt: process.updatedAt,
  code: '00002',
  name: '日本語案件',
  names: { ja: '日本語案件', en: 'Japanese project' },
  description: '説明',
  status: 'active',
  customer: '顧客',
  startDate: process.startDate,
  endDate: process.endDate,
  ownerId: '01',
  memberIds: [],
  progress: 0,
  calendarId: '01',
  tags: [],
  attributes: {},
} satisfies Project

describe('actual document files', () => {
  it.each(['ja', 'en'] as const)(
    'roundtrips Unicode, string IDs, null, zero and formula-like text (%s)',
    async (locale) => {
      const file = await exportProcesses([process], { locale, format: 'xlsx' })
      const workbook = new ExcelJS.Workbook()
      await workbook.xlsx.load(await file.blob.arrayBuffer())
      const sheet = workbook.getWorksheet('processes')!
      expect(sheet.getCell('A3').type).toBe(ExcelJS.ValueType.String)
      const parsed = await parseWorkbook(await file.blob.arrayBuffer())
      expect(parsed.errors).toEqual([])
      expect(parsed.rows[0].values).toMatchObject({
        id: '00001',
        code: '00003',
        name: '=日本語',
        description: '+SUM(A1)',
        progress: 0,
        effort: null,
        actualStartDate: null,
        startDate: '2026-11-01',
      })
      expect(JSON.parse(String(parsed.rows[0].values.attributes))).toEqual(
        process.attributes,
      )
      expect(decodeDownload(file).blob.size).toBe(file.blob.size)
    },
  )
  it('writes real comparison cells preserving null and numeric zero', async () => {
    const updated: Process = { ...process, effort: 0 }
    const file = await exportComparison(
      [
        {
          resource: 'processes',
          entityId: process.id,
          before: process,
          after: updated,
        },
      ],
      { locale: 'ja', format: 'xlsx', baseline: 'v1 → v2' },
    )
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(await file.blob.arrayBuffer())
    const row = workbook.getWorksheet('comparison')!.getRow(3)
    expect(row.getCell(3).value).toBe('effort')
    expect(row.getCell(5).value).toBeNull()
    expect(row.getCell(6).value).toBe(0)
    expect(workbook.getWorksheet('metadata')!.getCell('B4').value).toBe(
      'v1 → v2',
    )
  })
  it('embeds licensed Japanese font and produces loadable PDF pages and text resources', async () => {
    const file = await exportSummary(
      project,
      { processes: [process], progress: null },
      { locale: 'ja', format: 'pdf' },
    )
    const bytes = new Uint8Array(await file.blob.arrayBuffer())
    expect(new TextDecoder().decode(bytes.slice(0, 8))).toContain('%PDF-1.')
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBeGreaterThan(0)
    expect(doc.getTitle()).toBe('日本語案件')
    const fonts = doc
      .getPages()[0]
      .node.Resources()
      ?.lookupMaybe(PDFName.of('Font'), PDFDict)
    expect(fonts?.keys().length).toBeGreaterThan(0)
    const embedded = fonts!.lookup(fonts!.keys()[0], PDFDict)
    const stream = doc.context.lookup(embedded.get(PDFName.of('ToUnicode'))!)
    expect(stream).toBeInstanceOf(PDFRawStream)
    const unicode = new TextDecoder().decode(
      decodePDFRawStream(stream as PDFRawStream).decode(),
    )
    expect(unicode.toLowerCase()).toContain('65e5')
    expect(file.blob.size).toBeGreaterThan(2000)
  }, 30000)
  it('wraps long Japanese PDF text into real additional pages and supports comparison PDFs', async () => {
    const rows = Array.from({ length: 55 }, (_, index) => ({
      ...process,
      id: String(index),
      names: { ja: '非常に長い工程名'.repeat(18), en: 'Long name' },
    }))
    const file = await exportProcesses(rows, {
      locale: 'ja',
      format: 'pdf',
      calculatedAt: '2026-11-26T00:00:00Z',
      conditions: '全工程',
      baseline: '版1',
    })
    expect(
      (
        await PDFDocument.load(new Uint8Array(await file.blob.arrayBuffer()))
      ).getPageCount(),
    ).toBeGreaterThan(1)
    const after: Process = { ...process, effort: 0 }
    const comparison = await exportComparison(
      [{ resource: 'processes', entityId: process.id, before: process, after }],
      { locale: 'ja', format: 'pdf' },
    )
    expect(
      (
        await PDFDocument.load(
          new Uint8Array(await comparison.blob.arrayBuffer()),
        )
      ).getPageCount(),
    ).toBe(1)
  }, 30000)
  it('includes selected PDF fields rather than silently exporting a fixed set', async () => {
    const file = await exportProcesses([{ ...process, description: '鶴' }], {
      locale: 'ja',
      format: 'pdf',
      columns: ['description'],
    })
    const document = await PDFDocument.load(
      new Uint8Array(await file.blob.arrayBuffer()),
    )
    const fonts = document
      .getPage(0)
      .node.Resources()!
      .lookup(PDFName.of('Font'), PDFDict)
    const font = fonts.lookup(fonts.keys()[0], PDFDict)
    const stream = document.context.lookup(
      font.get(PDFName.of('ToUnicode'))!,
    ) as PDFRawStream
    expect(
      new TextDecoder()
        .decode(decodePDFRawStream(stream).decode())
        .toLowerCase(),
    ).toContain('9db4')
  }, 30000)
  it('creates a blank import template and no fabricated rows', async () => {
    const file = await exportTemplate({ locale: 'en' })
    const parsed = await parseWorkbook(await file.blob.arrayBuffer())
    expect(parsed.rows).toEqual([])
    expect(parsed.errors).toEqual([])
  })
  it('decodes explicitly UTF-8 legacy results without guessing from contents', async () => {
    const file = decodeDownload({
      content: 'id,name\n00001,日本語',
      fileName: 'result.csv',
      mediaType: 'text/csv',
      contentEncoding: 'utf8',
    })
    expect(new TextDecoder().decode(await file.blob.arrayBuffer())).toBe(
      'id,name\n00001,日本語',
    )
  })
  it.each(['=1+1', '+SUM(A1)', '-0001', '@日本語'])(
    'exports dangerous-looking text %s as text, never a formula',
    async (name) => {
      const file = await exportProcesses([{ ...process, name }], {
        locale: 'ja',
        format: 'xlsx',
      })
      const parsed = await parseWorkbook(await file.blob.arrayBuffer())
      expect(parsed.rows[0].values.name).toBe(name)
      expect(parsed.errors).toEqual([])
    },
  )
  it('creates comparison add/delete and structured-field differences without confusing null with zero', async () => {
    const file = await exportComparison(
      [
        {
          resource: 'processes',
          entityId: process.id,
          before: null,
          after: process,
        },
        {
          resource: 'processes',
          entityId: process.id,
          before: process,
          after: null,
        },
      ],
      { locale: 'en', format: 'xlsx' },
    )
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(await file.blob.arrayBuffer())
    const kinds: string[] = []
    workbook.getWorksheet('comparison')!.eachRow((row) => {
      if (row.number > 2) kinds.push(String(row.getCell(4).value))
    })
    expect(kinds).toContain('add')
    expect(kinds).toContain('delete')
  })
  it('exports complete summary data independently of chosen screen metrics', async () => {
    const completed = { ...process, id: 'done', status: 'completed' as const }
    const milestone = { ...process, id: 'mile', milestone: true }
    const file = await exportSummary(
      project,
      {
        processes: [completed, milestone],
        progress: 60,
        plannedEffort: 0,
        actualEffort: null,
        remainingEffort: 0,
      },
      { locale: 'en', format: 'xlsx', calculatedAt: '2026-12-01T00:00:00Z' },
    )
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(await file.blob.arrayBuffer())
    const values: Record<string, unknown> = {}
    workbook.getWorksheet('summary')!.eachRow((row) => {
      if (row.number > 2)
        values[String(row.getCell(1).value)] = row.getCell(3).value
    })
    expect(values).toMatchObject({
      progress: 60,
      completed: 1,
      incomplete: 1,
      delayed: 1,
      plannedEffort: 0,
      actualEffort: null,
      remainingEffort: 0,
    })
    expect(values).not.toHaveProperty('missingEffortCount')
    expect(values.milestones).toContain('2026-11-30')
  })
  it('includes project attributes with localized names and option labels', async () => {
    const file = await exportSummary(
      { ...project, attributes: { model: 'mx', units: 3 } },
      {
        processes: [],
        progress: null,
        attributes: [
          {
            id: 'model',
            names: { ja: '機種', en: 'Model' },
            type: 'select',
            required: false,
            editable: true,
            searchable: true,
            defaultValue: null,
            options: [{ code: 'mx', names: { ja: 'MX 型', en: 'MX type' } }],
          },
          {
            id: 'units',
            names: { ja: '台数', en: 'Units' },
            type: 'number',
            required: false,
            editable: true,
            searchable: true,
            defaultValue: null,
          },
        ],
      },
      { locale: 'en', format: 'xlsx' },
    )
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(await file.blob.arrayBuffer())
    const rows: unknown[][] = []
    workbook.getWorksheet('summary')!.eachRow((row) => {
      rows.push([1, 2, 3].map((cell) => row.getCell(cell).value))
    })
    expect(rows).toContainEqual(['attributes.model', 'Model', 'MX type'])
    expect(rows).toContainEqual(['attributes.units', 'Units', 3])
  })
  it('exports progress left unset by the policy as blank', async () => {
    const file = await exportProcesses(
      [
        { ...process, id: 'unset', progress: 0, progressUnset: true },
        { ...process, id: 'known', progress: 0 },
      ],
      { locale: 'en', format: 'xlsx' },
    )
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(await file.blob.arrayBuffer())
    const sheet = workbook.getWorksheet('processes')!
    const fields = sheet.getRow(1).values as string[]
    const progress = (row: number) =>
      sheet.getRow(row).getCell(fields.indexOf('progress')).value
    expect([progress(3), progress(4)]).toEqual([null, 0])
  })
  it('labels manual progress in the summary workbook and preserves a zero value', async () => {
    const file = await exportSummary(
      { ...project, progressDisplay: { value: 0, source: 'manual' } },
      { processes: [process], progress: 0 },
      { locale: 'ja', format: 'xlsx' },
    )
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(await file.blob.arrayBuffer())
    const entry = workbook
      .getWorksheet('summary')!
      .getRows(3, 10)!
      .find((row) => row.getCell(1).value === 'progress')!
    expect(entry.getCell(2).value).toBe('進捗（手入力）')
    expect(entry.getCell(3).value).toBe(0)
  })
  it('notes leaf processes excluded from the effort totals', async () => {
    const options = { locale: 'ja' as const, calculatedAt: '2026-12-01' }
    const data = {
      processes: [process],
      progress: null,
      plannedEffort: 48,
      missingEffortCount: 2,
    }
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(
      await (
        await exportSummary(project, data, { ...options, format: 'xlsx' })
      ).blob.arrayBuffer(),
    )
    const values: Record<string, unknown> = {}
    workbook.getWorksheet('summary')!.eachRow((row) => {
      if (row.number > 2)
        values[String(row.getCell(1).value)] = row.getCell(3).value
    })
    expect(values).toMatchObject({
      progress: null,
      plannedEffort: 48,
      missingEffortCount: 2,
    })
  })
  it('releases actual browser download URLs after the click', () => {
    vi.useFakeTimers()
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:actual'),
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    downloadFile({ blob: new Blob(['bytes']), fileName: 'actual.xlsx' })
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled()
    expect(document.querySelector('a')).toBeNull()
    vi.advanceTimersByTime(1000)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:actual')
    vi.useRealTimers()
  })
})

describe('import validation and failed-unit repair', () => {
  it('rejects formulas without evaluating and reports row and field', async () => {
    const file = await exportProcesses([process], {
      locale: 'ja',
      format: 'xlsx',
    })
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(await file.blob.arrayBuffer())
    const sheet = workbook.getWorksheet('processes')!
    const fields = sheet.getRow(1).values as string[]
    sheet.getRow(3).getCell(fields.indexOf('effort')).value = {
      formula: '1+1',
      result: 2,
    }
    const result = await parseWorkbook(await workbook.xlsx.writeBuffer())
    expect(result.errors).toContainEqual({
      row: 3,
      field: 'effort',
      code: 'formula',
    })
  })
  it('rejects invalid numbers/date-only/duplicate IDs with field-level errors', async () => {
    const file = await exportProcesses([process, process], {
      locale: 'ja',
      format: 'xlsx',
    })
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(await file.blob.arrayBuffer())
    const sheet = workbook.getWorksheet('processes')!
    const fields = sheet.getRow(1).values as string[]
    sheet.getRow(3).getCell(fields.indexOf('progress')).value = 'bad'
    sheet.getRow(3).getCell(fields.indexOf('startDate')).value = '2026-02-30'
    const result = await parseWorkbook(await workbook.xlsx.writeBuffer())
    expect(result.errors).toEqual(
      expect.arrayContaining([
        { row: 3, field: 'progress', code: 'number' },
        { row: 3, field: 'startDate', code: 'date' },
        { row: 4, field: 'id', code: 'duplicate' },
      ]),
    )
  })
  it('repairs only failed rows while preserving stable original row identity', () => {
    const result = repairFailedRows(
      [
        { row: 3, status: 'applied', values: { id: '001' }, errors: {} },
        {
          row: 4,
          status: 'failed',
          values: { id: '002', name: 'bad' },
          errors: { name: ['required'] },
        },
      ],
      { 3: { name: 'must not replay' }, 4: { name: '修正', version: 3 } },
    )
    expect(result).toEqual([{ id: '002', name: '修正', version: 3, _row: 4 }])
  })
})
/// <reference types="node" />
