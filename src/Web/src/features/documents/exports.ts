import type {
  Alert,
  AttributeValue,
  ChangeDiff,
  FieldDefinition,
  Locale,
  Process,
  Project,
  Wbs,
} from '../../shared/api/types'
import { projectTerms } from '../../shared/i18n/terminology'

export interface ExportOptions {
  locale: Locale
  format: 'xlsx' | 'pdf'
  fileName?: string
  calculatedAt?: string
  conditions?: string
  baseline?: string
  columns?: readonly (typeof processFields)[number][]
}
export interface SummaryExportData {
  progress: number | null
  processes: readonly Process[]
  wbs?: readonly Wbs[]
  alerts?: readonly Alert[]
  delayed?: number
  plannedEffort?: number | null
  /** Leaf processes excluded from the effort totals because effort is unset. */
  missingEffortCount?: number
  actualEffort?: number | null
  remainingEffort?: number | null
  // Project custom attributes to include after the basic project fields.
  attributes?: readonly FieldDefinition[]
}
export interface ExportFile {
  blob: Blob
  fileName: string
  mediaType: string
  content: string
}
export type FileValue = AttributeValue
export const templateVersion = '1'
export const processFields = [
  'id',
  'version',
  'action',
  'projectId',
  'code',
  'name',
  'description',
  'parentId',
  'wbsId',
  'order',
  'status',
  'startDate',
  'endDate',
  'actualStartDate',
  'actualEndDate',
  'fixed',
  'progress',
  'effort',
  'unit',
  'resourceIds',
  'assigneeIds',
  'dependencies',
  'milestone',
  'calendarId',
  'attributes',
  'source',
  'generationKey',
] as const

