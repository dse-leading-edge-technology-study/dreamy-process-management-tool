import type { Locale } from '../../shared/api'
import { workbookDownload, type ExportFile } from './exports'
import type { ViewReport } from './viewReport'

export type ReportFile = Pick<
  ViewReport,
  'columns' | 'rows' | 'calculatedAt'
> & {
  name: string
  locale: Locale
}
export function writeReport({
  name,
  columns,
  rows,
  locale,
  calculatedAt,
}: ReportFile): Promise<Pick<ExportFile, 'blob' | 'fileName'>> {
  return workbookDownload(
    name,
    columns.map(({ key }) => key),
    rows,
    { locale, calculatedAt, format: 'xlsx' },
    columns.map(({ label }) => label),
  )
}
