import { ReportButton } from '../../features/documents/ReportButton'
import { tableReport } from '../../features/documents/viewReport'
import type { TableView } from '../../shared/ui'
import { ProcessIcon } from '../../features/processes/ProcessIcon'
import { processProgressText } from '../../features/processes/progressText'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  useApi,
  useProcessIcons,
  useSave,
  type Process,
  type Project,
} from '../../shared/api'
import { ProcessEditor } from '../../features/processes/ProcessEditor'
import { useProcessOptions } from '../../features/processes/queries'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  Button,
  ComboBoxField,
  ConfirmDialog,
  DataTable,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  SegmentedControl,
  FilterBar,
} from '../../shared/ui'
import {
  filterMyProcesses,
  processWarnings,
  toDateOnly,
  type ProcessFilter,
} from './model'
import { namespace } from './messages'
import styles from './my-work.module.css'

const filters = ['all', 'today', 'week', 'overdue'] as const
const filterKeys = {
  all: 'filterAll',
  today: 'filterToday',
  week: 'filterWeek',
  overdue: 'filterOverdue',
} as const

interface Props {
  projects: readonly Project[]
  userId: string
  locale: 'ja' | 'en'
}

export function MyProcesses({ projects, userId, locale }: Props) {
  const view = useRef<TableView<Process>>(null)
  const icons = useProcessIcons()
  const api = useApi()
  const mine = useProcessOptions('processes', { assigneeId: userId })
  const processes = mine.data?.items ?? []
  const { t } = useTranslation(namespace)
  const { t: tc } = useTranslation('common')
  const display = useDisplayPreferences()
  const navigate = useNavigate()
  const save = useSave('processes')
  const [filter, setFilter] = useState<ProcessFilter>('all')
  const [search, setSearch] = useState('')
  const [projectId, setProjectId] = useState('')
  const [snapshot, setSnapshot] = useState<{
    process: Process
    baseline: string
  } | null>(null)
  const [confirming, setConfirming] = useState<'close' | 'detail' | null>(null)
  const [completing, setCompleting] = useState(false)
  const [progress, setProgress] = useState('')
  const [failed, setFailed] = useState(false)
  const today = toDateOnly(new Date(), display.timeZone)
  const projectById = new Map(projects.map((item) => [item.id, item]))
  const projectName = (item?: Project) => item?.names[locale] || item?.names.ja
  const processName = (item: Process) => item.names[locale] || item.names.ja
  const processProject = (item: Process) =>
    projectName(projectById.get(item.projectId))
  const warningText = (process: Process) => {
    const warnings = processWarnings(process, today)
    return warnings.length
      ? warnings
          .map((warning) =>
            t(warning === 'overdue' ? 'warningOverdue' : 'warningBlocked'),
          )
          .join(' / ')
      : t('noWarning')
  }
  const keyword = search.trim().normalize('NFKC').toLowerCase()
  const rows = filterMyProcesses(
    processes,
    userId,
    [...projectById.keys()],
    filter,
    today,
  ).filter(
    (item) =>
      (!projectId || item.projectId === projectId) &&
      (!keyword ||
        processName(item).normalize('NFKC').toLowerCase().includes(keyword)),
  )
  const selected = snapshot?.process
  const project = selected && projectById.get(selected.projectId)
  const parsed = /^\d{1,3}$/.test(progress.trim()) ? Number(progress) : NaN
  const valid = parsed >= 0 && parsed <= 100
  const metadata = useQuery({
    queryKey: ['process-metadata', selected?.projectId],
    queryFn: () => api.getProcessMetadata(selected!.projectId),
    enabled: Boolean(selected),
  })
  const permission = selected?.permissions
  const fields =
    permission?.editableFields ?? metadata.data?.editableFields ?? []
  const canEdit =
    (permission?.canEdit ?? metadata.data?.canEdit ?? false) &&
    fields.includes('progress')
  const atLimit = parsed === 100 && canEdit
  const canComplete =
    atLimit && !selected?.aggregated && fields.includes('status')
  const dirty = Boolean(snapshot) && progress !== snapshot?.baseline
  const close = () => {
    setCompleting(false)
    setSnapshot(null)
    setConfirming(null)
    setFailed(false)
  }
  const goDetail = () => {
    if (!selected) return
    navigate(
      `/projects/${encodeURIComponent(selected.projectId)}/processes/${encodeURIComponent(selected.id)}`,
    )
  }
  const request = (action: 'close' | 'detail') => {
    if (save.isPending) return
    if (dirty) setConfirming(action)
    else if (action === 'close') close()
    else goDetail()
  }
  const submit = async () => {
    if (!snapshot || !canEdit || !valid || save.isPending) return
    const submitted = snapshot
    setFailed(false)
    try {
      await save.mutateAsync({
        id: submitted.process.id,
        input: { version: submitted.process.version, progress: parsed },
      })
      close()
    } catch {
      setFailed(true)
    }
  }
  if (mine.isPending) return <EmptyState title={t('loading')} />
  if (mine.isError) return <ErrorState onRetry={() => void mine.refetch()} />
  return (
    <>
      <FilterBar
        className={styles.filters}
        active={Boolean(search || projectId || filter !== 'all')}
        onClear={() => {
          setSearch('')
          setProjectId('')
          setFilter('all')
        }}
      >
        <Field
          label={t('processName')}
          type="search"
          value={search}
          onChange={setSearch}
        />
        <ComboBoxField
          label={t('project')}
          value={projectId}
          emptyLabel={t('allProjects')}
          options={projects.map((item) => ({
            value: item.id,
            label: `${projectName(item)} (${item.code})`,
          }))}
          onChange={setProjectId}
        />
        <SegmentedControl
          label={t('filterLabel')}
          value={filter}
          options={filters.map((value) => ({
            value,
            label: t(filterKeys[value]),
          }))}
          onChange={setFilter}
        />
        <ReportButton
          compact
          name="my-processes"
          scope={JSON.stringify([
            filter,
            search,
            projectId,
            today,
            mine.dataUpdatedAt,
          ])}
          empty={!rows.length}
          busy={mine.isFetching}
          read={() => tableReport(view.current, (process) => process.projectId)}
        />
      </FilterBar>
      <DataTable
        tableId="my-processes"
        viewRef={view}
        fill
        columns={[
          {
            key: 'name',
            label: t('processName'),
            kind: 'name',
            prefix: (process) => (
              <ProcessIcon process={process} catalog={icons.data} />
            ),
            sortable: true,
            sortValue: processName,
            render: processName,
          },
          {
            key: 'projectId',
            label: t('projectName'),
            kind: 'name',
            sortable: true,
            sortValue: processProject,
            render: processProject,
          },
          {
            key: 'endDate',
            label: t('dueDate'),
            kind: 'date',
            sortable: true,
            render: (process) => display.formatDate(process.endDate),
          },
          {
            key: 'progress',
            label: t('progress'),
            kind: 'number',
            sortable: true,
            sortValue: (process) =>
              process.progressUnset ? null : process.progress,
            render: (process) => processProgressText(process, display),
          },
          {
            key: 'warnings',
            label: t('warning'),
            sortable: true,
            sortValue: warningText,
            render: warningText,
          },
        ]}
        rows={rows}
        rowKey={(process) => process.id}
        onRowClick={(process) => {
          if (save.isPending) return
          // Unset aggregated progress starts empty instead of the stored value.
          const initial = process.progressUnset ? '' : String(process.progress)
          setProgress(initial)
          setFailed(false)
          setSnapshot({ process, baseline: initial })
        }}
      />
      <Dialog
        title={t('detailTitle')}
        open={Boolean(selected)}
        onClose={() => request('close')}
        footer={
          <>
            <Button
              disabled={save.isPending}
              disabledReason={tc('disabledReasons.pending')}
              onClick={() => request('detail')}
            >
              {t('openDetail')}
            </Button>
            <Button
              disabled={save.isPending}
              disabledReason={tc('disabledReasons.pending')}
              onClick={() => request('close')}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="primary"
              pending={save.isPending}
              disabled={!canEdit || !valid}
              disabledReason={
                !canEdit ? t('progressReadOnly') : t('progressInvalid')
              }
              onClick={() => void submit()}
            >
              {t(atLimit ? 'saveProgressOnly' : 'save')}
            </Button>
          </>
        }
      >
        {selected && (
          <dl>
            <dt>{t('processName')}</dt>
            <dd>
              <ProcessIcon process={selected} catalog={icons.data} />
              {selected.names[locale] || selected.names.ja}
            </dd>
            <dt>{t('projectName')}</dt>
            <dd>{projectName(project)}</dd>
            <dt>{t('plannedPeriod')}</dt>
            <dd>
              {display.formatDate(selected.startDate)} -{' '}
              {display.formatDate(selected.endDate)}
            </dd>
            <dt>{t('status')}</dt>
            <dd>{t(`statusValues.${selected.status}`)}</dd>
          </dl>
        )}
        <Field
          label={t('progressInput')}
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          value={progress}
          disabled={!canEdit || save.isPending}
          onChange={setProgress}
          error={
            canEdit && progress !== '' && !valid
              ? t('progressInvalid')
              : undefined
          }
        />
        {atLimit && selected && (
          <>
            <p role="status">
              {selected.status === 'not-started' &&
              !selected.aggregated &&
              (!metadata.data?.entryPolicy ||
                metadata.data.entryPolicy.progressSync === 'sync-status')
                ? t(
                    metadata.data?.entryPolicy?.completionDate ===
                      'recommend-end'
                      ? 'progressStartsWorkOptional'
                      : 'progressStartsWork',
                  )
                : t('stillOpen', {
                    status: t(`statusValues.${selected.status}`),
                  })}
            </p>
            {canComplete && (
              <Button
                disabled={save.isPending}
                disabledReason={tc('disabledReasons.pending')}
                onClick={() => setCompleting(true)}
              >
                {t('reviewCompletion')}
              </Button>
            )}
          </>
        )}
        {failed && <p role="alert">{t('saveFailed')}</p>}
      </Dialog>
      {completing && selected && canComplete && (
        <ProcessEditor
          projectId={selected.projectId}
          process={selected}
          completing
          onClose={() => setCompleting(false)}
          onSaved={close}
        />
      )}
      <ConfirmDialog
        title={tc('discardTitle')}
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        onConfirm={() => {
          const action = confirming
          if (action === 'detail') goDetail()
          else close()
        }}
        confirmLabel={tc('discard')}
        cancelLabel={tc('keepEditing')}
        danger
      >
        {tc('discardDescription')}
      </ConfirmDialog>
    </>
  )
}
