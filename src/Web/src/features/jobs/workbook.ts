import type { AttributeValue, JobRow } from '../../shared/api/types'
import { processFields, templateVersion } from '../documents/exports'

export interface WorkbookError {
  row: number
  field: string
  code:
    | 'formula'
    | 'number'
    | 'date'
    | 'duplicate'
    | 'required'
    | 'boolean'
    | 'json'
    | 'template'
    | 'field'
}
export interface ParsedWorkbook {
  rows: { row: number; values: Record<string, AttributeValue> }[]
  errors: WorkbookError[]
}
const numeric = new Set(['version', 'order', 'progress', 'effort'])
const dates = new Set([
  'startDate',
  'endDate',
  'actualStartDate',
  'actualEndDate',
])
const booleans = new Set(['fixed', 'milestone'])
const structured = new Set([
  'resourceIds',
  'assigneeIds',
  'dependencies',
  'attributes',
])

export async function parseWorkbook(
  bytes: ArrayBuffer | Uint8Array,
): Promise<ParsedWorkbook> {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(bytes as ArrayBuffer)
  const metadata = workbook.getWorksheet('metadata')
  const sheet = workbook.getWorksheet('processes')
  if (!sheet || String(metadata?.getCell('B1').value ?? '') !== templateVersion)
    return {
      rows: [],
      errors: [{ row: 0, field: 'templateVersion', code: 'template' }],
    }
  const result: ParsedWorkbook = { rows: [], errors: [] }
  const fields: string[] = []
  const seenFields = new Set<string>()
  sheet.getRow(1).eachCell((cell, column) => {
    const field = String(cell.value ?? '')
    fields[column] = field
    if (
      !processFields.includes(field as (typeof processFields)[number]) ||
      seenFields.has(field)
    )
      result.errors.push({ row: 1, field, code: 'field' })
    seenFields.add(field)
  })
  for (const field of ['id', 'version', 'action', 'name'])
    if (!seenFields.has(field))
      result.errors.push({ row: 1, field, code: 'required' })
  const ids = new Set<string>()
  for (let rowNumber = 3; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber)
    if (!row.hasValues) continue
    const values: Record<string, AttributeValue> = {}
    for (let column = 1; column < fields.length; column++) {
      const field = fields[column]
      if (!field) continue
      const cell = row.getCell(column)
      const raw = cell.value
      const fail = (code: WorkbookError['code']) =>
        result.errors.push({ row: rowNumber, field, code })
      if (cell.type === ExcelJS.ValueType.Formula) {
        values[field] = null
        fail('formula')
        continue
      }
      if (raw === null || raw === undefined || raw === '') {
        values[field] = null
        continue
      }
      if (numeric.has(field)) {
        if (typeof raw !== 'number' || !Number.isFinite(raw)) {
          values[field] = null
          fail('number')
        } else values[field] = raw
      } else if (booleans.has(field)) {
        if (typeof raw !== 'boolean') {
          values[field] = null
          fail('boolean')
        } else values[field] = raw
      } else if (dates.has(field)) {
        const value =
          raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw)
        const parsed = new Date(`${value}T00:00:00Z`)
        const valid =
          /^\d{4}-\d{2}-\d{2}$/.test(value) &&
          Number.isFinite(parsed.getTime()) &&
          parsed.toISOString().slice(0, 10) === value
        values[field] = value
        if (!valid) fail('date')
      } else if (structured.has(field)) {
        values[field] = String(raw)
        try {
          const parsed: unknown = JSON.parse(String(raw))
          if (
            field === 'attributes'
              ? !parsed || Array.isArray(parsed) || typeof parsed !== 'object'
              : !Array.isArray(parsed) ||
                parsed.some((value) => typeof value !== 'string')
          )
            fail('json')
        } catch {
          fail('json')
        }
      } else if (typeof raw === 'object') {
        values[field] = cell.text
      } else values[field] = String(raw)
    }
    if (!values.name && values.action !== 'delete')
      result.errors.push({ row: rowNumber, field: 'name', code: 'required' })
    if (values.id) {
      const id = String(values.id)
      if (ids.has(id))
        result.errors.push({ row: rowNumber, field: 'id', code: 'duplicate' })
      ids.add(id)
    }
    result.rows.push({ row: rowNumber, values })
  }
  return result
}
export function repairFailedRows(
  rows: readonly JobRow[],
  repairs: Record<number, Record<string, AttributeValue>>,
): Record<string, AttributeValue>[] {
  return rows
    .filter((row) => row.status === 'failed')
    .map((row) => ({ ...row.values, ...repairs[row.row], _row: row.row }))
}
