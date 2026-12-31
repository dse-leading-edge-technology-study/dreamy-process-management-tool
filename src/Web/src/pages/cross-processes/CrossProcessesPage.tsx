import { ProcessIcon } from '../../features/processes/ProcessIcon'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { collectAll } from '../../features/jobs/collectAll'
import { processProgressText } from '../../features/processes/progressText'
import {
  useApi,
  useProcessIcons,
  useCollectionPages,
  type Process,
} from '../../shared/api'
import { useDisplayPreferences } from '../../shared/hooks'
import { registerNamespace, useTranslation } from '../../shared/i18n'
import { toDateOnly, addDays } from '../../shared/lib/dateOnly'
import {
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  FilterBar,
  ListPageHeader,
  SelectField,
  Timeline,
  sortTableRows,
  type TableSort,
  type Column,
} from '../../shared/ui'
import { filterCrossProcesses } from './model'
import styles from './cross-processes.module.css'

registerNamespace('crossProcesses', {
  ja: {
    title: '工程種別で見る',
    type: '工程種別',
    choose: '選択してください',
    status: '案件状態',
    all: 'すべて',
    from: '期間開始',
    to: '期間終了',
    invalid: '終了日は開始日以降にしてください',
    empty: '該当する工程がありません',
    chooseType: '工程種別を選択してください',
    loading: '読み込み中',
    list: '工程一覧',
    gantt: 'ガント',
    project: '案件名',
    code: '案件番号',
    name: '工程名',
    start: '予定開始',
    end: '予定完了',
    actualStart: '実績開始',
    actualEnd: '実績完了',
    progress: '進捗',
    assignees: '担当者',
    resources: '資源',
    statuses: {
      inquiry: '引き合い',
      ordered: '受注',
      active: '進行中',
      completed: '完了',
    },
  },
  en: {
    title: 'Processes across projects',
    type: 'Process type',
    choose: 'Choose a type',
    status: 'Project status',
    all: 'All',
    from: 'Period start',
    to: 'Period end',
    invalid: 'End date must not precede start date',
    empty: 'No matching processes',
    chooseType: 'Choose a process type',
    loading: 'Loading',
    list: 'Process list',
    gantt: 'Gantt',
    project: 'Project',
    code: 'Project number',
    name: 'Process',
    start: 'Planned start',
    end: 'Planned end',
    actualStart: 'Actual start',
    actualEnd: 'Actual end',
    progress: 'Progress',
    assignees: 'Assignees',
    resources: 'Resources',
    statuses: {
      inquiry: 'Inquiry',
      ordered: 'Ordered',
      active: 'Active',
      completed: 'Completed',
    },
  },
})

