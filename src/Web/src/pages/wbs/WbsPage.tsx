import { ProcessIcon } from '../../features/processes/ProcessIcon'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  formatProgressNumber,
  processProgressText,
} from '../../features/processes/progressText'
import {
  useApi,
  useProcessIcons,
  useCollection,
  useCollectionPages,
  useEntity,
  useSession,
  type Wbs,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTimelineNavigation } from '../../shared/hooks/useTimelineNavigation'
import { addDays, toDateOnly } from '../../shared/lib/dateOnly'
import {
  Button,
  Card,
  DataTable,
  Dialog,
  ErrorState,
  Field,
  FilterBar,
  ListPageHeader,
  SelectField,
  StatusBadge,
  Timeline,
} from '../../shared/ui'
import { hierarchyRows, timelineForWbs } from '../../features/wbs/planning'
import { RecoveryMenu } from '../../features/recovery/RecoveryMenu'
import { WbsEditor } from '../../features/wbs/WbsEditor'
import styles from './wbs.module.css'

export default function WbsPage() {
  const { id = '' } = useParams()
  const icons = useProcessIcons()
  const api = useApi(),
    navigate = useNavigate()
  const { t, i18n } = useTranslation('wbs')
  const display = useDisplayPreferences()
  const [search, setSearch] = useState('')
  const [params] = useSearchParams()
  const querySelection = params.get('selected') ?? ''
  const query = params.toString()
  const [selection, setSelection] = useState<{ query: string; ids: string[] }>({
    query: querySelection,
    ids: querySelection ? [querySelection] : [],
  })
  const selectedIds =
    selection.query === querySelection
      ? selection.ids
      : querySelection
        ? [querySelection]
        : []
  const setSelectedIds = (ids: string[]) =>
    setSelection({ query: querySelection, ids })
  const [dismissedQuery, setDismissedQuery] = useState<string | null>(null)
  const [editor, setEditor] = useState<{
    task: Wbs | null
    evidence: boolean
    startWithIssue?: boolean
  } | null>(null)
  const [related, setRelated] = useState(false)
  const [hierarchy, setHierarchy] = useState(false)
  const [scale, setScale] = useState<'day' | 'week' | 'month'>('day')
  const tasks = useCollectionPages('wbs', { projectId: id })
  const processes = useCollectionPages('processes', { projectId: id })
  const documents = useCollection('jobs', {
    projectId: id,
    conditions: [{ field: 'kind', operator: 'eq', value: 'attachment' }],
  })
  const project = useEntity('projects', id)
  const metadata = useQuery({
    queryKey: ['workspace', 'wbs-metadata', id],
    queryFn: () => api.getWbsMetadata(id),
  })
  const session = useSession()
  const selected = tasks.data?.find((task) => task.id === selectedIds[0])
  const action = params.get('action')
  const issueLinkOpen =
    (action === 'issue' || (action === 'edit' && Boolean(selected))) &&
    dismissedQuery !== query &&
    Boolean(tasks.data) &&
    (!querySelection || Boolean(selected))
  const allRows = hierarchyRows(tasks.data ?? [])
  const rows = allRows.filter((task) =>
    `${task.code} ${task.name}`
      .toLocaleLowerCase()
      .includes(search.toLocaleLowerCase()),
  )
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const timeline = timelineForWbs(
    rows.map((task) => ({ ...task, name: task.names[language] || task.name })),
  )
  const today = toDateOnly(new Date(), display.timeZone)
  const [includeToday, setIncludeToday] = useState<string>()
  // A task may extend beyond the project dates. Keep its bar reachable too.
  let startDate = project.data?.startDate ?? today
  let endDate = project.data?.endDate ?? today
  for (const task of allRows) {
    if (task.startDate && task.startDate < startDate) startDate = task.startDate
    if (task.endDate && task.endDate > endDate) endDate = task.endDate
  }
  if (includeToday === id) {
    if (today < startDate) startDate = addDays(today, -7)
    if (today > endDate) endDate = addDays(today, 7)
  }
  const { navigation, showToday } = useTimelineNavigation({
    screen: 'wbs',
    userId: session.data?.user?.id,
    projectId: id,
    project: project.data,
    rows,
    today,
    preference: display.preferences?.ganttOpening,
    period: { startDate, endDate },
    ready:
      !!project.data && tasks.isSuccess && !display.isPending && !!session.data,
  })
  const canEdit = Boolean(
    session.data?.user && !session.data.user.roles.includes('guest'),
  )
  const activeEditor = canEdit
    ? (editor ??
      (issueLinkOpen
        ? {
            task: selected ?? null,
            evidence: Boolean(selected),
            startWithIssue: action === 'issue',
          }
        : null))
    : null
  const manualProgress = (task: Wbs) =>
    (task.progressPolicy ?? metadata.data?.defaults.progressPolicy) ===
      'manual' &&
    !(metadata.data?.mode === 'same' && task.processIds.length > 0)
  const date = (value: string | null) =>
    value ? display.formatDate(value) : t('unscheduled')
  return (
    <div className={styles.page}>
      <ListPageHeader
        title={t('title')}
        primaryAction={
          <Button
            variant="primary"
            disabled={!metadata.data || !canEdit}
            disabledReason={t(
              `common:disabledReasons.${!canEdit ? 'permission' : 'loading'}`,
            )}
            onClick={() => setEditor({ task: null, evidence: false })}
          >
            {t('add')}
          </Button>
        }
        actions={
          <>
            <Button
              disabled={!selected || !canEdit}
              disabledReason={t(
                `common:disabledReasons.${!selected ? 'task' : 'permission'}`,
              )}
              onClick={() => setEditor({ task: selected!, evidence: false })}
            >
              {t('edit')}
            </Button>
            <Button
              disabled={!selected || !canEdit}
              disabledReason={t(
                `common:disabledReasons.${!selected ? 'task' : 'permission'}`,
              )}
              onClick={() => setEditor({ task: selected!, evidence: true })}
            >
              {t('evidence')}
            </Button>
            <Button onClick={() => setHierarchy(true)}>{t('hierarchy')}</Button>
            <Button
              disabled={!selected || !canEdit}
              disabledReason={t(
                `common:disabledReasons.${!selected ? 'task' : 'permission'}`,
              )}
              onClick={() =>
                navigate(
                  `/projects/${id}/processes/new?wbsId=${encodeURIComponent(selected!.id)}`,
                )
              }
            >
              {t('convert')}
            </Button>
            <Button
              disabled={!selected}
              disabledReason={t('common:disabledReasons.task')}
              onClick={() => setRelated(true)}
            >
              {t('related')}
            </Button>
            <RecoveryMenu
              key={id}
              resource="wbs"
              projectId={id}
              editable={
                canEdit &&
                Boolean(
                  session.data?.user?.roles.some(
                    (role) => role === 'employee' || role === 'admin',
                  ),
                )
              }
              selected={
                selectedIds.length === 1
                  ? rows.find((row) => row.id === selectedIds[0])
                  : undefined
              }
              clearSelection={() => setSelectedIds([])}
            />
          </>
        }
        filters={
          <FilterBar active={Boolean(search)} onClear={() => setSearch('')}>
            <Field
              label={t('search')}
              value={search}
              onChange={setSearch}
              type="search"
            />
            <SelectField
              label={t('scale')}
              value={scale}
              onChange={(value) => setScale(value as typeof scale)}
              options={(['day', 'week', 'month'] as const).map((value) => ({
                value,
                label: t(value),
              }))}
            />
            <Button
              onClick={() => {
                setIncludeToday(id)
                showToday()
              }}
              disabled={!project.data || !tasks.isSuccess}
              disabledReason={t('common:disabledReasons.loading')}
            >
              {t('today')}
            </Button>
          </FilterBar>
        }
      />
      {(tasks.isPending || project.isPending || metadata.isPending) && (
        <p role="status">{t('loading')}</p>
      )}
      {(tasks.isError || project.isError || metadata.isError) && (
        <ErrorState
          onRetry={() => {
            void tasks.refetch()
            void project.refetch()
            void metadata.refetch()
          }}
        />
      )}
      {tasks.data && (
        <Card className={`${styles.pane} ${styles.tasks}`}>
          <DataTable
            tableId="wbs-1"
            fill
            rowHeight={display.rowHeight}
            rows={rows}
            rowKey={(task) => task.id}
            rowLabel={(task) =>
              `${task.code} ${task.names[language] || task.name}`
            }
            selectedIds={selectedIds}
            onSelectionChange={(ids) => setSelectedIds(ids.map(String))}
            onRowClick={(task) => setSelectedIds([task.id])}
            columns={[
              {
                key: 'code',
                label: t('code'),
                kind: 'code',
                render: (task) => (
                  <span style={{ paddingInlineStart: task.depth * 16 }}>
                    {task.code}
                  </span>
                ),
              },
              {
                key: 'name',
                label: t('name'),
                kind: 'name',
                render: (task) => task.names[language] || task.name,
              },
              {
                key: 'kind',
                label: t('kind'),
                kind: 'status',
                render: (task) => t(task.kind),
              },
              {
                key: 'startDate',
                label: t('startDate'),
                kind: 'date',
                width: 112,
                whiteSpace: 'nowrap',
                render: (task) => date(task.startDate),
              },
              {
                key: 'endDate',
                label: t('endDate'),
                kind: 'date',
                width: 112,
                whiteSpace: 'nowrap',
                render: (task) => date(task.endDate),
              },
              {
                key: 'assigneeIds',
                label: t('assignees'),
                render: (task) =>
                  task.assigneeIds
                    .map(
                      (assigneeId) =>
                        metadata.data?.assignees.find(
                          (user) => user.id === assigneeId,
                        )?.name ?? assigneeId,
                    )
                    .join(', '),
              },
              {
                key: 'progress',
                label: t('progress'),
                kind: 'number',
                minWidth: language === 'en' ? 172 : 120,
                render: (task) => (
                  <span className={styles.progress}>
                    {manualProgress(task) && (
                      <span className={styles.manual}>{t('manual')}</span>
                    )}
                    <span>
                      {task.progress === null
                        ? t('missing')
                        : formatProgressNumber(task.progress, display)}
                    </span>
                  </span>
                ),
              },
              {
                key: 'remainingEffort',
                label: t('remaining'),
                kind: 'number',
                render: (task) =>
                  task.remainingEffort == null
                    ? t('missing')
                    : display.formatNumber(task.remainingEffort),
              },
              {
                key: 'dependencies',
                label: t('predecessors'),
                render: (task) =>
                  (task.dependencies ?? [])
                    .map(
                      (dependencyId) =>
                        allRows.find((row) => row.id === dependencyId)?.code ??
                        dependencyId,
                    )
                    .join(', '),
              },
              {
                key: 'deliverables',
                label: t('deliverables'),
                render: (task) => (task.deliverables ?? []).join(', '),
              },
              {
                key: 'warnings',
                label: t('warning'),
                render: (task) => (
                  <ul>
                    {task.warnings?.map((warning, index) => (
                      <li key={`${warning.code}:${index}`}>
                        {warning.processId &&
                        processes.data?.some(
                          (process) => process.id === warning.processId,
                        ) ? (
                          <Link
                            to={`/projects/${id}/processes/${warning.processId}`}
                          >
                            {warning.names[language]}
                          </Link>
                        ) : (
                          <StatusBadge
                            status="warning"
                            label={warning.names[language]}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                ),
              },
              {
                key: 'status',
                label: t('status'),
                render: (task) => (
                  <StatusBadge status={task.status} label={t(task.status)} />
                ),
              },
            ]}
          />
        </Card>
      )}
      {project.data && (
        <Card className={styles.pane}>
          <Timeline
            {...timeline}
            fill
            rowHeight={display.rowHeight}
            locale={display.locale}
            dateFormat={display.dateFormat}
            weekStartsOn={display.weekStartsOn}
            density={display.density}
            start={startDate}
            end={endDate}
            navigation={navigation}
            scale={scale}
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onRowClick={(row) => setSelectedIds([row.id])}
          />
        </Card>
      )}
      {selected?.issueRecords && selected.issueRecords.length > 0 && (
        <Card className={styles.issues} title={t('issues')}>
          <DataTable
            tableId="wbs-2"
            rows={selected.issueRecords}
            rowKey={(record) => record.id}
            columns={[
              { key: 'title', label: t('issueTitle') },
              {
                key: 'kind',
                label: t('issueKind'),
                render: (record) =>
                  record.kind ? t(`issueKinds.${record.kind}`) : t('missing'),
              },
              {
                key: 'dueDate',
                label: t('dueDate'),
                render: (record) =>
                  record.dueDate
                    ? display.formatDate(record.dueDate)
                    : t('missing'),
              },
              {
                key: 'status',
                label: t('issueStatus'),
                render: (record) => (
                  <StatusBadge
                    status={record.status}
                    label={t(`issueStates.${record.status}`)}
                  />
                ),
              },
              {
                key: 'responsibleId',
                label: t('responsible'),
                render: (record) =>
                  metadata.data?.assignees.find(
                    (user) => user.id === record.responsibleId,
                  )?.name ?? t('missing'),
              },
              { key: 'response', label: t('response') },
              {
                key: 'documentIds',
                label: t('documents'),
                render: (record) => (
                  <ul>
                    {documents.data?.items
                      .filter((document) =>
                        record.documentIds?.includes(document.id),
                      )
                      .map((document) => (
                        <li key={document.id}>
                          <Link
                            to={`/jobs?jobId=${encodeURIComponent(document.id)}&projectId=${encodeURIComponent(id)}`}
                          >
                            {document.name}
                          </Link>
                        </li>
                      ))}
                  </ul>
                ),
              },
              {
                key: 'relatedProcessIds',
                label: t('issueProcesses'),
                render: (record) => (
                  <ul>
                    {processes.data
                      ?.filter((process) =>
                        record.relatedProcessIds?.includes(process.id),
                      )
                      .map((process) => (
                        <li key={process.id}>
                          <ProcessIcon process={process} catalog={icons.data} />
                          <Link to={`/projects/${id}/processes/${process.id}`}>
                            {process.names[language] || process.name}
                          </Link>
                        </li>
                      ))}
                  </ul>
                ),
              },
            ]}
          />
          {documents.isError && (
            <ErrorState onRetry={() => void documents.refetch()} />
          )}
          {processes.isError && (
            <ErrorState onRetry={() => void processes.refetch()} />
          )}
        </Card>
      )}
      {activeEditor && metadata.data && (
        <WbsEditor
          key={`${activeEditor.task?.id ?? 'new'}:${Boolean(activeEditor.startWithIssue)}`}
          task={activeEditor.task}
          projectId={id}
          tasks={tasks.data ?? []}
          metadata={metadata.data}
          evidenceOnly={activeEditor.evidence}
          startWithIssue={activeEditor.startWithIssue}
          onClose={() => {
            setEditor(null)
            setDismissedQuery(query)
          }}
        />
      )}
      <Dialog
        title={t('hierarchy')}
        open={hierarchy}
        onClose={() => setHierarchy(false)}
      >
        <DataTable
          tableId="wbs-3"
          rows={allRows}
          rowKey={(task) => task.id}
          columns={[
            { key: 'code', label: t('code') },
            {
              key: 'name',
              label: t('name'),
              render: (task) => (
                <span style={{ paddingInlineStart: task.depth * 16 }}>
                  {task.names[language] || task.name}
                </span>
              ),
            },
            {
              key: 'numberingPolicy',
              label: t('numbering'),
              render: (task) =>
                t(
                  task.numberingPolicy ??
                    metadata.data?.defaults.numberingPolicy ??
                    'missing',
                ),
            },
            {
              key: 'progressPolicy',
              label: t('progressPolicy'),
              render: (task) =>
                t(
                  task.progressPolicy ??
                    metadata.data?.defaults.progressPolicy ??
                    'missing',
                ),
            },
          ]}
        />
      </Dialog>
      <Dialog
        title={t('related')}
        open={related && Boolean(selected)}
        onClose={() => setRelated(false)}
        footer={
          selected && (
            <Button
              variant="primary"
              disabled={!canEdit || !metadata.data}
              disabledReason={t(
                `common:disabledReasons.${!canEdit ? 'permission' : 'loading'}`,
              )}
              onClick={() => {
                setRelated(false)
                setEditor({ task: selected, evidence: false })
              }}
            >
              {t('edit')}
            </Button>
          )
        }
      >
        {selected && (
          <>
            <p className={styles.relatedTask}>
              <strong>
                {selected.code} {selected.names[language] || selected.name}
              </strong>
              <StatusBadge
                status={selected.status}
                label={t(selected.status)}
              />
              {selected.progress === null
                ? t('missing')
                : `${formatProgressNumber(selected.progress, display)}%`}
            </p>
            {manualProgress(selected) && (
              <p>{t(canEdit ? 'manualHint' : 'manualReadOnly')}</p>
            )}
          </>
        )}
        {processes.isError ? (
          <ErrorState onRetry={() => void processes.refetch()} />
        ) : processes.isPending ? (
          <p role="status">{t('loading')}</p>
        ) : (
          <DataTable
            tableId="wbs-4"
            rows={processes.data.filter(
              (process) =>
                selected?.processIds.includes(process.id) ||
                process.wbsId === selected?.id,
            )}
            rowKey={(process) => process.id}
            onRowClick={(process) =>
              navigate(`/projects/${id}/processes/${process.id}`)
            }
            columns={[
              {
                key: 'code',
                label: t('processCode'),
                kind: 'code',
                width: 128,
                render: (process) => process.code || t('common:processDetail'),
              },
              {
                key: 'name',
                label: t('processName'),
                kind: 'name',
                grow: true,
                width: 148,
                prefix: (process) => (
                  <ProcessIcon process={process} catalog={icons.data} />
                ),
                render: (process) => process.names[language] || process.name,
              },
              {
                key: 'status',
                label: t('status'),
                kind: 'status',
                width: 136,
                render: (process) => (
                  <StatusBadge
                    status={process.status}
                    label={t(
                      process.status === 'not-started'
                        ? 'open'
                        : process.status,
                    )}
                  />
                ),
              },
              {
                key: 'progress',
                label: t('processProgress'),
                kind: 'number',
                width: 104,
                render: (process) => processProgressText(process, display),
              },
            ]}
          />
        )}
      </Dialog>
    </div>
  )
}