const labels: Record<string, [string, string]> = {
  id: ['固定 ID', 'Stable ID'],
  version: ['更新版', 'Revision'],
  action: ['操作', 'Action'],
  code: ['工程番号', 'Process code'],
  name: ['名称', 'Name'],
  description: ['説明', 'Description'],
  parentId: ['親工程 ID', 'Parent ID'],
  wbsId: ['WBS ID', 'WBS ID'],
  order: ['表示順', 'Order'],
  status: ['状態', 'Status'],
  startDate: ['開始日', 'Start date'],
  endDate: ['完了日', 'End date'],
  actualStartDate: ['実績開始日', 'Actual start'],
  actualEndDate: ['実績完了日', 'Actual end'],
  fixed: ['固定', 'Fixed'],
  progress: ['進捗 (%)', 'Progress (%)'],
  effort: ['工数', 'Effort'],
  unit: ['単位', 'Unit'],
  resourceIds: ['資源 ID', 'Resource IDs'],
  assigneeIds: ['担当 ID', 'Assignee IDs'],
  dependencies: ['先行工程 ID', 'Predecessor IDs'],
  milestone: ['マイルストーン', 'Milestone'],
  calendarId: ['カレンダー ID', 'Calendar ID'],
  attributes: ['可変属性', 'Attributes'],
  source: ['作成元', 'Source'],
  generationKey: ['生成キー', 'Generation key'],
  resource: ['対象種別', 'Resource'],
  entityId: ['固定 ID', 'Stable ID'],
  field: ['項目 ID', 'Field ID'],
  kind: ['差分種別', 'Difference'],
  before: ['変更前', 'Before'],
  after: ['変更後', 'After'],
  value: ['値', 'Value'],
  period: ['期間', 'Period'],
  completed: ['完了工程', 'Completed processes'],
  incomplete: ['未完了工程', 'Incomplete processes'],
  delayed: ['遅延工程', 'Delayed processes'],
  plannedEffort: ['計画工数', 'Planned effort'],
  missingEffortCount: [
    '工数未設定で除外した末端工程',
    'Leaf processes excluded for unset effort',
  ],
  actualEffort: ['実績工数', 'Actual effort'],
  remainingEffort: ['残工数', 'Remaining effort'],
  milestones: ['直近マイルストーン', 'Upcoming milestones'],
  risks: ['主な課題・リスク', 'Issues and risks'],
  calculatedAt: ['出力基準時点', 'As of'],
  conditions: ['抽出条件', 'Conditions'],
  baseline: ['基準版', 'Baseline'],
}
function label(field: string, locale: Locale) {
  const terms = projectTerms(locale)
  if (field === 'project') return terms.Project
  if (field === 'projectId') return `${terms.Project} ID`
  return labels[field]?.[locale === 'ja' ? 0 : 1] ?? field
}
function processScalar(
  row: Process,
  field: (typeof processFields)[number],
): FileValue {
  // Progress the policy leaves unset is exported blank, not as a stored 0.
  if (field === 'progress' && row.progressUnset) return null
  return scalar(row[field as keyof Process])
}
function scalar(value: unknown): FileValue {
  if (value === undefined || value === null) return null
  return typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
    ? value
    : JSON.stringify(value)
}
function encode(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  return btoa(binary)
}
export async function fileFromBlob(
  blob: Blob,
  fileName: string,
): Promise<ExportFile> {
  return {
    blob,
    fileName,
    mediaType: blob.type,
    content: encode(new Uint8Array(await blob.arrayBuffer())),
  }
}
export function decodeDownload(file: {
  content: string
  fileName: string
  mediaType: string
  contentEncoding?: 'utf8' | 'base64'
}): ExportFile {
  const bytes =
    file.contentEncoding === 'utf8'
      ? new TextEncoder().encode(file.content)
      : Uint8Array.from(atob(file.content), (character) =>
          character.charCodeAt(0),
        )
  return {
    fileName: file.fileName,
    mediaType: file.mediaType,
    content: encode(bytes),
    blob: new Blob([bytes], { type: file.mediaType }),
  }
}
export function downloadFile(
  file: Pick<ExportFile, 'blob' | 'fileName'>,
): void {
  const url = URL.createObjectURL(file.blob)
  const link = document.createElement('a')
  link.href = url
  link.download = file.fileName
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

async function workbookFile(
  sheetName: string,
  fields: readonly string[],
  rows: readonly Record<string, FileValue>[],
  options: ExportOptions,
  headers?: readonly string[],
): Promise<ExportFile> {
  const { blob, fileName } = await workbookDownload(
    sheetName,
    fields,
    rows,
    options,
    headers,
  )
  return fileFromBlob(blob, fileName)
}

function asDownload(blob: Blob, fileName: string) {
  return { blob, fileName }
}

// Only files saved in a project's download history need a Base64 copy.
export async function workbookDownload(
  ...input: Parameters<typeof workbookFile>
) {
  const [sheetName, fields, rows, options, headers] = input
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Process Management'
  const metadata = workbook.addWorksheet('metadata')
  metadata.addRows([
    ['templateVersion', templateVersion],
    ['locale', options.locale],
    ['calculatedAt', options.calculatedAt ?? new Date().toISOString()],
    ['baseline', options.baseline ?? null],
    ['conditions', options.conditions ?? null],
    ['sheet', sheetName],
  ])
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 2 }],
  })
  sheet.addRow([...fields])
  sheet.addRow(
    headers
      ? [...headers]
      : fields.map((field) => label(field, options.locale)),
  )
  if (headers) {
    // Keep stable field IDs for file consumers without showing machine keys in a display report.
    sheet.getRow(1).hidden = true
    metadata.state = 'hidden'
  }
  rows.forEach((values) => {
    const row = sheet.addRow(fields.map((field) => values[field] ?? null))
    fields.forEach((field, index) => {
      if (typeof values[field] === 'string') row.getCell(index + 1).numFmt = '@'
    })
  })
  sheet.getRow(1).font = { bold: true }
  sheet.getRow(2).font = { bold: true }
  sheet.columns.forEach((column) => {
    column.width = 24
  })
  const data = await workbook.xlsx.writeBuffer()
  return asDownload(
    new Blob([new Uint8Array(data)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    options.fileName ?? `${sheetName}.xlsx`,
  )
}
// A display report contains localized values and is never an update template.
export function exportDisplayTable(
  name: string,
  columns: readonly { key: string; label: string }[],
  rows: readonly Record<string, FileValue>[],
  options: ExportOptions,
) {
  if (options.format === 'pdf')
    return pdfFile(
      name,
      rows.map((row) =>
        columns
          .map(({ key, label }) => `${label}: ${row[key] ?? '—'}`)
          .join(' | '),
      ),
      options,
    )
  return workbookFile(
    name,
    columns.map(({ key }) => key),
    rows,
    options,
    columns.map(({ label }) => label),
  )
}

let fontBytes: Promise<ArrayBuffer> | undefined
async function pdfFile(
  title: string,
  lines: readonly string[],
  options: ExportOptions,
): Promise<ExportFile> {
  const [{ PDFDocument, rgb }, { default: fontkit }] = await Promise.all([
    import('pdf-lib'),
    import('@pdf-lib/fontkit'),
  ])
  const document = await PDFDocument.create()
  document.registerFontkit(fontkit)
  document.setTitle(title)
  document.setLanguage(options.locale)
  // Noto CJK is SIL OFL licensed; load only when a PDF is requested.
  fontBytes ??= fetch(
    `${import.meta.env.BASE_URL}fonts/NotoSansCJKjp-Regular.otf`,
  )
    .then((response) => {
      if (!response.ok) throw new Error(`Font: ${response.status}`)
      return response.arrayBuffer()
    })
    .catch((error) => {
      fontBytes = undefined
      throw error
    })
  const font = await document.embedFont(await fontBytes, { subset: true })
  const widths = new Map<string, number>()
  const width = (value: string) => {
    const cached = widths.get(value)
    if (cached !== undefined) return cached
    const measured = font.widthOfTextAtSize(value, 10)
    if (widths.size >= 2048) widths.clear()
    widths.set(value, measured)
    return measured
  }
  let page = document.addPage([595.28, 841.89])
  let y = 794
  const text = [
    title,
    `${label('calculatedAt', options.locale)}: ${options.calculatedAt ?? new Date().toISOString()}`,
    ...(options.conditions
      ? [`${label('conditions', options.locale)}: ${options.conditions}`]
      : []),
    ...(options.baseline
      ? [`${label('baseline', options.locale)}: ${options.baseline}`]
      : []),
    '',
    ...lines,
  ]
  for (const line of text) {
    const draw = (segment: string) => {
      if (y < 45) {
        page = document.addPage([595.28, 841.89])
        y = 794
      }
      page.drawText(segment, {
        x: 42,
        y,
        size: 10,
        font,
        color: rgb(0.08, 0.12, 0.18),
      })
      y -= 18
    }
    const characters = Array.from(line, (character) =>
      character.charCodeAt(0) < 32 ? ' ' : character,
    )
    if (!characters.length) draw('')
    for (let offset = 0; offset < characters.length;) {
      let low = 1,
        high = characters.length - offset,
        count = 1
      while (low <= high) {
        const middle = Math.floor((low + high) / 2)
        if (width(characters.slice(offset, offset + middle).join('')) <= 510) {
          count = middle
          low = middle + 1
        } else high = middle - 1
      }
      draw(characters.slice(offset, offset + count).join(''))
      offset += count
    }
  }
  const bytes = await document.save()
  return fileFromBlob(
    new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
    options.fileName ?? 'summary.pdf',
  )
}

export async function exportProcesses(
  rows: readonly Process[],
  options: ExportOptions,
): Promise<ExportFile> {
  const fields = options.columns
    ? [
        ...new Set<(typeof processFields)[number]>([
          'id',
          'version',
          'action',
          ...options.columns,
        ]),
      ]
    : processFields
  if (options.format === 'pdf')
    return pdfFile(
      label('name', options.locale),
      rows.map((row) =>
        fields
          .map((field) => {
            const value =
              field === 'action'
                ? 'update'
                : field === 'name'
                  ? row.names[options.locale] || row.name
                  : processScalar(row, field)
            return `${label(field, options.locale)}: ${value ?? '—'}`
          })
          .join(' | '),
      ),
      options,
    )
  return workbookFile(
    'processes',
    fields,
    rows.map((row) =>
      Object.fromEntries(
        fields.map((field) => [
          field,
          field === 'action' ? 'update' : processScalar(row, field),
        ]),
      ),
    ),
    options,
  )
}
export async function exportTemplate(
  options: Omit<ExportOptions, 'format'>,
): Promise<ExportFile> {
  return workbookFile('processes', processFields, [], {
    ...options,
    format: 'xlsx',
    fileName: options.fileName ?? 'process-template-v1.xlsx',
  })
}
export async function exportSummary(
  project: Project,
  summary: SummaryExportData,
  options: ExportOptions,
): Promise<ExportFile> {
  const asOf = (options.calculatedAt ?? new Date().toISOString()).slice(0, 10)
  const milestones = summary.processes
    .filter((row) => row.milestone && row.status !== 'completed')
    .sort((a, b) => a.endDate.localeCompare(b.endDate))
  const risks = [
    ...(summary.alerts ?? [])
      .filter((alert) => alert.status !== 'resolved')
      .map((alert) => alert.names[options.locale] || alert.message),
    ...(summary.wbs ?? [])
      .filter((row) => row.kind === 'issue' && row.status !== 'completed')
      .map((row) => row.names[options.locale] || row.name),
  ]
  const entries: Record<string, FileValue>[] = [
    { field: 'project', value: project.names[options.locale] || project.name },
    { field: 'id', value: project.id },
    { field: 'period', value: `${project.startDate} — ${project.endDate}` },
    {
      field: 'progress',
      value: summary.progress,
      ...(project.progressDisplay?.source === 'manual'
        ? {
            name:
              options.locale === 'ja' ? '進捗（手入力）' : 'Progress (manual)',
          }
        : {}),
    },
    ...(summary.attributes ?? []).map((definition) => {
      const value = project.attributes?.[definition.id] ?? null
      const option =
        definition.type === 'select'
          ? definition.options?.find((option) => option.code === value)
          : undefined
      return {
        field: `attributes.${definition.id}`,
        name: definition.names[options.locale] || definition.names.ja,
        value: option
          ? option.names[options.locale] || option.names.ja
          : scalar(value),
      }
    }),
    {
      field: 'completed',
      value: summary.processes.filter((row) => row.status === 'completed')
        .length,
    },
    {
      field: 'incomplete',
      value: summary.processes.filter((row) => row.status !== 'completed')
        .length,
    },
    {
      field: 'delayed',
      value:
        summary.delayed ??
        summary.processes.filter(
          (row) => row.status !== 'completed' && row.endDate < asOf,
        ).length,
    },
    { field: 'plannedEffort', value: summary.plannedEffort ?? null },
    ...(summary.missingEffortCount
      ? [{ field: 'missingEffortCount', value: summary.missingEffortCount }]
      : []),
    { field: 'actualEffort', value: summary.actualEffort ?? null },
    { field: 'remainingEffort', value: summary.remainingEffort ?? null },
    {
      field: 'milestones',
      value: milestones
        .map((row) => `${row.endDate} ${row.names[options.locale] || row.name}`)
        .join('; '),
    },
    { field: 'risks', value: risks.join('; ') },
  ]
  if (options.format === 'xlsx')
    return workbookFile(
      'summary',
      ['field', 'name', 'value'],
      entries.map((row) => ({
        ...row,
        name: row.name ?? label(String(row.field), options.locale),
      })),
      options,
    )
  return pdfFile(
    project.names[options.locale] || project.name,
    entries.map(
      (row) =>
        `${row.name ?? label(String(row.field), options.locale)}: ${row.value ?? '—'}`,
    ),
    options,
  )
}
export async function exportComparison(
  diffs: readonly ChangeDiff[],
  options: ExportOptions,
): Promise<ExportFile> {
  const rows: Record<string, FileValue>[] = []
  for (const diff of diffs) {
    const before = diff.before as unknown as Record<string, unknown> | null
    const after = diff.after as unknown as Record<string, unknown> | null
    const fields = new Set([
      ...Object.keys(before ?? {}),
      ...Object.keys(after ?? {}),
    ])
    for (const field of fields) {
      if (JSON.stringify(before?.[field]) === JSON.stringify(after?.[field]))
        continue
      rows.push({
        resource: diff.resource,
        entityId: diff.entityId,
        field,
        kind: !before ? 'add' : !after ? 'delete' : 'update',
        before: scalar(before?.[field]),
        after: scalar(after?.[field]),
      })
    }
  }
  if (options.format === 'pdf')
    return pdfFile(
      label('kind', options.locale),
      rows.map(
        (row) =>
          `${row.entityId} ${row.field}: ${row.before ?? '—'} → ${row.after ?? '—'}`,
      ),
      options,
    )
  return workbookFile(
    'comparison',
    ['resource', 'entityId', 'field', 'kind', 'before', 'after'],
    rows,
    options,
  )
}
