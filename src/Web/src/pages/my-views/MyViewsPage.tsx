import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  useCollectionPages,
  useSession,
  usePreferences,
  type MyView,
  type Project,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import { addDays, toDateOnly } from '../../shared/lib/dateOnly'
import {
  Button,
  EmptyState,
  ErrorState,
  Field,
  FilterBar,
  ListPageHeader,
  SelectField,
} from '../../shared/ui'
import { ViewEditor } from './ViewEditor'
import { Panels } from './Panels'
import styles from './myViews.module.css'

function filters(today: string) {
  return {
    projectId: '',
    resourceId: '',
    startDate: addDays(today, -27),
    endDate: addDays(today, 13),
  }
}

export default function MyViewsPage() {
  const { t } = useTranslation('myViews')
  const session = useSession()
  const preferences = usePreferences()
  const display = useDisplayPreferences()
  const projects = useCollectionPages('projects')
  const [params, setParams] = useSearchParams()
  if (session.isError || preferences.isError || projects.isError)
    return (
      <ErrorState
        onRetry={() => {
          void session.refetch()
          void preferences.refetch()
          void projects.refetch()
        }}
      />
    )
  if (session.isPending || preferences.isPending || projects.isPending)
    return <p role="status">{t('common:loading')}</p>
  const user = session.data.user
  if (!session.data.authenticated || !user) return <EmptyState />
  const today = toDateOnly(new Date(), display.timeZone)
  const saved = preferences.data.myViews
  const templates: MyView[] = [
    {
      ...filters(today),
      id: 'tracking',
      name: t('tracking'),
      columns: 2,
      panels: ['processes', 'warnings'],
    },
    {
      ...filters(today),
      id: 'balancing',
      name: t('balancing'),
      columns: 2,
      panels: ['load', 'contributors'],
    },
  ]
  const views = [...templates, ...(saved?.items ?? [])]
  const id = params.get('view') ?? saved?.activeId
  const view = views.find((item) => item.id === id) ?? templates[0]
  const authorized = new Set(user.projectIds)
  return (
    <Workspace
      key={user.id + ':' + view.id}
      view={view}
      views={views}
      saved={saved?.items ?? []}
      projects={projects.data.filter(
        (row) => !row.deletedAt && authorized.has(row.id),
      )}
      today={today}
      select={(view) => setParams({ view })}
    />
  )
}

function Workspace({
  view,
  views,
  saved,
  projects,
  today,
  select,
}: {
  view: MyView
  views: MyView[]
  saved: MyView[]
  projects: Project[]
  today: string
  select: (id: string) => void
}) {
  const { t } = useTranslation('myViews')
  const { language } = useDisplayPreferences()
  const [changes, setChanges] = useState<Partial<MyView>>({})
  const [editing, setEditing] = useState(false)
  const personal = saved.some((item) => item.id === view.id)
  const current = { ...view, ...changes }
  const { projectId, resourceId, startDate, endDate } = current
  const selected = useMemo(
    () =>
      new Map(
        projects
          .filter((row) => !projectId || row.id === projectId)
          .map((row) => [row.id, row]),
      ),
    [projects, projectId],
  )
  const missing = !!projectId && !selected.size
  const error = !endDate
    ? t('capacity:requiredDate')
    : startDate && startDate > endDate
      ? t('capacity:invalidDates')
      : undefined
  const initial = filters(today)
  const active =
    !!projectId ||
    !!resourceId ||
    startDate !== initial.startDate ||
    endDate !== initial.endDate
  return (
    <div className={styles.page}>
      <ListPageHeader
        title={t('title')}
        filters={
          <FilterBar
            active={active}
            onClear={() => setChanges(initial)}
            className={styles.filters}
          >
            <SelectField
              native
              label={t('view')}
              value={view.id}
              onChange={select}
              options={views.map((item) => ({
                value: item.id,
                label: item.name,
              }))}
            />
            <SelectField
              native
              label={t('capacity:project')}
              value={projectId || 'all'}
              onChange={(id) =>
                setChanges({ ...changes, projectId: id === 'all' ? '' : id })
              }
              options={[
                { value: 'all', label: t('capacity:allProjects') },
                ...(missing
                  ? [{ value: projectId, label: t('missing'), disabled: true }]
                  : []),
                ...projects.map((row) => ({
                  value: row.id,
                  label: row.names[language] || row.name,
                })),
              ]}
            />
            <Field
              type="date"
              label={t('capacity:startDate')}
              value={startDate}
              error={startDate ? undefined : t('capacity:requiredDate')}
              onChange={(startDate) => setChanges({ ...changes, startDate })}
            />
            <Field
              type="date"
              label={t('capacity:endDate')}
              value={endDate}
              error={error}
              onChange={(endDate) => setChanges({ ...changes, endDate })}
            />
          </FilterBar>
        }
        primaryAction={
          <Button
            variant="primary"
            onClick={() => setEditing(true)}
            disabled={!startDate || !!error || missing}
            disabledReason={
              missing ? t('unavailable') : (error ?? t('capacity:requiredDate'))
            }
          >
            {t(personal ? 'edit' : 'create')}
          </Button>
        }
      />
      {missing ? (
        <p role="alert">{t('unavailable')}</p>
      ) : !selected.size ? (
        <EmptyState />
      ) : (
        startDate &&
        !error && (
          <Panels
            key={JSON.stringify([
              projectId,
              resourceId,
              startDate,
              endDate,
              ...selected.keys(),
            ])}
            view={current}
            today={today}
            projects={selected}
            onResource={(resourceId) => setChanges({ ...changes, resourceId })}
          />
        )
      )}
      {editing && (
        <ViewEditor
          initial={personal ? current : { ...current, id: '', name: '' }}
          saved={saved}
          onClose={() => setEditing(false)}
          onSaved={(id) => {
            setEditing(false)
            setChanges({})
            select(id)
          }}
        />
      )}
    </div>
  )
}
