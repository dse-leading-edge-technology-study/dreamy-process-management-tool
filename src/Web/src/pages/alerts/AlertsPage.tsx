import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi, useCollection, useSession } from '../../shared/api'
import type { Alert } from '../../shared/api'
import { registerNamespace, useTranslation } from '../../shared/i18n'
import { useDebouncedCallback, useDisplayPreferences } from '../../shared/hooks'
import {
  Button,
  Card,
  DataTable,
  Dialog,
  ErrorState,
  Field,
  PageHeader,
  SelectField,
  StatusBadge,
  Toolbar,
} from '../../shared/ui'
import { errorMessage } from '../../features/jobs/errors'
import { collectAll } from '../../features/jobs/collectAll'
import { alertFilters } from './filters'
import { namespace, ja, en } from './messages'
import styles from './alerts.module.css'

const statuses: Alert['status'][] = [
  'open',
  'acknowledged',
  'on-hold',
  'in-progress',
  'resolved',
]
registerNamespace(namespace, { ja, en })
export default function AlertsPage() {
  const { t, i18n } = useTranslation('alerts')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const [params, setParams] = useSearchParams()
  const [draft, setDraft] = useState(() => Object.fromEntries(params))
  const [cursors, setCursors] = useState<string[]>([])
  const [advanced, setAdvanced] = useState(() =>
    [...params.keys()].some((key) => key !== 'q' && key !== 'status'),
  )
  const [selected, setSelected] = useState<Alert | null>(null)
  const [status, setStatus] = useState<Alert['status']>('acknowledged')
  const api = useApi(),
    queryClient = useQueryClient()
  const display = useDisplayPreferences()
  const alerts = useCollection(
    'alerts',
    alertFilters(params, cursors.at(-1), display.timeZone),
  )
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
  if (session.data?.user)
    userNames.set(session.data.user.id, session.data.user.name)
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ['workspace'] })
  const transition = useMutation({
    mutationFn: () =>
      api.transitionAlert(selected!.id, selected!.version, status),
    onSuccess: async () => {
      await refresh()
      setSelected(null)
    },
    retry: false,
  })
  const resend = useMutation({
    mutationFn: (alert: Alert) =>
      api.resendNotification(alert.id, alert.version),
    onSuccess: refresh,
    retry: false,
  })
  const reloadSelected = useMutation({
    mutationFn: () => api.get('alerts', selected!.id),
    onSuccess: (alert) => {
      setSelected(alert)
      setStatus(alert.status)
      transition.reset()
    },
    retry: false,
  })
  const changeDraft = (key: string, value: string) =>
    setDraft((current) => ({ ...current, [key]: value }))
  const applyParams = (patch: Record<string, string>) => {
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
  const processById = new Map(
    (processes.data?.items ?? []).map((process) => [process.id, process]),
  )
  const projectCodes = new Map(
    (projects.data?.items ?? []).map((project) => [project.id, project.code]),
  )
  const processItems = processes.data?.items ?? []
  const baseLabels = new Map(
    processItems.map((process) => [
      process.id,
      `${process.code} — ${process.names[locale] || process.name}`,
    ]),
  )
  const baseCounts = new Map<string, number>()
  for (const label of baseLabels.values())
    baseCounts.set(label, (baseCounts.get(label) ?? 0) + 1)
  const detailed = new Map<string, string>()
  for (const process of processItems) {
    const base = baseLabels.get(process.id)!
    detailed.set(
      process.id,
      baseCounts.get(base)! > 1
        ? `${base} [${projectCodes.get(process.projectId) ?? process.projectId}${process.deletedAt ? `, ${t('deleted')}` : ''}]`
        : base,
    )
  }
  const detailedCounts = new Map<string, number>()
  for (const label of detailed.values())
    detailedCounts.set(label, (detailedCounts.get(label) ?? 0) + 1)
  const processLabels = new Map<string, string>()
  const processIdByLabel = new Map<string, string>()
  for (const process of processItems) {
    const label = detailed.get(process.id)!
    const unique =
      detailedCounts.get(label)! > 1 ? `${label} #${process.id}` : label
    processLabels.set(process.id, unique)
    processIdByLabel.set(unique, process.id)
  }
  const processLabel = (id: string | undefined) =>
    (id && processLabels.get(id)) || ''
  const [processText, setProcessText] = useState<string | null>(null)
  const changeProcess = (text: string) => {
    setProcessText(text)
    changeDraft('processId', processIdByLabel.get(text) ?? '')
  }
  const options = (prefix: string, values: string[]) => [
    { value: '', label: t('all') },
    ...values.map((value) => ({ value, label: t(`${prefix}.${value}`) })),
  ]
  const time = (value: string | undefined) =>
    value ? display.formatDateTime(value) : '—'
  return (
    <>
      <PageHeader
        title={t('title')}
        actions={
          session.data?.user?.roles.includes('admin') && (
            <Link className={styles.link} to="/admin?kind=alert-rule">
              {t('rule')}
            </Link>
          )
        }
      />
      <Card>
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault()
            applyParams(draft)
          }}
        >
          <div className={styles.filters}>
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
              value={draft.status ?? ''}
              onChange={(value) => {
                changeDraft('status', value)
                applyParams({ status: value })
              }}
              options={options('states', statuses)}
            />
            <Button
              aria-expanded={advanced}
              onClick={() => setAdvanced((open) => !open)}
            >
              {t('advanced')}
            </Button>
            <Button
              onClick={() => {
                cancelKeyword()
                setDraft({})
                setProcessText(null)
                setParams({})
                setCursors([])
              }}
            >
              {t('reset')}
            </Button>
          </div>
          {advanced && (
            <div className={styles.filters}>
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
                options={options('notifications', [
                  'sent',
                  'pending',
                  'failed',
                ])}
              />
              {(['condition', 'subject', 'recipient'] as const).map((field) => (
                <Field
                  key={field}
                  label={t(field)}
                  value={draft[field] ?? ''}
                  onChange={(value) => changeDraft(field, value)}
                />
              ))}
              <Field
                list="alert-process-options"
                label={t('target')}
                value={processText ?? processLabel(draft.processId)}
                onChange={changeProcess}
                placeholder={t('targetPlaceholder')}
              />
              <datalist id="alert-process-options">
                {processItems.map((process) => (
                  <option
                    key={process.id}
                    value={processLabels.get(process.id)}
                  />
                ))}
              </datalist>
              <Field
                label={t('from')}
                value={draft.from ?? ''}
                onChange={(value) => changeDraft('from', value)}
                type="date"
              />
              <Field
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
              <Button type="submit" variant="primary">
                {t('filter')}
              </Button>
            </Toolbar>
          )}
        </form>
      </Card>
      {alerts.isPending && <p role="status">{t('loading')}</p>}
      {[definitions, alertTypes, processes].map(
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
      {alerts.data && (
        <DataTable
          fill
          rows={alerts.data.items}
          rowKey={(alert) => alert.id}
          caption={t('title')}
          columns={[
            {
              key: 'type',
              label: t('type'),
              render: (alert) => t(`types.${alert.type}`),
            },
            {
              key: 'subject',
              label: t('subject'),
              render: (alert) => (
                <span>
                  {alert.subject || alert.names[locale] || alert.message}
                </span>
              ),
            },
            {
              key: 'condition',
              label: t('condition'),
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
              key: 'process',
              label: t('related'),
              render: (alert) =>
                alert.processId ? (
                  <Link
                    className={styles.link}
                    to={`/projects/${encodeURIComponent(alert.projectId)}/processes/${encodeURIComponent(alert.processId)}`}
                  >
                    {processById.get(alert.processId)?.names[locale] ??
                      alert.processId}
                  </Link>
                ) : (
                  '—'
                ),
            },
            {
              key: 'recipientIds',
              label: t('recipient'),
              render: (alert) =>
                alert.recipientIds?.length
                  ? alert.recipientIds
                      .map((id) => userNames.get(id) ?? id)
                      .join(', ')
                  : '—',
            },
            {
              key: 'status',
              label: t('status'),
              render: (alert) => (
                <StatusBadge
                  status={alert.status}
                  label={t(`states.${alert.status}`)}
                />
              ),
            },
            {
              key: 'notificationStatus',
              label: t('notification'),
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
              render: (alert) => (
                <span className={styles.time}>{time(alert.occurredAt)}</span>
              ),
              sortable: true,
            },
            {
              key: 'updatedAt',
              label: t('updated'),
              render: (alert) => (
                <span className={styles.time}>{time(alert.updatedAt)}</span>
              ),
              sortable: true,
            },
            {
              key: 'actions',
              label: t('change'),
              render: (alert) => (
                <div className={styles.actions}>
                  <Button
                    size="compact"
                    disabled={session.data?.user?.roles.includes('guest')}
                    disabledReason={t('common:disabledReasons.permission')}
                    onClick={() => {
                      transition.reset()
                      setSelected(alert)
                      setStatus(
                        alert.status === 'open' ? 'acknowledged' : alert.status,
                      )
                    }}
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
      <Dialog
        open={!!selected}
        title={t('change')}
        onClose={() => {
          if (!transition.isPending) setSelected(null)
        }}
        footer={
          <>
            <Button
              disabled={transition.isPending}
              disabledReason={t('common:disabledReasons.pending')}
              onClick={() => setSelected(null)}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="primary"
              pending={transition.isPending}
              onClick={() => transition.mutate()}
            >
              {t('save')}
            </Button>
          </>
        }
      >
        <p>{selected?.names[locale] || selected?.message}</p>
        <SelectField
          label={t('status')}
          value={status}
          onChange={(value) => setStatus(value as Alert['status'])}
          options={statuses.map((value) => ({
            value,
            label: t(`states.${value}`),
          }))}
        />
        {transition.error && (
          <ErrorState
            description={errorMessage(transition.error, t)}
            onRetry={() => reloadSelected.mutate()}
          />
        )}
        {reloadSelected.error && (
          <ErrorState
            description={errorMessage(reloadSelected.error, t)}
            onRetry={() => reloadSelected.mutate()}
          />
        )}
      </Dialog>
    </>
  )
}
