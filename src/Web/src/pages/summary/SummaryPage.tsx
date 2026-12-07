import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import {
  useApi,
  useCollection,
  usePreferences,
  useSavePreferences,
  useSession,
  type Alert,
  type Preferences,
  type Wbs,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import { toDateOnly } from '../../shared/lib/dateOnly'
import { processDelayDays } from '../../shared/lib/processDelay'
import { formatAttributeValue } from '../../features/attributes/format'
import { formatProgressNumber } from '../../features/processes/progressText'
import {
  Button,
  Card,
  CheckboxField,
  DataTable,
  Dialog,
  EmptyState,
  ErrorState,
  PageHeader,
  StatusBadge,
} from '../../shared/ui'
import { namespace } from './messages'
import styles from './summary.module.css'

type SummaryIssueRow = {
  id: string
  task: Wbs
  record?: NonNullable<Wbs['issueRecords']>[number]
}

export default function SummaryPage() {
  const { id } = useParams()
  const api = useApi()
  const { t, i18n } = useTranslation(namespace)
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const preferences = usePreferences()
  const display = useDisplayPreferences()
  const session = useSession()
  const savePreferences = useSavePreferences()
  const summary = useQuery({
    queryKey: ['workspace', 'project-summary', id],
    queryFn: ({ signal }) => api.getProjectSummary(id!, signal),
    enabled: Boolean(id),
  })
  const projectMetadata = useQuery({
    queryKey: ['workspace', 'project-metadata', id],
    queryFn: () => api.getProjectMetadata(id),
    enabled: Boolean(id),
  })
  const processes = useCollection('processes', { projectId: id, limit: 10000 })
  const wbs = useCollection('wbs', { projectId: id, limit: 10000 })
  const alerts = useCollection('alerts', { projectId: id, limit: 10000 })
  const [configuration, setConfiguration] = useState<Preferences | null>(null)
  const [configurationBase, setConfigurationBase] =
    useState<Preferences | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [warningsCollapsed, setWarningsCollapsed] = useState(false)
  const exportController = useRef<AbortController | null>(null)
  useEffect(() => () => exportController.current?.abort(), [])
  const exportFile = useMutation({
    mutationFn: async ({
      format,
      idempotencyKey,
    }: {
      format: 'pdf' | 'xlsx'
      idempotencyKey: string
    }) => {
      if (!summary.data || !processes.data || !wbs.data || !alerts.data)
        throw new Error('Summary unavailable')
      const { exportSummary, decodeDownload, downloadFile } =
        await import('../../features/documents/exports')
      const { waitForJob } = await import('../../features/jobs/waitForJob')
      const { collectAll } = await import('../../features/jobs/collectAll')
      const controller = new AbortController()
      exportController.current = controller
      const complete = async (jobId: string) => {
        const currentJob = await api.get('jobs', jobId, controller.signal)
        if (currentJob.status === 'failed' || currentJob.status === 'unknown')
          await api.retryJob(
            currentJob.id,
            currentJob.version,
            crypto.randomUUID(),
          )
        await waitForJob(api, jobId, { signal: controller.signal })
        controller.signal.throwIfAborted()
        downloadFile(decodeDownload(await api.downloadJob(jobId)))
      }
      const receipt = await api.getOperationReceipt(idempotencyKey)
      if (
        receipt.status === 'accepted' &&
        receipt.result &&
        'format' in receipt.result
      ) {
        await complete(receipt.result.id)
        return
      }
      if (receipt.status === 'unknown')
        throw new Error('Export result is not yet available')
      const [current, metadata] = await Promise.all([
        api.getProjectSummary(id!),
        api.getProjectMetadata(id),
      ])
      const [currentProcesses, currentWbs, currentAlerts] = await Promise.all([
        collectAll(api, 'processes', { projectId: id }, controller.signal),
        collectAll(api, 'wbs', { projectId: id }, controller.signal),
        collectAll(api, 'alerts', { projectId: id }, controller.signal),
      ])
      const metric = (id: string) =>
        current.metrics.find((metric) => metric.id === id)
      const effort = (id: string) => metric(id)?.value ?? null
      const file = await exportSummary(
        current.project,
        {
          processes: currentProcesses.items,
          wbs: currentWbs.items,
          alerts: currentAlerts.items,
          plannedEffort: effort('planned-effort'),
          missingEffortCount: metric('planned-effort')?.missingCount ?? 0,
          actualEffort: effort('actual-effort'),
          remainingEffort: effort('remaining-effort'),
          attributes: metadata.attributes,
        },
        { locale, format, calculatedAt: current.calculatedAt },
      )
      const job = await api.createExport({
        projectId: current.project.id,
        name: `${current.project.code} ${t('title')}`,
        format,
        content: file.content,
        contentEncoding: 'base64',
        fileName: file.fileName,
        mediaType: file.mediaType,
        idempotencyKey,
        locale,
        calculatedAt: current.calculatedAt,
        rowCount: currentProcesses.total,
      })
      await complete(job.id)
    },
    retry: false,
  })
  const pending =
    summary.isPending ||
    preferences.isPending ||
    processes.isPending ||
    wbs.isPending ||
    alerts.isPending
  const error =
    summary.isError ||
    preferences.isError ||
    processes.isError ||
    wbs.isError ||
    alerts.isError
  if (pending) return <EmptyState title={t('loading')} />
  if (error || !summary.data || !preferences.data)
    return (
      <ErrorState
        onRetry={() => {
          void summary.refetch()
          void preferences.refetch()
          void processes.refetch()
          void wbs.refetch()
          void alerts.refetch()
        }}
      />
    )
  const project = summary.data.project
  const base = `/projects/${encodeURIComponent(project.id)}`
  const visibleWarnings = (alerts.data?.items ?? []).filter(
    (alert) =>
      alert.status !== 'resolved' &&
      preferences.data!.summaryAlerts.includes(alert.type),
  )
  const processById = new Map(
    (processes.data?.items ?? []).map((process) => [process.id, process]),
  )
  const today = toDateOnly(new Date(), display.timeZone)
  const alertLink = (alert: Alert) =>
    alert.processId
      ? `${base}/processes/${encodeURIComponent(alert.processId)}`
      : `/alerts?projectId=${encodeURIComponent(project.id)}&selected=${encodeURIComponent(alert.id)}`
  const metricOptions = summary.data.metrics.filter(
    (metric) =>
      metric.id !== 'remaining-effort' ||
      alerts.data?.items.some(
        (alert) => alert.type === 'missing-data' && alert.status !== 'resolved',
      ),
  )
  const metricVisible = metricOptions.filter((metric) =>
    preferences.data!.summaryMetrics.includes(metric.id),
  )
  const projectAttributes = projectMetadata.data?.attributes ?? []
  const columns = [
    {
      key: 'name',
      label: t('name'),
      render: (item: Wbs) => (
        <Link to={`${base}/wbs?selected=${encodeURIComponent(item.id)}`}>
          {item.names[locale] || item.names.ja}
        </Link>
      ),
    },
    {
      key: 'endDate',
      label: t('date'),
      render: (item: Wbs) =>
        item.endDate ? display.formatDate(item.endDate) : '—',
    },
    {
      key: 'status',
      label: t('status'),
      render: (item: Wbs) => (
        <StatusBadge
          status={item.status}
          label={t(`wbsStatuses.${item.status}`)}
        />
      ),
    },
  ]
  const issueRows = (wbs.data?.items ?? []).flatMap<SummaryIssueRow>((task) =>
    task.issueRecords?.length
      ? task.issueRecords.map((record) => ({
          id: `${task.id}:${record.id}`,
          task,
          record,
        }))
      : task.kind === 'issue'
        ? [{ id: task.id, task }]
        : [],
  )
  const milestoneRows = (wbs.data?.items ?? []).filter(
    (item) => item.kind === 'milestone',
  )
  const configurationDirty =
    configuration !== null &&
    configurationBase !== null &&
    (JSON.stringify(configuration.summaryMetrics) !==
      JSON.stringify(configurationBase.summaryMetrics) ||
      JSON.stringify(configuration.summaryAlerts) !==
        JSON.stringify(configurationBase.summaryAlerts))
  return (
    <>
      <PageHeader
        title={t('common:overview')}
        subtitle={`${project.names[locale] || project.names.ja} · ${project.code}`}
        actions={
          <>
            <Button
              onClick={() => {
                savePreferences.reset()
                setConfiguration(preferences.data!)
                setConfigurationBase(preferences.data!)
              }}
            >
              {t('configure')}
            </Button>
            <Button
              disabled={exportFile.isPending}
              disabledReason={t('common:disabledReasons.pending')}
              pending={
                exportFile.isPending && exportFile.variables?.format === 'pdf'
              }
              onClick={() =>
                exportFile.mutate({
                  format: 'pdf',
                  idempotencyKey: crypto.randomUUID(),
                })
              }
            >
              {t('pdf')}
            </Button>
            <Button
              disabled={exportFile.isPending}
              disabledReason={t('common:disabledReasons.pending')}
              pending={
                exportFile.isPending && exportFile.variables?.format === 'xlsx'
              }
              onClick={() =>
                exportFile.mutate({
                  format: 'xlsx',
                  idempotencyKey: crypto.randomUUID(),
                })
              }
            >
              {t('excel')}
            </Button>
          </>
        }
      />
      {exportFile.isError && (
        <ErrorState
          title={t('error')}
          action={
            <Button onClick={() => exportFile.mutate(exportFile.variables!)}>
              {t('retry')}
            </Button>
          }
        />
      )}
      <div className={styles.overview}>
        <div className={styles.overviewGrid}>
          <div className={styles.overviewSide}>
            <Card
              title={t('indicators')}
              actions={
                <Button
                  variant="ghost"
                  className={styles.headerToggle}
                  aria-expanded={!collapsed}
                  onClick={() => setCollapsed(!collapsed)}
                >
                  {t(collapsed ? 'indicators' : 'close')}
                </Button>
              }
            >
              {!collapsed && (
                <dl className={styles.metrics}>
                  {metricVisible.map((metric) => (
                    <div key={metric.id}>
                      <dt>{metric.names[locale] || metric.names.ja}</dt>
                      <dd>
                        {metric.value === null
                          ? '—'
                          : metric.id === 'progress'
                            ? formatProgressNumber(metric.value, display)
                            : display.formatNumber(metric.value)}
                        {metric.value !== null && metric.unit && (
                          <small> {metric.unit}</small>
                        )}
                        {Boolean(metric.missingCount) && (
                          <small className={styles.note}>
                            {t('missingEffort', { count: metric.missingCount })}
                          </small>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </Card>
            {projectAttributes.length > 0 && (
              <Card title={t('attributes')}>
                <dl className={styles.attributes}>
                  {projectAttributes.map((attribute) => (
                    <div key={attribute.id}>
                      <dt>{attribute.names[locale] || attribute.names.ja}</dt>
                      <dd>
                        {formatAttributeValue(
                          project.attributes?.[attribute.id],
                          attribute,
                          {
                            locale,
                            formatNumber: (value) =>
                              display.formatNumber(value),
                            formatDate: (value) => display.formatDate(value),
                            booleanLabel: (value) =>
                              t(value ? 'booleanTrue' : 'booleanFalse', {
                                ns: 'processes',
                              }),
                          },
                        )}
                        {attribute.unit &&
                          project.attributes?.[attribute.id] != null && (
                            <small> {attribute.unit}</small>
                          )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Card>
            )}
          </div>
          <Card
            className={styles.warnings}
            title={t('warnings')}
            actions={
              <Button
                variant="ghost"
                className={styles.headerToggle}
                aria-expanded={!warningsCollapsed}
                onClick={() => setWarningsCollapsed(!warningsCollapsed)}
              >
                {t(warningsCollapsed ? 'warnings' : 'close')}
              </Button>
            }
          >
            {!warningsCollapsed &&
              (visibleWarnings.length ? (
                <DataTable
                  tableId="summary-1"
                  rows={visibleWarnings}
                  rowKey={(alert) => alert.id}
                  caption={t('warnings')}
                  columns={[
                    {
                      key: 'type',
                      label: t('alertType'),
                      kind: 'status',
                      render: (alert) => (
                        <StatusBadge
                          status={alert.severity}
                          label={t(`alertTypes.${alert.type}`)}
                        />
                      ),
                    },
                    {
                      key: 'process',
                      label: t('process'),
                      kind: 'name',
                      render: (alert) => {
                        const process = alert.processId
                          ? processById.get(alert.processId)
                          : undefined
                        if (!alert.processId) {
                          const name =
                            alert.names[locale] ||
                            alert.names.ja ||
                            alert.message
                          return (
                            <Link
                              to={alertLink(alert)}
                              aria-label={`${t('projectLevel')} ${name}`}
                            >
                              {t('projectLevel')}
                            </Link>
                          )
                        }
                        return (
                          <Link to={alertLink(alert)}>
                            {process
                              ? `${process.code} ${process.names[locale] || process.names.ja}`
                              : alert.processId}
                          </Link>
                        )
                      },
                    },
                    {
                      key: 'endDate',
                      label: t('plannedEnd'),
                      kind: 'date',
                      render: (alert) => {
                        const process = alert.processId
                          ? processById.get(alert.processId)
                          : undefined
                        return process
                          ? display.formatDate(process.endDate)
                          : '—'
                      },
                    },
                    {
                      key: 'delay',
                      label: t('delayDays'),
                      kind: 'number',
                      render: (alert) => {
                        const process = alert.processId
                          ? processById.get(alert.processId)
                          : undefined
                        const days = process
                          ? processDelayDays(process, today)
                          : null
                        return days === null ? '—' : t('days', { count: days })
                      },
                    },
                  ]}
                />
              ) : (
                <EmptyLine>{t('none')}</EmptyLine>
              ))}
          </Card>
        </div>
      </div>
      <div className={styles.sections}>
        {(['milestone', 'issue'] as const).map((kind) => (
          <Card
            key={kind}
            title={t(kind === 'milestone' ? 'milestones' : 'issues')}
            actions={
              kind === 'issue' &&
              session.data?.user &&
              !session.data.user.roles.includes('guest') ? (
                <Link to={`${base}/wbs?action=issue`}>{t('addIssue')}</Link>
              ) : undefined
            }
          >
            {kind === 'milestone' ? (
              milestoneRows.length ? (
                <DataTable
                  tableId="summary-2"
                  columns={columns}
                  rows={milestoneRows}
                  rowKey={(item) => item.id}
                />
              ) : (
                <EmptyLine>{t('noMilestones')}</EmptyLine>
              )
            ) : !issueRows.length ? (
              <EmptyLine>{t('noIssues')}</EmptyLine>
            ) : (
              <DataTable
                tableId="summary-3"
                rows={issueRows}
                rowKey={(item) => item.id}
                columns={[
                  {
                    key: 'name',
                    label: t('name'),
                    render: (item) => (
                      <Link
                        to={`${base}/wbs?selected=${encodeURIComponent(item.task.id)}&action=edit`}
                      >
                        {item.record?.title ||
                          item.task.names[locale] ||
                          item.task.names.ja}
                      </Link>
                    ),
                  },
                  {
                    key: 'kind',
                    label: t('category'),
                    render: (item) =>
                      item.record?.kind
                        ? t(`issueKind.${item.record.kind}`)
                        : t('issueKind.issue'),
                  },
                  {
                    key: 'dueDate',
                    label: t('dueDate'),
                    render: (item) => {
                      const date = item.record
                        ? item.record.dueDate
                        : item.task.endDate
                      return date ? display.formatDate(date) : '—'
                    },
                  },
                  {
                    key: 'status',
                    label: t('status'),
                    render: (item) =>
                      item.record ? (
                        t(`issueStatus.${item.record.status}`)
                      ) : (
                        <StatusBadge status={item.task.status} />
                      ),
                  },
                  {
                    key: 'response',
                    label: t('response'),
                    render: (item) => item.record?.response || '—',
                  },
                ]}
              />
            )}
          </Card>
        ))}
      </div>
      <Dialog
        title={t('configure')}
        open={configuration !== null}
        onClose={() => setConfiguration(null)}
        dirty={configurationDirty}
        footer={
          <>
            <Button
              disabled={savePreferences.isPending}
              disabledReason={t('common:disabledReasons.pending')}
              onClick={() => setConfiguration(null)}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="primary"
              pending={savePreferences.isPending}
              disabled={!configurationDirty}
              disabledReason={t('common:disabledReasons.unchanged')}
              onClick={async () => {
                if (!configuration || !configurationBase) return
                try {
                  await savePreferences.mutateAsync((latest) => ({
                    ...latest,
                    summaryMetrics:
                      JSON.stringify(configuration.summaryMetrics) !==
                      JSON.stringify(configurationBase.summaryMetrics)
                        ? configuration.summaryMetrics
                        : latest.summaryMetrics,
                    summaryAlerts:
                      JSON.stringify(configuration.summaryAlerts) !==
                      JSON.stringify(configurationBase.summaryAlerts)
                        ? configuration.summaryAlerts
                        : latest.summaryAlerts,
                  }))
                  setConfiguration(null)
                } catch {
                  /* Keep the selected settings available for retry. */
                }
              }}
            >
              {t('save')}
            </Button>
          </>
        }
      >
        {configuration && (
          <>
            <Card title={t('indicators')}>
              {metricOptions.map((metric) => (
                <CheckboxField
                  key={metric.id}
                  label={metric.names[locale] || metric.names.ja}
                  checked={configuration.summaryMetrics.includes(metric.id)}
                  onChange={(checked) =>
                    setConfiguration({
                      ...configuration,
                      summaryMetrics: checked
                        ? [...configuration.summaryMetrics, metric.id]
                        : configuration.summaryMetrics.filter(
                            (value) => value !== metric.id,
                          ),
                    })
                  }
                />
              ))}
            </Card>
            <Card title={t('warnings')}>
              {(
                ['delay', 'overload', 'dependency', 'missing-data'] as const
              ).map((type) => (
                <CheckboxField
                  key={type}
                  label={t(`alertTypes.${type}`)}
                  checked={configuration.summaryAlerts.includes(type)}
                  onChange={(checked) =>
                    setConfiguration({
                      ...configuration,
                      summaryAlerts: checked
                        ? [...configuration.summaryAlerts, type]
                        : configuration.summaryAlerts.filter(
                            (value) => value !== type,
                          ),
                    })
                  }
                />
              ))}
            </Card>
            {savePreferences.isError && <ErrorState />}
          </>
        )}
      </Dialog>
    </>
  )
}

function EmptyLine({ children }: { children: string }) {
  return <p className={styles.empty}>{children}</p>
}
