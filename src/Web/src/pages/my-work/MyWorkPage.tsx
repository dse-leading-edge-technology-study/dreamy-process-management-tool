import { ReportButton } from '../../features/documents/ReportButton'
import { tableReport } from '../../features/documents/viewReport'
import type { TableView } from '../../shared/ui'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  useApi,
  useCollection,
  usePreferences,
  useSession,
  type Activity,
  type Project,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  Tab,
  TabList,
} from '../../shared/ui'
import { activityDestination, filterActivities } from './model'
import { namespace } from './messages'
import { MyProcesses } from './MyProcesses'
import styles from './my-work.module.css'

export default function MyWorkPage() {
  const { t, i18n } = useTranslation(namespace)
  const projectView = useRef<TableView<Project>>(null)
  const activityView = useRef<TableView<Activity>>(null)
  const api = useApi()
  const navigate = useNavigate()
  const session = useSession()
  const preferences = usePreferences()
  const display = useDisplayPreferences()
  const projects = useCollection('projects', { limit: 10000 })
  const activities = useCollection('activities', {
    limit: 10000,
    sort: 'updatedAt',
    direction: 'desc',
  })
  const [tab, setTab] = useState<'processes' | 'assigned' | Activity['kind']>(
    'processes',
  )
  const [denied, setDenied] = useState(false)
  const [failedItem, setFailedItem] = useState<Project | Activity | null>(null)
  const [opening, setOpening] = useState(false)
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const user = session.data?.user
  const authorized = projects.data?.items ?? []
  const projectName = (project: Project) =>
    project.names[locale] || project.names.ja
  const projectNames = new Map(
    authorized.map((project) => [project.id, projectName(project)]),
  )
  const activityProject = (activity: Activity) =>
    projectNames.get(activity.projectId)
  const assigned = authorized.filter(
    (project) =>
      user &&
      (project.ownerId === user.id || project.memberIds.includes(user.id)),
  )
  const rows =
    tab === 'assigned' || tab === 'processes'
      ? []
      : filterActivities(
          activities.data?.items ?? [],
          tab,
          user?.id ?? '',
          authorized.map((project) => project.id),
        )
  const open = async (item: Project | Activity) => {
    setOpening(true)
    setDenied(false)
    try {
      if ('resource' in item) {
        await api.get('projects', item.projectId)
        await api.get(item.resource, item.entityId)
        navigate(activityDestination(item), {
          state:
            item.kind === 'draft'
              ? { activityId: item.id, draft: item.draft }
              : undefined,
        })
      } else {
        await api.get('projects', item.id)
        navigate(`/projects/${encodeURIComponent(item.id)}`)
      }
    } catch {
      setFailedItem(item)
      setDenied(true)
      void projects.refetch()
      void activities.refetch()
    } finally {
      setOpening(false)
    }
  }
  const pending =
    session.isPending ||
    projects.isPending ||
    activities.isPending ||
    preferences.isPending
  const error =
    session.isError ||
    projects.isError ||
    activities.isError ||
    preferences.isError
  return (
    <>
      <PageHeader title={t('title')}>
        <div className={styles.tabs}>
          <TabList aria-label={t('title')}>
            {(
              ['processes', 'assigned', 'draft', 'edited', 'viewed'] as const
            ).map((value) => (
              <Tab
                key={value}
                id={`tab-${value}`}
                aria-controls={`panel-${value}`}
                selected={tab === value}
                onClick={() => setTab(value)}
                onKeyDown={(event) => {
                  const tabs = [
                    'processes',
                    'assigned',
                    'draft',
                    'edited',
                    'viewed',
                  ] as const
                  const index = tabs.indexOf(value)
                  const next =
                    event.key === 'ArrowRight'
                      ? tabs[(index + 1) % tabs.length]
                      : event.key === 'ArrowLeft'
                        ? tabs[(index + tabs.length - 1) % tabs.length]
                        : event.key === 'Home'
                          ? tabs[0]
                          : event.key === 'End'
                            ? tabs[tabs.length - 1]
                            : null
                  if (next) {
                    event.preventDefault()
                    setTab(next)
                    document.getElementById(`tab-${next}`)?.focus()
                  }
                }}
              >
                {t(value)}
              </Tab>
            ))}
          </TabList>
          {tab !== 'processes' && (
            <ReportButton
              name={`my-${tab}`}
              scope={String(
                tab === 'assigned'
                  ? projects.dataUpdatedAt
                  : activities.dataUpdatedAt,
              )}
              unavailable={error}
              empty={!(tab === 'assigned' ? assigned : rows).length}
              busy={pending || opening}
              read={() =>
                tab === 'assigned'
                  ? tableReport(projectView.current, (project) => project.id)
                  : tableReport(
                      activityView.current,
                      (activity) => activity.projectId,
                    )
              }
            />
          )}
        </div>
      </PageHeader>
      {denied && (
        <ErrorState
          title={t('denied')}
          onRetry={() => {
            if (failedItem) void open(failedItem)
          }}
        />
      )}
      <section
        className={styles.panel}
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        aria-busy={opening}
      >
        {pending ? (
          <EmptyState title={t('loading')} />
        ) : error ? (
          <ErrorState
            onRetry={() => {
              void session.refetch()
              void projects.refetch()
              void activities.refetch()
              void preferences.refetch()
            }}
          />
        ) : tab === 'processes' ? (
          <MyProcesses
            projects={authorized}
            userId={user?.id ?? ''}
            locale={locale}
          />
        ) : tab === 'assigned' ? (
          <DataTable
            tableId="my-work-1"
            viewRef={projectView}
            fill
            columns={[
              {
                key: 'name',
                label: t('projectName'),
                kind: 'name',
                sortable: true,
                sortValue: projectName,
                render: projectName,
              },
              {
                key: 'code',
                label: t('projectCode'),
                kind: 'code',
                sortable: true,
              },
            ]}
            rows={assigned}
            rowKey={(project) => project.id}
            onRowClick={(project) => {
              if (!opening) void open(project)
            }}
          />
        ) : (
          <DataTable
            tableId="my-work-2"
            viewRef={activityView}
            fill
            columns={[
              { key: 'title', label: t('name'), kind: 'name', sortable: true },
              {
                key: 'projectId',
                label: t('project'),
                kind: 'name',
                sortable: true,
                sortValue: activityProject,
                render: activityProject,
              },
              {
                key: 'updatedAt',
                label: t('updated'),
                kind: 'date',
                sortable: true,
                render: (activity) =>
                  display.formatDateTime(activity.updatedAt),
              },
            ]}
            rows={rows}
            rowKey={(activity) => activity.id}
            onRowClick={(activity) => {
              if (!opening) void open(activity)
            }}
          />
        )}
      </section>
    </>
  )
}
