import type { Locale, Session, WorkspaceApi } from '../../shared/api'
import type { TableView } from '../../shared/ui'
import type { FileValue, ExportFile } from './exports'
import { writeReport, type ReportFile } from './writeReport'

export interface ViewReport {
  columns: { key: string; label: string }[]
  rows: Record<string, FileValue>[]
  projectIds: readonly string[]
  calculatedAt?: string
}

export class ReportChanged extends Error {}
export class ReportForbidden extends Error {}

export function mayExport(session: Session | undefined) {
  const roles = session?.user?.roles
  return Boolean(
    session?.authenticated &&
    roles &&
    !roles.includes('guest') &&
    (roles.includes('employee') || roles.includes('admin')),
  )
}

// Read only display values. Never serialize row objects (for example, private
// drafts), React elements, a selection column or the contents of action menus.
export function tableReport<T>(
  view: TableView<T> | null,
  project: (row: T) => string,
  text: Record<string, (row: T) => FileValue> = {},
  allRows?: readonly T[],
): ViewReport {
  if (!view) throw new ReportChanged()
  const columns = view.columns.filter(({ kind }) => kind !== 'actions')
  const rows = allRows ? view.order(allRows) : view.rows
  return {
    projectIds: [...new Set(rows.map(project))],
    columns: columns.map(({ key, label }) => {
      if (typeof label !== 'string') throw new ReportChanged()
      return { key, label }
    }),
    rows: rows.map((row) =>
      Object.fromEntries(
        columns.map(({ key, render }) => {
          const value = Object.hasOwn(text, key)
            ? text[key](row)
            : render
              ? render(row)
              : (row as Record<string, unknown>)[key]
          if (value == null) return [key, null]
          if (
            typeof value !== 'number' &&
            typeof value !== 'string' &&
            typeof value !== 'boolean'
          )
            throw new ReportChanged()
          return [key, value]
        }),
      ),
    ),
  }
}

type Download = Pick<ExportFile, 'blob' | 'fileName'>
// Keep large multi-project files off the main thread and out of any one
// project's shared download history. The worker receives only display values.
function writeInBackground(input: ReportFile, signal: AbortSignal) {
  return new Promise<Download>((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker(new URL('./report.worker.ts', import.meta.url), {
      type: 'module',
    })
    const close = () => {
      signal.removeEventListener('abort', cancel)
      worker.terminate()
    }
    const cancel = () => {
      close()
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
    worker.onmessage = ({ data }: MessageEvent<Download | null>) => {
      close()
      if (data) resolve(data)
      else reject(new Error('Unable to write report'))
    }
    worker.onerror = worker.onmessageerror = () => {
      close()
      reject(new Error('Unable to write report'))
    }
    try {
      worker.postMessage(input)
    } catch (error) {
      close()
      reject(error)
    }
  })
}

export async function prepareReport(
  api: Pick<WorkspaceApi, 'getSession'>,
  userId: string,
  name: string,
  locale: Locale,
  read: (signal: AbortSignal) => ViewReport | Promise<ViewReport>,
  signal: AbortSignal,
) {
  const checkSession = async () => {
    signal.throwIfAborted()
    const session = await api.getSession(signal)
    signal.throwIfAborted()
    if (!mayExport(session) || session.user?.id !== userId)
      throw new ReportForbidden()
    return new Set(session.user.projectIds)
  }
  const available = await checkSession()
  const { columns, rows, projectIds, calculatedAt } = await read(signal)
  signal.throwIfAborted()
  if (!rows.length || !columns.length) throw new ReportChanged()
  if (!projectIds.length || projectIds.some((id) => !available.has(id)))
    throw new ReportForbidden()
  const data = { columns, rows, name, locale, calculatedAt }
  const file = await (rows.length > 10000
    ? writeInBackground(data, signal)
    : writeReport(data))
  const current = await checkSession()
  if (projectIds.some((id) => !current.has(id))) throw new ReportForbidden()
  return file
}
