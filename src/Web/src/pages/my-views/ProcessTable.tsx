import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  useProcessIcons,
  type MyViewPanel,
  type Process,
  type Project,
} from '../../shared/api'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  DataTable,
  columnMinWidth,
  sortTableRows,
  EmptyState,
  TruncatedText,
  type Column,
  type TableSort,
} from '../../shared/ui'
import { ProcessIcon } from '../../features/processes/ProcessIcon'
import { processProgressText } from '../../features/processes/progressText'
import { processWarnings } from '../my-work/model'
import styles from './myViews.module.css'

const pageSize = 30
export function ProcessTable({
  panel,
  compact,
  processes,
  projects,
  today,
}: {
  compact: boolean
  panel: Exclude<MyViewPanel, 'load'>
  processes: Process[]
  projects: Map<string, Project>
  today: string
}) {
  const { t } = useTranslation('myViews')
  const display = useDisplayPreferences()
  const icons = useProcessIcons()
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState<TableSort>()
  const stackProject = compact && panel !== 'contributors'
  const processName = (row: Process) => row.names[display.language] || row.name
  const projectName = (row: Process) => {
    const project = projects.get(row.projectId)!
    return project.names[display.language] || project.name
  }
  const projectLink = (row: Process) => (
    <Link to={'/projects/' + encodeURIComponent(row.projectId) + '/processes'}>
      <TruncatedText
        text={projectName(row)}
        className={stackProject ? styles.projectName : undefined}
      />
    </Link>
  )
  const code: Column<Process> = {
    key: 'code',
    kind: 'code',
    sortable: true,
    label: t('capacity:code'),
    render: (row) => (
      <Link
        to={
          '/projects/' +
          encodeURIComponent(row.projectId) +
          '/processes/' +
          encodeURIComponent(row.id)
        }
      >
        {row.code || t('common:processDetail')}
      </Link>
    ),
  }
  const name: Column<Process> = {
    key: 'name',
    kind: 'name',
    label: t('capacity:name'),
    sortable: true,
    pinned: true,
    minWidth: compact ? columnMinWidth({ kind: 'name' }) : undefined,
    sortValue: processName,
    render: (row) => (
      <>
        <span className={styles.processName}>
          <ProcessIcon process={row} catalog={icons.data} />
          <TruncatedText text={processName(row)} />
        </span>
        {stackProject && projectLink(row)}
      </>
    ),
  }
  const projectId: Column<Process> = {
    key: 'projectId',
    kind: 'name',
    label: t('capacity:project'),
    minWidth: compact ? columnMinWidth({ kind: 'name' }) : undefined,
    sortable: true,
    sortValue: projectName,
    render: projectLink,
  }
  const endDate: Column<Process> = {
    key: 'endDate',
    kind: 'date',
    sortable: true,
    label: t('capacity:endDate'),
    render: (row) => display.formatDate(row.endDate),
  }
  const statusLabel = (row: Process) => {
    const warnings = processWarnings(row, today)
    return warnings.length
      ? warnings.map((key) => t(key)).join(' · ')
      : t('capacity:processStatuses.' + row.status)
  }
  const status: Column<Process> = {
    key: 'status',
    kind: 'status',
    label: t('capacity:status'),
    sortable: true,
    minWidth: compact ? columnMinWidth({ kind: 'status' }) : undefined,
    whiteSpace: compact ? 'normal' : undefined,
    sortValue: statusLabel,
    render: (row) =>
      processWarnings(row, today).length ? (
        <strong className={styles.warning}>{statusLabel(row)}</strong>
      ) : (
        statusLabel(row)
      ),
  }
  const progress: Column<Process> = {
    key: 'progress',
    kind: 'number',
    sortable: true,
    sortValue: (row) => (row.progressUnset ? null : row.progress),
    label: t('progress'),
    render: (row) => processProgressText(row, display),
  }
  const columns =
    panel === 'contributors'
      ? [code, name, projectId]
      : panel === 'warnings'
        ? [code, name, status, endDate, projectId]
        : [code, name, progress, endDate, status, projectId]
  // Earlier end dates mean longer delays. Sort the whole result before paging.
  const defaultOrder =
    panel === 'warnings'
      ? 'endDate'
      : panel === 'processes'
        ? display.preferences?.processSort
        : undefined
  const activeSort: TableSort | undefined =
    sort ??
    (defaultOrder === 'endDate'
      ? { key: 'endDate', direction: 'ascending' }
      : undefined)
  const filtered =
    panel === 'warnings'
      ? processes.filter((row) => processWarnings(row, today).length)
      : processes
  const rows =
    !sort && defaultOrder === 'startDate'
      ? [...filtered].sort((a, b) => a.startDate.localeCompare(b.startDate))
      : sortTableRows(filtered, columns, activeSort)
  if (!rows.length) return <EmptyState />
  const last = Math.ceil(rows.length / pageSize) - 1
  const current = Math.min(page, last)
  const from = current * pageSize
  return (
    <>
      <DataTable
        key={current}
        tableId={'my-views-' + panel}
        fill
        rowHeight={display.rowHeight}
        caption={t(panel)}
        captionVisuallyHidden
        rows={rows.slice(from, from + pageSize)}
        rowKey={(row) => row.id}
        columns={
          stackProject ? columns.filter((item) => item !== projectId) : columns
        }
        sort={activeSort}
        onSortChange={(value) => {
          setPage(0)
          setSort(value)
        }}
      />
      {last > 0 && (
        <div className={styles.row}>
          {current > 0 && (
            <Button size="sm" onClick={() => setPage(current - 1)}>
              {t('previous')}
            </Button>
          )}
          <span>
            {t('page', {
              from: from + 1,
              to: Math.min(from + pageSize, rows.length),
              count: rows.length,
            })}
          </span>
          {current < last && (
            <Button size="sm" onClick={() => setPage(current + 1)}>
              {t('next')}
            </Button>
          )}
        </div>
      )}
    </>
  )
}
