import type { Locale } from '../../shared/api'
import { exportDisplayTable, type ExportFile } from './exports'
import type { ViewReport } from './viewReport'

export type ReportFile = Pick<
  ViewReport,
  'columns' | 'rows' | 'calculatedAt'
> & {
  name: string
  locale: Locale
}
export async function writeReport({
  name,
  columns,
  rows,
  locale,
  calculatedAt,
}: ReportFile): Promise<Pick<ExportFile, 'blob' | 'fileName'>> {
  const { blob, fileName } = await exportDisplayTable(name, columns, rows, {
    format: 'xlsx',
    locale,
    calculatedAt,
  })
  return { blob, fileName }
}