export default function CrossProcessesPage() {
  const { t, i18n } = useTranslation('crossProcesses')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const icons = useProcessIcons()
  const api = useApi()
  const navigate = useNavigate()
  const display = useDisplayPreferences()
  const [sortOverride, setSort] = useState<TableSort>()
  const defaultSort = display.preferences?.processSort
  const sort: TableSort | undefined =
    sortOverride ??
    (defaultSort && defaultSort !== 'hierarchy'
      ? { key: defaultSort, direction: 'ascending' }
      : undefined)
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [invalidFrom, setInvalidFrom] = useState(false)
  const [invalidTo, setInvalidTo] = useState(false)
  const [filterRevision, setFilterRevision] = useState(0)
  const projects = useCollectionPages('projects', { limit: 1000 })
  const resources = useCollectionPages('resources', { limit: 1000 })
  const firstProject = projects.data?.[0]?.id
  const metadata = useQuery({
    queryKey: ['workspace', 'process-metadata', firstProject],
    queryFn: () => api.getProcessMetadata(firstProject!),
    enabled: Boolean(firstProject),
  })
  const invalid = invalidFrom || invalidTo || Boolean(from && to && from > to)
  const processes = useQuery({
    queryKey: ['workspace', 'cross-processes', type, from, to],
    queryFn: ({ signal }) =>
      collectAll(
        api,
        'processes',
        {
          startDate: from || undefined,
          endDate: to || undefined,
          conditions: [
            { field: 'typeId', operator: 'eq', value: type },
            { field: 'typeCode', operator: 'eq', value: type },
          ],
          conjunction: 'or',
        },
        signal,
      ),
    enabled: Boolean(type) && !invalid,
  })
  const projectMap = new Map(
    (projects.data ?? []).map((project) => [project.id, project]),
  )
  const resourceMap = new Map(
    (resources.data ?? []).map((resource) => [
      resource.id,
      resource.names[locale] || resource.names.ja,
    ]),
  )
  const assigneeMap = new Map(
    (metadata.data?.assignees ?? []).map((person) => [
      person.id,
      person.names[locale] || person.names.ja,
    ]),
  )
  const filtered = invalid
    ? []
    : filterCrossProcesses(
        processes.data?.items ?? [],
        projects.data ?? [],
        type,
        status,
        from,
        to,
      )
  const date = (value: string | null) =>
    value ? display.formatDate(value) : '—'
  const detailPath = (row: Process) =>
    `/projects/${encodeURIComponent(row.projectId)}/processes/${encodeURIComponent(row.id)}`
  const projectName = (row: Process) =>
    projectMap.get(row.projectId)?.names[locale] ||
    projectMap.get(row.projectId)?.names.ja
  const projectCode = (row: Process) => projectMap.get(row.projectId)?.code
  const assignees = (row: Process) =>
    row.assigneeIds
      .map((id) => assigneeMap.get(id) ?? resourceMap.get(id) ?? id)
      .join(', ') || '—'
  const resourceNames = (row: Process) =>
    row.resourceIds.map((id) => resourceMap.get(id) ?? id).join(', ') || '—'
  const columns: Column<Process>[] = [
    {
      sortable: true,
      key: 'project',
      label: t('project'),
      kind: 'name',
      sortValue: projectName,
      render: projectName,
    },
    {
      sortable: true,
      key: 'projectCode',
      label: t('code'),
      kind: 'code',
      sortValue: projectCode,
      render: projectCode,
    },
    {
      sortable: true,
      key: 'name',
      label: t('name'),
      kind: 'name',
      sortValue: (row) => row.names[locale] || row.names.ja,
      prefix: (row) => <ProcessIcon process={row} catalog={icons.data} />,
      render: (row) => (
        <Link to={detailPath(row)}>{row.names[locale] || row.names.ja}</Link>
      ),
    },
    {
      sortable: true,
      key: 'startDate',
      label: t('start'),
      kind: 'date',
      render: (row) => date(row.startDate),
    },
    {
      sortable: true,
      key: 'endDate',
      label: t('end'),
      kind: 'date',
      render: (row) => date(row.endDate),
    },
    {
      sortable: true,
      key: 'actualStartDate',
      label: t('actualStart'),
      kind: 'date',
      render: (row) => date(row.actualStartDate),
    },
    {
      sortable: true,
      key: 'actualEndDate',
      label: t('actualEnd'),
      kind: 'date',
      render: (row) => date(row.actualEndDate),
    },
    {
      sortable: true,
      key: 'progress',
      label: t('progress'),
      kind: 'number',
      sortValue: (row) => (row.progressUnset ? null : row.progress),
      render: (row) => processProgressText(row, display),
    },
    {
      sortable: true,
      key: 'assignees',
      label: t('assignees'),
      kind: 'name',
      sortValue: assignees,
      render: assignees,
    },
    {
      sortable: true,
      key: 'resources',
      label: t('resources'),
      kind: 'name',
      sortValue: resourceNames,
      render: resourceNames,
    },
  ]
  const rows = sortTableRows(filtered, columns, sort)
  const today = toDateOnly(new Date(), display.timeZone)
  const start =
    from ||
    rows.reduce(
      (min, row) => (row.startDate < min ? row.startDate : min),
      rows[0]?.startDate ?? today,
    )
  const end =
    to ||
    rows.reduce(
      (max, row) => (row.endDate > max ? row.endDate : max),
      rows[0]?.endDate ?? addDays(today, 30),
    )
  const retry = () => {
    void icons.refetch()
    void projects.refetch()
    void resources.refetch()
    if (firstProject) void metadata.refetch()
    if (type) void processes.refetch()
  }
  const failed =
    projects.isError ||
    resources.isError ||
    metadata.isError ||
    processes.isError
  const loading =
    projects.isPending ||
    resources.isPending ||
    (Boolean(firstProject) && metadata.isPending) ||
    (Boolean(type) && !invalid && processes.isPending)
  return (
    <>
      <ListPageHeader
        title={t('title')}
        onRefresh={retry}
        filters={
          <FilterBar
            className={styles.filters}
            active={Boolean(
              type || status || from || to || invalidFrom || invalidTo,
            )}
            onClear={() => {
              setSort(undefined)
              setType('')
              setStatus('')
              setFrom('')
              setTo('')
              setInvalidFrom(false)
              setInvalidTo(false)
              setFilterRevision((value) => value + 1)
            }}
          >
            <SelectField
              native
              label={t('type')}
              value={type}
              onChange={setType}
              options={[
                { value: '', label: t('choose') },
                ...(metadata.data?.processTypes ?? []).map((item) => ({
                  value: item.id,
                  label: item.names[locale] || item.names.ja,
                })),
              ]}
            />
            <SelectField
              native
              label={t('status')}
              className={styles.statusFilter}
              value={status}
              onChange={setStatus}
              options={[
                { value: '', label: t('all') },
                ...['inquiry', 'ordered', 'active', 'completed'].map(
                  (value) => ({ value, label: t(`statuses.${value}`) }),
                ),
              ]}
            />
            <Field
              key={`from-${filterRevision}`}
              label={t('from')}
              className={styles.dateStartFilter}
              type="date"
              value={from}
              onChange={setFrom}
              onInvalidChange={setInvalidFrom}
            />
            <Field
              key={`to-${filterRevision}`}
              label={t('to')}
              type="date"
              value={to}
              onChange={setTo}
              onInvalidChange={setInvalidTo}
              error={from && to && from > to ? t('invalid') : undefined}
              className={styles.dateEndFilter}
            />
          </FilterBar>
        }
      />
      {failed ? (
        <ErrorState onRetry={retry} />
      ) : loading ? (
        <EmptyState title={t('loading')} />
      ) : !type ? (
        <EmptyState title={t('chooseType')} />
      ) : invalid ? null : rows.length === 0 ? (
        <EmptyState title={t('empty')} />
      ) : (
        <div className={styles.results}>
          <section className={styles.pane} aria-label={t('list')}>
            <DataTable
              fill
              tableId="cross-processes"
              columns={columns}
              sort={sort}
              onSortChange={setSort}
              rows={rows}
              rowKey={(row) => row.id}
            />
          </section>
          <div className={styles.pane}>
            <Timeline
              fill
              rows={rows.map((row) => ({
                id: row.id,
                labelIcon: <ProcessIcon process={row} catalog={icons.data} />,
                label: `${projectMap.get(row.projectId)?.names[locale] || projectMap.get(row.projectId)?.names.ja} / ${row.names[locale] || row.names.ja}`,
                start: row.startDate,
                end: row.endDate,
                progress: row.progressUnset ? undefined : row.progress,
                color:
                  row.barColor ||
                  String(row.attributes.barColor ?? '') ||
                  metadata.data?.processTypes.find(
                    (item) => item.id === (row.typeCode ?? row.typeId),
                  )?.color ||
                  row.defaultBarColor,
              }))}
              start={start}
              end={end}
              scale="month"
              locale={display.locale}
              dateFormat={display.dateFormat}
              weekStartsOn={display.weekStartsOn}
              milestones={rows
                .filter((row) => row.milestone && row.endDate)
                .map((row) => ({
                  id: row.id,
                  rowId: row.id,
                  date: row.endDate,
                  label: row.names[locale] || row.names.ja,
                }))}
              onRowClick={(row) => {
                const process = rows.find((item) => item.id === row.id)
                if (process) navigate(detailPath(process))
              }}
            />
          </div>
        </div>
      )}
    </>
  )
}
