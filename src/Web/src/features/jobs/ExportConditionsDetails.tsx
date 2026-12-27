import { Fragment } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useApi } from '../../shared/api'
import type { Job } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import { ErrorState } from '../../shared/ui'
import { describeOutputConditions } from './describeOutputConditions'
import { errorMessage } from './errors'
import styles from './jobs.module.css'

export function ExportConditionsDetails({ job }: { job: Job }) {
  const api = useApi(),
    { t, i18n } = useTranslation('jobs'),
    display = useDisplayPreferences()
  const projectIds = [
    ...new Set(
      job.conditions?.projectIds?.length
        ? job.conditions.projectIds
        : [job.conditions?.projectId ?? job.projectId].filter(
            (id): id is string => !!id,
          ),
    ),
  ]
  const projects = useQuery({
    queryKey: ['workspace', 'output-condition-projects', projectIds],
    queryFn: ({ signal }) =>
      Promise.all(projectIds.map((id) => api.get('projects', id, signal))),
    enabled: projectIds.length > 0,
  })
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  if (projectIds.length && projects.isPending)
    return <p role="status">{t('loading')}</p>
  if (projects.error)
    return (
      <ErrorState
        description={errorMessage(projects.error, t)}
        onRetry={() => {
          void projects.refetch()
        }}
      />
    )
  const entries = describeOutputConditions(job.conditions, {
    projectNames:
      projects.data?.map((project) => project.names[locale] || project.name) ??
      [],
    format: job.format,
    scope: job.exportScope,
    view: job.exportView,
    columns: job.exportColumns,
    t,
    formatDate: display.formatDate,
  })
  return (
    <dl className={styles.meta}>
      {entries.map((entry) => (
        <Fragment key={entry.key}>
          <dt>{entry.label}</dt>
          <dd>{entry.value}</dd>
        </Fragment>
      ))}
    </dl>
  )
}
