import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { MyViewPanel, Process, Project } from '../../shared/api'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import { Button, DataTable, EmptyState, TruncatedText } from '../../shared/ui'
import { processProgressText } from '../../features/processes/progressText'
import { processWarnings } from '../my-work/model'
import styles from './myViews.module.css'

const pageSize = 30
export function ProcessTable({
  panel,
  processes,
  projects,
  today,
}: {
  panel: Exclude<MyViewPanel, 'load'>
  processes: Process[]
  projects: Map<string, Project>
  today: string
}) {
  const { t } = useTranslation('myViews')
  const display = useDisplayPreferences()
  const [page, setPage] = useState(0)
  const rows =
    panel === 'warnings'
      ? processes.filter((row) => processWarnings(row, today).length)
      : processes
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
        columns={[
          {
            key: 'code',
            kind: 'code',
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
          },
          {
            key: 'name',
            kind: 'name',
            label: t('capacity:name'),
            render: (row) => (
              <TruncatedText text={row.names[display.language] || row.name} />
            ),
          },
          {
            key: 'projectId',
            kind: 'name',
            label: t('capacity:project'),
            render: (row) => {
              const project = projects.get(row.projectId)!
              return (
                <Link
                  to={
                    '/projects/' +
                    encodeURIComponent(row.projectId) +
                    '/processes'
                  }
                >
                  <TruncatedText
                    text={project.names[display.language] || project.name}
                  />
                </Link>
              )
            },
          },
          {
            key: 'endDate',
            kind: 'date',
            label: t('capacity:endDate'),
            render: (row) => display.formatDate(row.endDate),
          },
          {
            key: 'status',
            kind: 'status',
            label: t('capacity:status'),
            render: (row) => {
              const warnings = processWarnings(row, today)
              return warnings.length ? (
                <strong className={styles.warning}>
                  {warnings.map((key) => t(key)).join(' · ')}
                </strong>
              ) : (
                t('capacity:processStatuses.' + row.status)
              )
            },
          },
          {
            key: 'progress',
            kind: 'number',
            label: t('progress'),
            render: (row) => processProgressText(row, display),
          },
        ]}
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
