import { ReportButton } from '../../features/documents/ReportButton'
import { ReportChanged, tableReport } from '../../features/documents/viewReport'
import type { TableView } from '../../shared/ui'
import { ProcessIcon } from '../../features/processes/ProcessIcon'
import { useCallback, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  useApi,
  useProcessIcons,
  useCollection,
  useCollectionPages,
  useSavePreferences,
  useSession,
  invalidateFresh,
} from '../../shared/api'
import type { Alert, Preferences } from '../../shared/api'
import { registerNamespace, useTranslation } from '../../shared/i18n'
import {
  useDebouncedCallback,
  useDisplayPreferences,
  useKeywordHistorySync,
} from '../../shared/hooks'
import {
  Button,
  ComboBoxField,
  DataTable,
  type TableSort,
  ErrorState,
  Field,
  FilterBar,
  ListPageHeader,
  SelectField,
  StatusBadge,
  Toolbar,
} from '../../shared/ui'
import { toDateOnly } from '../../shared/lib/dateOnly'
import { processDelayDays } from '../../shared/lib/processDelay'
import { errorMessage } from '../../features/jobs/errors'
import { collectAll } from '../../features/jobs/collectAll'
import { alertFilters } from './filters'
import { namespace, ja, en } from './messages'
import { alertStatuses as statuses } from '../../shared/api/alertStatuses'
import { AlertResponseDialog } from './AlertResponseDialog'
import styles from './alerts.module.css'

