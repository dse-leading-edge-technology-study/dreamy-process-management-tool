import { ProcessIcon } from '../../features/processes/ProcessIcon'
import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import {
  useApi,
  useProcessIcons,
  useCollection,
  useCollectionPages,
  usePreferences,
  useSavePreferences,
  useSession,
  type Alert,
  type Preferences,
  type FieldDefinition,
  type Wbs,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import { toDateOnly } from '../../shared/lib/dateOnly'
import { currentSummaryAlerts } from '../../shared/lib/summaryAlerts'
import { processDelayDays } from '../../shared/lib/processDelay'
import { formatAttributeValue } from '../../features/attributes/format'
import { formatProgressNumber } from '../../features/processes/progressText'
import { getProcessDepths } from '../../features/processes/workspace'
import {
  Button,
  Card,
  CheckboxField,
  DataTable,
  Dialog,
  EmptyState,
  ErrorState,
  PageHeader,
  SelectField,
  StatusBadge,
} from '../../shared/ui'
import { PlanInspectionButton } from '../../features/plan-inspection/PlanInspection'
import { namespace } from './messages'
import styles from './summary.module.css'

type SummaryIssueRow = {
  id: string
  task: Wbs
  record?: NonNullable<Wbs['issueRecords']>[number]
}

const defaultLayout: NonNullable<Preferences['summaryLayout']> = {
  sections: [
    'orderInfo',
    'inquiryInfo',
    'processes',
    'indicators',
    'warnings',
    'attributes',
    'milestones',
    'issues',
  ],
  orderFields: ['customer', 'orderNumbers', 'status'],
  inquiryFields: [],
  processDepth: 1,
}
const processPageSize = 50
const processIndentStep = 16
const standardFields = [
  'code',
  'name',
  'description',
  'ownerId',
  'department',
  'customer',
  'startDate',
  'endDate',
  'status',
  'progress',
  'calendarId',
  'orderNumbers',
  'productionNumbers',
] as const
type StandardField = (typeof standardFields)[number]

function mergeSelection(base: string[], draft: string[], latest: string[]) {
  const removed = new Set(base.filter((value) => !draft.includes(value)))
  const added = draft.filter((value) => !base.includes(value))
  return [
    ...latest.filter((value) => !removed.has(value)),
    ...added.filter((value) => !latest.includes(value)),
  ]
}

function mergeLayout(
  base: NonNullable<Preferences['summaryLayout']>,
  draft: NonNullable<Preferences['summaryLayout']>,
  latest: NonNullable<Preferences['summaryLayout']>,
): NonNullable<Preferences['summaryLayout']> {
  return {
    sections: mergeSelection(base.sections, draft.sections, latest.sections),
    orderFields: mergeSelection(
      base.orderFields,
      draft.orderFields,
      latest.orderFields,
    ),
    inquiryFields: mergeSelection(
      base.inquiryFields,
      draft.inquiryFields,
      latest.inquiryFields,
    ),
    processDepth:
      draft.processDepth === base.processDepth
        ? latest.processDepth
        : draft.processDepth,
  }
}

export default function SummaryPage() {
  const { id } = useParams()
  const icons = useProcessIcons()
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
  const processes = useCollectionPages('processes', {
    projectId: id,
    limit: 1000,
  })
  const wbs = useCollection('wbs', { projectId: id, limit: 10000 })
  const alerts = useCollection('alerts', { projectId: id, limit: 10000 })
  const [configuration, setConfiguration] = useState<Preferences | null>(null)
  const [configurationBase, setConfigurationBase] =
    useState<Preferences | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [warningsCollapsed, setWarningsCollapsed] = useState(false)
  const processDepth = preferences.data?.summaryLayout?.processDepth ?? 1
  const [paging, setPaging] = useState({
    projectId: id,
    depth: processDepth,
    page: 0,
  })
  if (paging.projectId !== id || paging.depth !== processDepth)
    setPaging({ projectId: id, depth: processDepth, page: 0 })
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
      const metricValue = (id: string) => metric(id)?.value ?? null
      const file = await exportSummary(
        current.project,
        {
          processes: currentProcesses.items,
          wbs: currentWbs.items,
          alerts: currentSummaryAlerts(
            currentAlerts.items,
            currentProcesses.items,
            toDateOnly(new Date(current.calculatedAt), display.timeZone),
            current.delayResolution,
          ),
          delayed: metric('delayed')?.value ?? undefined,
          progress: metricValue('progress'),
          plannedEffort: metricValue('planned-effort'),
          missingEffortCount: metric('planned-effort')?.missingCount ?? 0,
          actualEffort: metricValue('actual-effort'),
          remainingEffort: metricValue('remaining-effort'),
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
    projectMetadata.isPending ||
    preferences.isPending ||
    processes.isPending ||
    wbs.isPending ||
    alerts.isPending
  const error =
    summary.isError ||
    projectMetadata.isError ||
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
          void projectMetadata.refetch()
          void preferences.refetch()
          void processes.refetch()
          void wbs.refetch()
          void alerts.refetch()
        }}
      />
    )
  const project = summary.data.project
  const metadata = projectMetadata.data!
  const layout = preferences.data.summaryLayout ?? defaultLayout
  const visible = (section: string) => layout.sections.includes(section)
  const fieldOptions = [
    ...metadata.fields.filter((field) =>
      standardFields.some((id) => id === field.id),
    ),
    ...(metadata.attributes ?? []).map((field) => ({
      ...field,
      id: `attribute:${field.id}`,
    })),
  ]
  const progress = summary.data.metrics.find(
    (metric) => metric.id === 'progress',
  )?.value
  const formatField = (field: FieldDefinition) => {
    if (field.id === 'progress')
      return progress == null
        ? '—'
        : `${formatProgressNumber(progress, display)}%`
    const attributeId = field.id.startsWith('attribute:')
      ? field.id.slice(10)
      : null
    const value = attributeId
      ? project.attributes?.[attributeId]
      : field.id === 'name'
        ? project.names[locale] || project.names.ja
        : project[field.id as StandardField]
    if (Array.isArray(value)) return value.join(', ') || '—'
    if (value == null || value === '') return '—'
    return formatAttributeValue(value, field, {
      locale,
      formatNumber: (number) => display.formatNumber(number),
      formatDate: (date) => display.formatDate(date),
      booleanLabel: (boolean) =>
        t(boolean ? 'booleanTrue' : 'booleanFalse', { ns: 'processes' }),
    })
  }
  const processRows = processes.data ?? []
  const depths = getProcessDepths(processRows)
  const maxDepth = Math.max(
    1,
    [...depths.values()].reduce((max, depth) => Math.max(max, depth + 1), 0),
  )
  const overviewProcesses = processRows.filter(
    (process) =>
      layout.processDepth === 0 ||
      (depths.get(process.id) ?? 0) < layout.processDepth,
  )
  const pageCount = Math.ceil(overviewProcesses.length / processPageSize)
  const currentPage = Math.min(paging.page, Math.max(0, pageCount - 1))
  const base = `/projects/${encodeURIComponent(project.id)}`
  const processById = new Map(
    (processes.data ?? []).map((process) => [process.id, process]),
  )
  const today = toDateOnly(new Date(), display.timeZone)
  const visibleWarnings = currentSummaryAlerts(
    alerts.data?.items ?? [],
    processes.data ?? [],
    today,
    summary.data.delayResolution,
  ).filter((alert) => preferences.data!.summaryAlerts.includes(alert.type))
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
        JSON.stringify(configurationBase.summaryAlerts) ||
      JSON.stringify(configuration.summaryLayout ?? defaultLayout) !==
        JSON.stringify(configurationBase.summaryLayout ?? defaultLayout))
  return (
    <>
      <PageHeader
        title={t('common:overview')}
        subtitle={`${project.names[locale] || project.names.ja} · ${project.code}`}
        actions={
          <>
            <PlanInspectionButton projectId={project.id} />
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
      <div className={styles.sections}>
        {(['orderInfo', 'inquiryInfo'] as const)
          .filter(visible)
          .map((section) => {
            const selectedFields = fieldOptions.filter((field) =>
              layout[
                section === 'orderInfo' ? 'orderFields' : 'inquiryFields'
              ].includes(field.id),
            )
            return (
              <Card key={section} title={t(section)}>
                {selectedFields.length ? (
                  <dl className={styles.attributes}>
                    {selectedFields.map((field) => (
                      <div key={field.id}>
                        <dt>
                          {field.names[locale] || field.names.ja}
                          {field.id === 'progress' &&
                            project.progressDisplay?.source === 'manual' &&
                            ' (' + t('manual', { ns: 'projects' }) + ')'}
                        </dt>
                        <dd>
                          {formatField(field)}
                          {field.unit && formatField(field) !== '—' && (
                            <small> {field.unit}</small>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <EmptyLine>
                    {t('noFieldsSelected', { configure: t('configure') })}
                  </EmptyLine>
                )}
              </Card>
            )
          })}
      </div>
      {visible('processes') && (
        <Card title={t('processes')}>
          {overviewProcesses.length ? (
            <>
              <DataTable
                tableId="summary-processes"
                caption={t('processes')}
                captionVisuallyHidden
                rows={overviewProcesses.slice(
                  currentPage * processPageSize,
                  (currentPage + 1) * processPageSize,
                )}
                rowKey={(process) => process.id}
                columns={[
                  {
                    key: 'name',
                    label: t('process'),
                    kind: 'name',
                    minWidth:
                      (Math.min(layout.processDepth || maxDepth, maxDepth) -
                        1) *
                        processIndentStep +
                      84,
                    render: (process) => {
                      const depth = depths.get(process.id) ?? 0
                      const processName =
                        process.names[locale] || process.names.ja
                      return (
                        <span className={styles.processName}>
                          <span
                            className={styles.processIndent}
                            aria-hidden="true"
                            style={{
                              width: depth * processIndentStep,
                              flexShrink: 0,
                            }}
                          />
                          <ProcessIcon process={process} catalog={icons.data} />
                          <Link
                            to={`${base}/processes/${encodeURIComponent(process.id)}`}
                          >
                            {processName}
                          </Link>
                        </span>
                      )
                    },
                  },
                  {
                    key: 'start',
                    label: t('plannedStart'),
                    kind: 'date',
                    render: (process) => display.formatDate(process.startDate),
                  },
                  {
                    key: 'end',
                    label: t('plannedEnd'),
                    kind: 'date',
                    render: (process) => display.formatDate(process.endDate),
                  },
                  {
                    key: 'actualStart',
                    label: t('actualStart'),
                    kind: 'date',
                    render: (process) =>
                      process.actualStartDate
                        ? display.formatDate(process.actualStartDate)
                        : '—',
                  },
                  {
                    key: 'actualEnd',
                    label: t('actualEnd'),
                    kind: 'date',
                    render: (process) =>
                      process.actualEndDate
                        ? display.formatDate(process.actualEndDate)
                        : '—',
                  },
                  {
                    key: 'progress',
                    label: t('progress'),
                    kind: 'number',
                    render: (process) =>
                      process.progressUnset
                        ? '—'
                        : `${formatProgressNumber(process.progress, display)}%`,
                  },
                  {
                    key: 'delay',
                    label: t('delayDays'),
                    kind: 'number',
                    render: (process) => {
                      const days = processDelayDays(process, today)
                      return days === null ? '—' : t('days', { count: days })
                    },
                  },
                ]}
              />
              {pageCount > 1 && (
                <nav
                  className={styles.pagination}
                  aria-label={t('processPagination')}
                >
                  <Button
                    disabled={currentPage === 0}
                    disabledReason={t('firstPage')}
                    onClick={() =>
                      setPaging({
                        projectId: id,
                        depth: processDepth,
                        page: currentPage - 1,
                      })
                    }
                  >
                    {t('previousPage')}
                  </Button>
                  <span aria-live="polite">
                    {t('pageNumber', {
                      page: currentPage + 1,
                      total: pageCount,
                    })}
                  </span>
                  <Button
                    disabled={currentPage >= pageCount - 1}
                    disabledReason={t('lastPage')}
                    onClick={() =>
                      setPaging({
                        projectId: id,
                        depth: processDepth,
                        page: currentPage + 1,
                      })
                    }
                  >
                    {t('nextPage')}
                  </Button>
                </nav>
              )}
            </>
          ) : (
            <EmptyLine>{t('noProcesses')}</EmptyLine>
          )}
        </Card>
      )}
      <div className={styles.overview}>
        <div className={styles.overviewGrid}>
          <div className={styles.overviewSide}>
            {visible('indicators') && (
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
                        <dd
                          title={
                            metric.id === 'progress' && metric.value === null
                              ? t(
                                  project.progressDisplay?.reason ===
                                    'no-processes'
                                    ? 'noProcesses'
                                    : 'progressUnavailable',
                                  { ns: 'projects' },
                                )
                              : undefined
                          }
                        >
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
                              {t('missingEffort', {
                                count: metric.missingCount,
                              })}
                            </small>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </Card>
            )}
            {visible('attributes') && projectAttributes.length > 0 && (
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
          {visible('warnings') && (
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
                            <>
                              {process && (
                                <ProcessIcon
                                  process={process}
                                  catalog={icons.data}
                                />
                              )}
                              <Link to={alertLink(alert)}>
                                {process
                                  ? `${process.code} ${process.names[locale] || process.names.ja}`
                                  : alert.processId}
                              </Link>
                            </>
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
                          return days === null
                            ? '—'
                            : t('days', { count: days })
                        },
                      },
                    ]}
                  />
                ) : (
                  <EmptyLine>{t('none')}</EmptyLine>
                ))}
            </Card>
          )}
        </div>
      </div>
      <div className={styles.sections}>
        {(['milestone', 'issue'] as const)
          .filter((kind) =>
            visible(kind === 'milestone' ? 'milestones' : 'issues'),
          )
          .map((kind) => (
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
        pending={savePreferences.isPending}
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
              disabled={!configurationDirty || savePreferences.isPending}
              disabledReason={t(
                savePreferences.isPending
                  ? 'common:disabledReasons.pending'
                  : 'common:disabledReasons.unchanged',
              )}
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
                    summaryLayout: mergeLayout(
                      configurationBase.summaryLayout ?? defaultLayout,
                      configuration.summaryLayout ?? defaultLayout,
                      latest.summaryLayout ?? defaultLayout,
                    ),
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
            <Card title={t('configure')}>
              {defaultLayout.sections.map((section) => (
                <CheckboxField
                  key={section}
                  disabled={savePreferences.isPending}
                  label={t('sectionVisible', { section: t(section) })}
                  checked={(
                    configuration.summaryLayout ?? defaultLayout
                  ).sections.includes(section)}
                  onChange={(checked) =>
                    setConfiguration({
                      ...configuration,
                      summaryLayout: {
                        ...(configuration.summaryLayout ?? defaultLayout),
                        sections: checked
                          ? [
                              ...(configuration.summaryLayout ?? defaultLayout)
                                .sections,
                              section,
                            ]
                          : (
                              configuration.summaryLayout ?? defaultLayout
                            ).sections.filter((value) => value !== section),
                      },
                    })
                  }
                />
              ))}
              <SelectField
                native
                disabled={savePreferences.isPending}
                label={t('processDepth')}
                value={String(
                  (configuration.summaryLayout ?? defaultLayout).processDepth,
                )}
                onChange={(value) =>
                  setConfiguration({
                    ...configuration,
                    summaryLayout: {
                      ...(configuration.summaryLayout ?? defaultLayout),
                      processDepth: Number(value),
                    },
                  })
                }
                options={Array.from(
                  {
                    length: Math.max(
                      maxDepth,
                      (configuration.summaryLayout ?? defaultLayout)
                        .processDepth,
                    ),
                  },
                  (_, index) => ({
                    value: String(index + 1),
                    label: t('depthLevel', { count: index + 1 }),
                  }),
                ).concat([{ value: '0', label: t('allLevels') }])}
              />
            </Card>
            {(['orderInfo', 'inquiryInfo'] as const).map((section) => {
              const key =
                section === 'orderInfo' ? 'orderFields' : 'inquiryFields'
              const selected = (configuration.summaryLayout ?? defaultLayout)[
                key
              ]
              return (
                <Card key={section} title={t(section)}>
                  {fieldOptions.map((field) => (
                    <CheckboxField
                      key={field.id}
                      disabled={savePreferences.isPending}
                      label={`${field.names[locale] || field.names.ja}${
                        field.id.startsWith('attribute:')
                          ? t('attributeSuffix')
                          : ''
                      }`}
                      aria-label={t('fieldChoice', {
                        section: t(section),
                        field: `${field.names[locale] || field.names.ja}${
                          field.id.startsWith('attribute:')
                            ? t('attributeSuffix')
                            : ''
                        }`,
                      })}
                      checked={selected.includes(field.id)}
                      onChange={(checked) =>
                        setConfiguration({
                          ...configuration,
                          summaryLayout: {
                            ...(configuration.summaryLayout ?? defaultLayout),
                            [key]: checked
                              ? [...selected, field.id]
                              : selected.filter((value) => value !== field.id),
                          },
                        })
                      }
                    />
                  ))}
                </Card>
              )
            })}
            <Card title={t('indicators')}>
              {metricOptions.map((metric) => (
                <CheckboxField
                  key={metric.id}
                  disabled={savePreferences.isPending}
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
                  disabled={savePreferences.isPending}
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