registerNamespace(namespace, { ja, en })
export default function AlertsPage() {
  const { t, i18n } = useTranslation('alerts')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const view = useRef<TableView<Alert>>(null)
  const [params, setParams] = useSearchParams()
  const [draft, setDraft] = useState(() => Object.fromEntries(params))
  const [sort, setSort] = useState<TableSort>()
  const [cursors, setCursors] = useState<string[]>([])
  const [resetKey, setResetKey] = useState(0)
  const [advanced, setAdvanced] = useState(() =>
    [...params.keys()].some(
      (key) => !['q', 'status', 'projectId', 'selected'].includes(key),
    ),
  )
  const [selected, setSelected] = useState<{
    rows: Alert[]
    batch: boolean
  } | null>(null)
  const [selection, setSelection] = useState<{ scope: string; rows: Alert[] }>({
    scope: '',
    rows: [],
  })
  const preferences = useSavePreferences()
  const icons = useProcessIcons()
  const api = useApi(),
    queryClient = useQueryClient()
  const display = useDisplayPreferences()
  const initial = display.preferences?.alertStart ?? 'unresolved'
  const status =
    params.get('status') || (params.has('selected') ? 'all' : initial)
  const scope = JSON.stringify([params.toString(), status, cursors.at(-1)])
  const filters = alertFilters(params, cursors.at(-1), display.timeZone)
  const alerts = useCollection('alerts', {
    ...filters,
    sort: sort?.key ?? filters.sort,
    direction: sort
      ? sort.direction === 'ascending'
        ? 'asc'
        : 'desc'
      : filters.direction,
    status: status === 'all' ? undefined : status,
  })
  const checked =
    selection.scope === scope
      ? selection.rows.filter((item) =>
          alerts.data?.items.some((row) => row.id === item.id),
        )
      : []
  const resources = useCollectionPages('resources')
  const people =
    resources.data?.filter((row) => row.kind === 'user' && !row.deletedAt) ?? []
  const definitions = useQuery({
    queryKey: ['workspace', 'master-definitions'],
    queryFn: () => api.getMasterDefinitions(),
  })
  const alertTypes = useQuery({
    queryKey: ['workspace', 'alert-types'],
    queryFn: ({ signal }) => collectAll(api, 'alerts', {}, signal),
  })
  const typeLabels = new Map<string, string>()
  for (const alert of alertTypes.data?.items ?? [])
    typeLabels.set(
      alert.type,
      t(`types.${alert.type}`, { defaultValue: alert.type }),
    )
  for (const option of definitions.data
    ?.find((definition) => definition.kind === 'alert-rule')
    ?.fields.find((field) => field.id === 'event')?.options ?? [])
    if (!typeLabels.has(option.code))
      typeLabels.set(option.code, option.names[locale])
  const typeOptions = [
    { value: '', label: t('all') },
    ...[...typeLabels].map(([value, label]) => ({ value, label })),
  ]
  const processes = useQuery({
    queryKey: ['workspace', 'alert-processes'],
    queryFn: ({ signal }) =>
      collectAll(api, 'processes', { includeDeleted: true }, signal),
  })
  const projects = useQuery({
    queryKey: ['workspace', 'alert-projects'],
    queryFn: ({ signal }) =>
      collectAll(api, 'projects', { includeDeleted: true }, signal),
  })
  const session = useSession()
  const userNames = new Map(
    (definitions.data ?? [])
      .flatMap((definition) => definition.users ?? [])
      .map((user) => [user.id, user.name]),
  )
  const counts = new Map<string, number>()
  for (const person of people) {
    const name = person.names[locale] || person.name
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  for (const person of people) {
    const name = person.names[locale] || person.name
    userNames.set(
      person.id,
      (counts.get(name) ?? 0) > 1 ? name + ' (' + person.code + ')' : name,
    )
  }
  const roles = session.data?.user?.roles ?? []
  const editable =
    !roles.includes('guest') &&
    (roles.includes('employee') || roles.includes('admin'))
  if (session.data?.user)
    userNames.set(session.data.user.id, session.data.user.name)
  const refresh = () =>
    invalidateFresh(queryClient, { queryKey: ['workspace'] })
  const resend = useMutation({
    mutationFn: (alert: Alert) =>
      api.resendNotification(alert.id, alert.version),
    onSuccess: refresh,
    retry: false,
  })
  const changeDraft = (key: string, value: string) =>
    setDraft((current) => ({ ...current, [key]: value }))
  const applyParams = (patch: Record<string, string>) => {
    setSelection({ scope: '', rows: [] })
    setCursors([])
    setParams(
      Object.fromEntries(
        Object.entries({ ...Object.fromEntries(params), ...patch }).filter(
          ([, value]) => value,
        ),
      ),
    )
  }
  const [applyKeyword, cancelKeyword] = useDebouncedCallback(
    (value: string) => applyParams({ q: value }),
    300,
  )
  const syncKeyword = useCallback(
    (q: string) => setDraft((current) => ({ ...current, q })),
    [],
  )
  useKeywordHistorySync(cancelKeyword, syncKeyword)
  const processById = new Map(
    (processes.data?.items ?? []).map((process) => [process.id, process]),
  )
  const projectById = new Map(
    (projects.data?.items ?? []).map((project) => [project.id, project]),
  )
  const projectLabel = (projectId: string) => {
    const project = projectById.get(projectId)
    return project
      ? `${project.code} ${project.names[locale] || project.name}${project.deletedAt ? ` [${t('deleted')}]` : ''}`
      : projectId
  }
  const projectOptions = [
    { value: '', label: t('all') },
    ...(projects.data?.items ?? [])
      .filter((project) => !project.deletedAt || project.id === draft.projectId)
      .map((project) => ({
        value: project.id,
        label: projectLabel(project.id),
      })),
  ]
  const processItems = (processes.data?.items ?? []).filter(
    (process) => !draft.projectId || process.projectId === draft.projectId,
  )
  const baseLabels = new Map(
    processItems.map((process) => [
      process.id,
      `${process.code} — ${process.names[locale] || process.name}`,
    ]),
  )
  const baseCounts = new Map<string, number>()
  for (const label of baseLabels.values())
    baseCounts.set(label, (baseCounts.get(label) ?? 0) + 1)
  const processOptions = processItems.map((process) => {
    const base = baseLabels.get(process.id)!
    const detail =
      baseCounts.get(base)! > 1
        ? ` [${projectById.get(process.projectId)?.code ?? process.projectId}${process.deletedAt ? `, ${t('deleted')}` : ''}]`
        : ''
    return { value: process.id, label: base + detail }
  })
  const options = (prefix: string, values: string[]) => [
    { value: '', label: t('all') },
    ...values.map((value) => ({ value, label: t(`${prefix}.${value}`) })),
  ]
  const scopes = [
    { value: 'unresolved', label: t('unresolved') },
    { value: 'all', label: t('all') },
    { value: 'assigned-to-me', label: t('assignedToMe') },
  ]
  const today = toDateOnly(new Date(), display.timeZone)
  const time = (value: string | undefined) =>
    value ? display.formatDateTime(value) : '—'
  return (
    <>
      <ListPageHeader
        title={t('title')}
        primaryAction={
          <ReportButton
            compact
            name="alerts"
            scope={JSON.stringify([
              alerts.data?.appliedFilters,
              alerts.dataUpdatedAt,
            ])}
            empty={!alerts.data?.items.length}
            unavailable={
              alerts.isError ||
              projects.isError ||
              processes.isError ||
              definitions.isError
            }
            busy={
              alerts.isFetching ||
              projects.isPending ||
              processes.isPending ||
              definitions.isPending
            }
            read={async (signal) => {
              const page = alerts.data
              const table = view.current
              if (!page || !table) throw new ReportChanged()
              const all = await collectAll(
                api,
                'alerts',
                { ...page.appliedFilters, cursor: undefined, limit: 1000 },
                signal,
              )
              const versions = new Map(
                all.items.map((row) => [row.id, row.version]),
              )
              if (
                all.total !== page.total ||
                versions.size !== all.total ||
                all.items.length !== all.total ||
                page.items.some((row) => versions.get(row.id) !== row.version)
              )
                throw new ReportChanged()
              return {
                ...tableReport(
                  table,
                  (alert) => alert.projectId,
                  {
                    status: (alert) => t(`states.${alert.status}`),
                    subject: (alert) =>
                      alert.subject || alert.names[locale] || alert.message,
                    condition: (alert) =>
                      [
                        alert.condition ?? '—',
                        ...(alert.resolvedAt || alert.status === 'resolved'
                          ? [t('resolvedCondition')]
                          : []),
                      ].join(' '),
                    project: (alert) =>
                      projectById.has(alert.projectId)
                        ? projectLabel(alert.projectId)
                        : '—',
                    process: (alert) => {
                      const process =
                        alert.processId && processById.get(alert.processId)
                      return process && process.projectId === alert.projectId
                        ? `${process.code} ${process.names[locale] || process.name}`
                        : '—'
                    },
                    recipientIds: (alert) =>
                      alert.recipientIds
                        ?.map((id) => userNames.get(id) ?? '—')
                        .join(', ') || '—',
                    notificationStatus: (alert) =>
                      t(`notifications.${alert.notificationStatus}`),
                    occurredAt: (alert) => time(alert.occurredAt),
                    updatedAt: (alert) => time(alert.updatedAt),
                  },
                  all.items,
                ),
                calculatedAt: all.calculatedAt,
              }
            }}
          />
        }
        onSubmit={(event) => {
          event.preventDefault()
          applyParams(draft)
        }}
        onRefresh={() => {
          void refresh()
        }}
        actions={
          <>
            {checked.length > 0 && (
              <>
                <Button
                  variant="primary"
                  onClick={() => setSelected({ rows: checked, batch: true })}
                >
                  {t('editSelected', { count: checked.length })}
                </Button>
                <Button onClick={() => setSelection({ scope: '', rows: [] })}>
                  {t('clearSelection')}
                </Button>
              </>
            )}
            {session.data?.user?.roles.includes('admin') && (
              <Link className={styles.link} to="/admin?kind=alert-rule">
                {t('rule')}
              </Link>
            )}
          </>
        }
        filters={
          <FilterBar
            active={
              [...params.keys()].some((key) => key !== 'selected') ||
              Object.entries(draft).some(
                ([key, value]) => key !== 'selected' && value,
              )
            }
            onClear={() => {
              const linked = params.get('selected')
              cancelKeyword()
              setSelection({ scope: '', rows: [] })
              setDraft({})
              setParams(linked ? { selected: linked } : {})
              setCursors([])
              setResetKey((key) => key + 1)
            }}
          >
            <Field
              label={t('search')}
              value={draft.q ?? ''}
              onChange={(value) => {
                changeDraft('q', value)
                applyKeyword(value)
              }}
              type="search"
            />
            <SelectField
              label={t('status')}
              placeholder={t('all')}
              value={status}
              onChange={(value) => {
                changeDraft('status', value)
                applyParams({ status: value })
              }}
              options={[
                ...scopes,
                ...statuses.map((value) => ({
                  value,
                  label: t('states.' + value),
                })),
              ]}
            />
            <SelectField
              label={t('project')}
              placeholder={t('all')}
              value={draft.projectId ?? ''}
              onChange={(value) => {
                // Keep processes whose project is still unknown (not yet loaded).
                const mismatch = (processId?: string | null) =>
                  !!processId &&
                  !!value &&
                  processById.has(processId) &&
                  processById.get(processId)!.projectId !== value
                const appliedProcessId = params.get('processId') ?? ''
                setDraft((current) => ({
                  ...current,
                  projectId: value,
                  processId: mismatch(current.processId)
                    ? ''
                    : (current.processId ?? ''),
                }))
                applyParams({
                  projectId: value,
                  processId: mismatch(appliedProcessId) ? '' : appliedProcessId,
                })
              }}
              options={projectOptions}
            />
            <Button
              aria-expanded={advanced}
              onClick={() => setAdvanced((open) => !open)}
            >
              {t('advanced')}
            </Button>
          </FilterBar>
        }
      >
        {advanced && (
          <div className={styles.filters}>
            <SelectField
              label={t('initial')}
              value={initial}
              disabled={preferences.isPending}
              onChange={(value) => {
                setSelection({ scope: '', rows: [] })
                setCursors([])
                preferences.mutate((current) => ({
                  ...current,
                  alertStart: value as Preferences['alertStart'],
                }))
              }}
              options={scopes}
            />
            {preferences.error && <p role="alert">{t('saveFailed')}</p>}
            <SelectField
              label={t('type')}
              placeholder={t('all')}
              value={draft.type ?? ''}
              onChange={(value) => changeDraft('type', value)}
              options={typeOptions}
            />
            <SelectField
              label={t('notification')}
              placeholder={t('all')}
              value={draft.notificationStatus ?? ''}
              onChange={(value) => changeDraft('notificationStatus', value)}
              options={options('notifications', ['sent', 'pending', 'failed'])}
            />
            {(['condition', 'subject', 'recipient'] as const).map((field) => (
              <Field
                key={field}
                label={t(field)}
                value={draft[field] ?? ''}
                onChange={(value) => changeDraft(field, value)}
              />
            ))}
            <ComboBoxField
              label={t('target')}
              value={draft.processId ?? ''}
              onChange={(value) => changeDraft('processId', value)}
              options={processOptions}
              placeholder={t('targetPlaceholder')}
            />
            <Field
              key={`from-${resetKey}`}
              label={t('from')}
              value={draft.from ?? ''}
              onChange={(value) => changeDraft('from', value)}
              type="date"
            />
            <Field
              key={`to-${resetKey}`}
              label={t('to')}
              value={draft.to ?? ''}
              onChange={(value) => changeDraft('to', value)}
              type="date"
              min={draft.from || undefined}
            />
          </div>
        )}
        {advanced && (
          <Toolbar>
            <Button type="submit">{t('filter')}</Button>
          </Toolbar>
        )}
      </ListPageHeader>
      {[definitions, alertTypes, processes, projects].map(
        (query, index) =>
          query.error && (
            <ErrorState
              key={index}
              description={errorMessage(query.error, t)}
              onRetry={() => {
                void query.refetch()
              }}
            />
          ),
      )}
      {alerts.error && (
        <ErrorState
          description={errorMessage(alerts.error, t)}
          onRetry={() => {
            void alerts.refetch()
          }}
        />
      )}
      {resend.error && (
        <ErrorState
          description={errorMessage(resend.error, t)}
          onRetry={() => {
            resend.reset()
            void alerts.refetch()
          }}
        />
      )}
      {!sort && alerts.isPending && <p role="status">{t('loading')}</p>}
      {(alerts.data || (sort && alerts.isPending)) && (
        <DataTable
          viewRef={view}
          tableId="alerts"
          fill
          sort={sort}
          onSortChange={(next) => {
            setCursors([])
            setSort(next)
          }}
          loading={alerts.isPending}
          rows={alerts.data?.items ?? []}
          rowKey={(alert) => alert.id}
          rowLabel={(alert) =>
            [
              alert.subject || alert.names[locale] || alert.message,
              projectLabel(alert.projectId),
              alert.processId && processById.get(alert.processId)?.code,
            ]
              .filter(Boolean)
              .join(' ')
          }
          selectedIds={checked.map((row) => row.id)}
          onSelectionChange={
            editable
              ? (ids) => {
                  const chosen = new Set(ids)
                  const previous = new Map(checked.map((row) => [row.id, row]))
                  setSelection({
                    scope,
                    rows: (alerts.data?.items ?? [])
                      .filter((item) => chosen.has(item.id))
                      .map((item) => previous.get(item.id) ?? item),
                  })
                }
              : undefined
          }
          caption={t('title')}
          columns={[
            {
              key: 'status',
              label: t('status'),
              width: locale === 'en' ? 160 : 112,
              kind: 'status',
              render: (alert) => (
                <StatusBadge
                  status={alert.status}
                  label={t(`states.${alert.status}`)}
                />
              ),
            },
            {
              key: 'type',
              sortable: true,
              label: t('type'),
              kind: 'status',
              render: (alert) => t(`types.${alert.type}`),
            },
            {
              key: 'subject',
              label: t('subject'),
              kind: 'name',
              render: (alert) => (
                <span>
                  {alert.subject || alert.names[locale] || alert.message}
                </span>
              ),
            },
            {
              key: 'assigneeId',
              label: t('assignee'),
              kind: 'name',
              render: (alert) =>
                alert.assigneeId
                  ? (userNames.get(alert.assigneeId) ?? t('unavailable'))
                  : '—',
            },
            {
              key: 'dueDate',
              label: t('due'),
              width: 120,
              kind: 'date',
              render: (alert) =>
                alert.dueDate ? display.formatDate(alert.dueDate) : '—',
              sortable: true,
            },
            {
              key: 'project',
              sortable: true,
              label: t('project'),
              kind: 'name',
              render: (alert) =>
                projectById.get(alert.projectId)?.deletedAt ? (
                  projectLabel(alert.projectId)
                ) : (
                  <Link
                    className={styles.link}
                    to={`/projects/${encodeURIComponent(alert.projectId)}`}
                  >
                    {projectLabel(alert.projectId)}
                  </Link>
                ),
            },
            {
              key: 'process',
              label: t('related'),
              kind: 'name',
              prefix: (alert) => {
                const process =
                  alert.processId && processById.get(alert.processId)
                return (
                  process && (
                    <ProcessIcon process={process} catalog={icons.data} />
                  )
                )
              },
              render: (alert) => {
                if (!alert.processId) return '—'
                const process = processById.get(alert.processId)
                return (
                  <Link
                    className={styles.link}
                    to={`/projects/${encodeURIComponent(alert.projectId)}/processes/${encodeURIComponent(alert.processId)}`}
                  >
                    {process
                      ? `${process.code} ${process.names[locale] || process.name}`
                      : alert.processId}
                  </Link>
                )
              },
            },
            {
              key: 'delay',
              sortable: true,
              label: t('delayDays'),
              kind: 'number',
              render: (alert) => {
                const process = alert.processId
                  ? processById.get(alert.processId)
                  : undefined
                const days = process ? processDelayDays(process, today) : null
                return days === null ? '—' : t('days', { count: days })
              },
            },
            {
              key: 'recipientIds',
              label: t('recipient'),
              kind: 'code',
              render: (alert) =>
                alert.recipientIds?.length
                  ? alert.recipientIds
                      .map((id) => userNames.get(id) ?? id)
                      .join(', ')
                  : '—',
            },
            {
              key: 'condition',
              label: t('condition'),
              kind: 'code',
              render: (alert) => (
                <>
                  {alert.condition ?? '—'}
                  {(alert.resolvedAt || alert.status === 'resolved') && (
                    <p className={styles.notice}>{t('resolvedCondition')}</p>
                  )}
                </>
              ),
            },
            {
              key: 'notificationStatus',
              label: t('notification'),
              kind: 'status',
              render: (alert) => (
                <StatusBadge
                  status={alert.notificationStatus}
                  label={t(`notifications.${alert.notificationStatus}`)}
                />
              ),
            },
            {
              key: 'occurredAt',
              label: t('occurred'),
              kind: 'date',
              render: (alert) => (
                <span className={styles.time}>{time(alert.occurredAt)}</span>
              ),
              sortable: true,
            },
            {
              key: 'updatedAt',
              label: t('updated'),
              kind: 'date',
              render: (alert) => (
                <span className={styles.time}>{time(alert.updatedAt)}</span>
              ),
              sortable: true,
            },
            {
              key: 'actions',
              label: t('change'),
              kind: 'actions',
              render: (alert) => (
                <div className={styles.actions}>
                  <Button
                    size="compact"
                    disabled={!editable}
                    disabledReason={t('common:disabledReasons.permission')}
                    onClick={() => setSelected({ rows: [alert], batch: false })}
                  >
                    {t('change')}
                  </Button>
                  {alert.notificationStatus === 'failed' && (
                    <Button
                      size="compact"
                      disabled={
                        alert.status === 'resolved' ||
                        session.data?.user?.roles.includes('guest')
                      }
                      disabledReason={t(
                        `common:disabledReasons.${alert.status === 'resolved' ? 'resolved' : 'permission'}`,
                      )}
                      pending={resend.isPending}
                      onClick={() => resend.mutate(alert)}
                    >
                      {t('resend')}
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
      <Toolbar>
        <Button
          disabled={!cursors.length}
          disabledReason={t('common:disabledReasons.previous')}
          onClick={() => setCursors((current) => current.slice(0, -1))}
        >
          {t('previous')}
        </Button>
        <Button
          disabled={!alerts.data?.nextCursor}
          disabledReason={t('common:disabledReasons.next')}
          onClick={() =>
            setCursors((current) => [...current, alerts.data!.nextCursor!])
          }
        >
          {t('next')}
        </Button>
      </Toolbar>
      {selected && (
        <AlertResponseDialog
          alerts={selected.rows}
          batch={selected.batch}
          users={userNames}
          people={people}
          onClose={() => setSelected(null)}
          onSaved={async () => {
            setSelection({ scope: '', rows: [] })
            await refresh()
            setSelected(null)
          }}
        />
      )}
    </>
  )
}
