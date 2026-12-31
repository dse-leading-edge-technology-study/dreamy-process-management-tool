import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProcessViewRef } from '../../features/jobs/processView'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  useApi,
  useCollection,
  useCollectionPages,
  useEntity,
  useSession,
  invalidateFresh,
} from '../../shared/api'
import type { Job, SearchCondition } from '../../shared/api'
import { registerNamespace, useTranslation } from '../../shared/i18n'
import {
  useDebouncedCallback,
  useDisplayPreferences,
  useKeywordHistorySync,
  useMediaQuery,
} from '../../shared/hooks'
import {
  Button,
  DataTable,
  type TableSort,
  Dialog,
  ErrorState,
  Field,
  FilterBar,
  ListPageHeader,
  MoreMenu,
  SelectField,
  StatusBadge,
  Toolbar,
} from '../../shared/ui'
import { decodeDownload, downloadFile } from '../../features/documents/exports'
import { safeExternalUrl } from '../../features/documents/links'
import { errorMessage } from '../../features/jobs/errors'
import { ImportDialog } from '../../features/jobs/ImportDialog'
import { ExportDialog } from '../../features/jobs/ExportDialog'
import { JobPreview } from '../../features/jobs/JobPreview'
import { ExportConditionsDetails } from '../../features/jobs/ExportConditionsDetails'
import { namespace, ja, en } from './messages'
import styles from '../../features/jobs/jobs.module.css'
registerNamespace(namespace, { ja, en })

function JobDetails({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation('jobs'),
    api = useApi(),
    client = useQueryClient(),
    display = useDisplayPreferences()
  const [currentId, setCurrentId] = useState(id),
    [exportOpen, setExportOpen] = useState(false)
  const job = useEntity('jobs', currentId)
  const download = useMutation({
    mutationFn: async () =>
      downloadFile(decodeDownload(await api.downloadJob(currentId))),
    retry: false,
  })
  const receipt = useMutation({
    mutationFn: () => api.getOperationReceipt(job.data!.operationId),
    retry: false,
  })
  return (
    <Dialog
      open
      title={t('details')}
      onClose={onClose}
      footer={<Button onClick={onClose}>{t('back')}</Button>}
    >
      {job.isPending && <p role="status">{t('loading')}</p>}
      {job.data && (
        <>
          <h3>{job.data.name}</h3>
          <StatusBadge
            status={job.data.status}
            label={t(`states.${job.data.status}`)}
          />
          <dl className={styles.meta}>
            <dt>{t('operation')}</dt>
            <dd>{job.data.operationId}</dd>
            <dt>{t('file')}</dt>
            <dd>{job.data.fileName ?? '—'}</dd>
            <dt>{t('version')}</dt>
            <dd>{job.data.baseVersion ?? '—'}</dd>
            {job.data.kind === 'attachment' && (
              <>
                <dt>{t('documentVersion')}</dt>
                <dd>{job.data.documentVersion ?? '—'}</dd>
                <dt>{t('category')}</dt>
                <dd>{job.data.category ?? '—'}</dd>
                <dt>{t('inspection')}</dt>
                <dd>{t(`scans.${job.data.scanStatus}`)}</dd>
                <dt>{t('issuedAt')}</dt>
                <dd>
                  {job.data.issuedAt
                    ? display.formatDate(job.data.issuedAt)
                    : '—'}
                </dd>
                <dt>{t('issueInfo')}</dt>
                <dd>{job.data.issueInfo || '—'}</dd>
              </>
            )}
            <dt>{t('rows')}</dt>
            <dd>
              {display.formatNumber(job.data.rowCount ?? job.data.rows.length)}
            </dd>
            <dt>{t('exportConditions')}</dt>
            <dd>
              <ExportConditionsDetails job={job.data} />
            </dd>
          </dl>
          {job.data.errors.map((error) => (
            <p className={styles.error} key={error}>
              {t(`errors.${error}`, { defaultValue: t('error') })}
            </p>
          ))}
          <Button
            pending={download.isPending}
            disabled={
              job.data.status !== 'completed' ||
              !job.data.content ||
              job.data.scanStatus !== 'clean' ||
              !!job.data.externalUrl
            }
            disabledReason={t(
              `common:disabledReasons.${job.data.externalUrl ? 'externalFile' : job.data.status !== 'completed' ? 'completed' : job.data.scanStatus !== 'clean' ? 'cleanFile' : 'noFile'}`,
            )}
            onClick={() => download.mutate()}
          >
            {t('download')}
          </Button>
          {job.data.externalUrl && safeExternalUrl(job.data.externalUrl) && (
            <a
              href={safeExternalUrl(job.data.externalUrl)!}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('external')}
            </a>
          )}
          {job.data.kind === 'export' &&
            job.data.status === 'failed' &&
            job.data.projectId && (
              <Button onClick={() => setExportOpen(true)}>
                {t('reprocess')}
              </Button>
            )}
          {job.data.status === 'unknown' && (
            <Toolbar>
              <p role="status">{t('receiptUnknown')}</p>
              <Button
                pending={receipt.isPending}
                onClick={() => receipt.mutate()}
              >
                {t('receipt')}
              </Button>
            </Toolbar>
          )}
          {receipt.data && (
            <p role="status">
              {t(
                receipt.data.status === 'accepted'
                  ? 'receiptAccepted'
                  : receipt.data.status === 'not-found'
                    ? 'receiptNotFound'
                    : 'receiptUnknown',
              )}
            </p>
          )}
        </>
      )}
      {[job.error, download.error, receipt.error]
        .filter(Boolean)
        .map((error, index) => (
          <ErrorState
            key={index}
            description={errorMessage(error, t)}
            onRetry={() => {
              void job.refetch()
            }}
          />
        ))}
      {exportOpen && job.data?.projectId && (
        <ExportDialog
          projectId={job.data.projectId}
          initialConditions={job.data.conditions}
          initialName={job.data.name}
          initialScope={job.data.exportScope}
          initialView={job.data.exportView}
          initialColumns={job.data.exportColumns}
          initialFormat={job.data.format === 'pdf' ? 'pdf' : 'xlsx'}
          onClose={() => setExportOpen(false)}
          onCreated={(created) => {
            setCurrentId(created.id)
            setExportOpen(false)
            download.reset()
            void invalidateFresh(client, { queryKey: ['workspace'] })
          }}
        />
      )}
    </Dialog>
  )
}

export default function JobsPage() {
  const { t, i18n } = useTranslation('jobs'),
    api = useApi(),
    client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const projectId = params.get('projectId') ?? ''
  const shared = useOutletContext<ProcessViewRef | null>()
  const [view, setView] = useState<ProcessViewRef['current']>(null)
  const [previousProjectId, setPreviousProjectId] = useState(projectId)
  const [draft, setDraft] = useState(() =>
    Object.fromEntries([...params].filter(([key]) => key !== 'jobId')),
  )
  const [sort, setSort] = useState<TableSort>()
  const [cursors, setCursors] = useState<string[]>([])
  const [advanced, setAdvanced] = useState(() =>
    [...params.keys()].some((key) => key === 'projectId' || key === 'kind'),
  )
  const applyParams = (patch: Record<string, string>) => {
    setCursors([])
    const next = new URLSearchParams(params)
    if ('projectId' in patch && (patch.projectId ?? '') !== projectId)
      next.delete('jobId')
    for (const [key, value] of Object.entries(patch))
      if (value) next.set(key, value)
      else next.delete(key)
    setParams(next)
  }
  const [applyKeyword, cancelKeyword] = useDebouncedCallback(
    (value: string, owner: string) => {
      if (owner === projectId) applyParams({ q: value })
    },
    300,
  )
  const syncKeyword = useCallback(
    (q: string) => setDraft((current) => ({ ...current, q })),
    [],
  )
  useKeywordHistorySync(cancelKeyword, syncKeyword)
  const [importOpen, setImportOpen] = useState(false),
    [exportOpen, setExportOpen] = useState(false),
    [dialogToken, setDialogToken] = useState(0)
  const currentDialogToken = useRef(dialogToken)
  useEffect(() => {
    currentDialogToken.current = dialogToken
  }, [dialogToken])
  const [selected, setSelected] = useState<{
    id: string
    kind: Job['kind']
  } | null>(null)
  if (projectId !== previousProjectId) {
    setPreviousProjectId(projectId)
    setDraft(Object.fromEntries([...params].filter(([key]) => key !== 'jobId')))
    setCursors([])
    setSelected(null)
    setImportOpen(false)
    setExportOpen(false)
    setDialogToken((token) => token + 1)
  }
  const activeJob =
    selected ??
    (params.get('jobId')
      ? { id: params.get('jobId')!, kind: 'attachment' as const }
      : null)
  const closeJob = () => {
    setSelected(null)
    const next = new URLSearchParams(params)
    next.delete('jobId')
    setParams(next, { replace: true })
  }
  const conditions: SearchCondition[] = params.get('kind')
    ? [{ field: 'kind', operator: 'eq', value: params.get('kind')! }]
    : []
  const jobs = useCollection('jobs', {
    projectId: projectId || undefined,
    search: params.get('q') || undefined,
    status: params.get('status') || undefined,
    conditions,
    sort: sort?.key === 'rows' ? 'rowCount' : (sort?.key ?? 'updatedAt'),
    direction: sort?.direction === 'ascending' ? 'asc' : 'desc',
    cursor: cursors.at(-1),
    limit: 100,
  })
  const projects = useCollectionPages('projects', { limit: 1000 }),
    display = useDisplayPreferences(),
    session = useSession()
  const download = useMutation({
    mutationFn: async (job: Job) =>
      downloadFile(decodeDownload(await api.downloadJob(job.id))),
    retry: false,
  })
  const refresh = () => invalidateFresh(client, { queryKey: ['workspace'] })
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  // Narrow screens drop the updated time and fold secondary actions into a
  // menu so the initial columns fit without scrolling sideways (#91).
  const narrow = useMediaQuery('(max-width: 1279px)')
  const time = (value: string | undefined | null) =>
    value ? display.formatDateTime(value) : '—'
  const secondaryActions = (job: Job) => [
    ...(job.rows.some((row) => row.status === 'failed')
      ? [
          <Button
            key="repair"
            size="compact"
            onClick={() => setSelected({ id: job.id, kind: job.kind })}
          >
            {t('repair')}
          </Button>,
        ]
      : []),
    ...(job.kind === 'export'
      ? [
          <Button
            key="download"
            size="compact"
            disabled={
              job.status !== 'completed' ||
              !job.content ||
              job.scanStatus !== 'clean'
            }
            disabledReason={t(
              `common:disabledReasons.${job.status !== 'completed' ? 'completed' : job.scanStatus !== 'clean' ? 'cleanFile' : 'noFile'}`,
            )}
            pending={download.isPending && download.variables?.id === job.id}
            onClick={() => download.mutate(job)}
          >
            {t('download')}
          </Button>,
        ]
      : []),
  ]
  // Dialog mutations can resolve after the dialog that started them is gone.
  // The project context from the project bar is not a user filter.
  const isCondition = (key: string) => key !== 'jobId' && key !== 'projectId'
  const onCreated = (job: Job, token: number) => {
    void refresh()
    if (token !== currentDialogToken.current) return
    setImportOpen(false)
    setExportOpen(false)
    setSelected({ id: job.id, kind: job.kind })
  }
  return (
    <>
      <ListPageHeader
        className={styles.jobsHeader}
        title={t('title')}
        onSubmit={(event) => {
          event.preventDefault()
          applyParams(draft)
        }}
        onRefresh={() => {
          void jobs.refetch()
        }}
        actions={
          <Button
            disabled={session.data?.user?.roles.includes('guest')}
            disabledReason={t('common:disabledReasons.permission')}
            onClick={() => {
              setDialogToken((token) => token + 1)
              setView(
                shared?.current?.filters.projectId === projectId
                  ? shared.current
                  : null,
              )
              setExportOpen(true)
            }}
          >
            {t('exportConditions')}
          </Button>
        }
        primaryAction={
          <Button
            variant="primary"
            disabled={session.data?.user?.roles.includes('guest')}
            disabledReason={t('common:disabledReasons.permission')}
            onClick={() => {
              setDialogToken((token) => token + 1)
              setImportOpen(true)
            }}
          >
            {t('newImport')}
          </Button>
        }
        filters={
          <FilterBar
            active={
              [...params.keys()].some(isCondition) ||
              Object.entries(draft).some(
                ([key, value]) => isCondition(key) && value,
              )
            }
            onClear={() => {
              cancelKeyword()
              setDraft(projectId ? { projectId } : {})
              setParams(projectId ? { projectId } : {})
              setCursors([])
            }}
          >
            <Field
              label={t('search')}
              value={draft.q ?? ''}
              type="search"
              onChange={(value) => {
                setDraft((current) => ({ ...current, q: value }))
                applyKeyword(value, projectId)
              }}
            />
            <SelectField
              label={t('status')}
              value={draft.status ?? ''}
              placeholder={t('all')}
              onChange={(value) => {
                setDraft((current) => ({ ...current, status: value }))
                applyParams({ status: value })
              }}
              options={[
                { value: '', label: t('all') },
                ...['pending', 'running', 'completed', 'failed', 'unknown'].map(
                  (value) => ({ value, label: t(`states.${value}`) }),
                ),
              ]}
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
          <>
            <div className={styles.grid}>
              <SelectField
                label={t('project')}
                value={draft.projectId ?? ''}
                placeholder={t('all')}
                onChange={(value) =>
                  setDraft((current) => ({ ...current, projectId: value }))
                }
                options={[
                  { value: '', label: t('all') },
                  ...(projects.data?.map((project) => ({
                    value: project.id,
                    label: project.names[locale] || project.name,
                  })) ?? []),
                ]}
              />
              <SelectField
                label={t('kind')}
                value={draft.kind ?? ''}
                placeholder={t('all')}
                onChange={(value) =>
                  setDraft((current) => ({ ...current, kind: value }))
                }
                options={[
                  { value: '', label: t('all') },
                  ...['import', 'export', 'attachment', 'integration'].map(
                    (value) => ({ value, label: t(`kinds.${value}`) }),
                  ),
                ]}
              />
            </div>
            <Toolbar>
              <Button type="submit">{t('filter')}</Button>
            </Toolbar>
          </>
        )}
      </ListPageHeader>
      {[jobs.error, projects.error, download.error]
        .filter(Boolean)
        .map((error, index) => (
          <ErrorState
            key={index}
            description={errorMessage(error, t)}
            onRetry={() => {
              void refresh()
            }}
          />
        ))}
      {!sort && jobs.isPending && <p role="status">{t('loading')}</p>}
      {(jobs.data || (sort && jobs.isPending)) && (
        <DataTable
          tableId="jobs"
          fill
          sort={sort}
          onSortChange={(next) => {
            setCursors([])
            setSort(next)
          }}
          loading={jobs.isPending}
          rows={jobs.data?.items ?? []}
          rowKey={(job) => job.id}
          caption={t('title')}
          columns={[
            {
              key: 'name',
              sortable: true,
              label: t('name'),
              kind: 'name',
              width: 120,
              grow: true,
              render: (job) => (
                <span title={job.name || job.fileName || undefined}>
                  {job.name || job.fileName}
                </span>
              ),
            },
            {
              key: 'kind',
              sortable: true,
              label: t('kind'),
              kind: 'status',
              render: (job) => t(`kinds.${job.kind}`),
            },
            {
              key: 'fileName',
              sortable: true,
              label: t('file'),
              kind: 'code',
              render: (job) => job.fileName ?? '—',
            },
            {
              key: 'status',
              sortable: true,
              label: t('status'),
              kind: 'status',
              render: (job) => (
                <StatusBadge
                  status={job.status}
                  label={t(`states.${job.status}`)}
                />
              ),
            },
            {
              key: 'progress',
              sortable: true,
              label: t('progress'),
              kind: 'number',
              render: (job) => (
                <progress
                  className={styles.progress}
                  max={100}
                  value={job.progress}
                  aria-label={`${job.name} ${t('progress')}`}
                >
                  {display.formatNumber(job.progress)}%
                </progress>
              ),
            },
            {
              key: 'rows',
              sortable: true,
              label: t('rows'),
              kind: 'number',
              render: (job) =>
                display.formatNumber(job.rowCount ?? job.rows.length),
            },
            {
              key: 'createdAt',
              sortable: true,
              label: t('created'),
              kind: 'date',
              render: (job) => (
                <span className={styles.time}>{time(job.createdAt)}</span>
              ),
            },
            ...(narrow
              ? []
              : [
                  {
                    key: 'updatedAt',
                    sortable: true,
                    label: t('updated'),
                    kind: 'date' as const,
                    render: (job: Job) => (
                      <span className={styles.time}>{time(job.updatedAt)}</span>
                    ),
                  },
                ]),
            {
              key: 'completedAt',
              sortable: true,
              label: t('completed'),
              kind: 'date',
              render: (job) => (
                <span className={styles.time}>{time(job.completedAt)}</span>
              ),
            },
            {
              key: 'actions',
              label: t('details'),
              kind: 'actions',
              render: (job) => (
                <div className={styles.actions}>
                  <Button
                    size="compact"
                    onClick={() => setSelected({ id: job.id, kind: job.kind })}
                  >
                    {job.kind === 'import' ? t('validation') : t('details')}
                  </Button>
                  {narrow
                    ? secondaryActions(job).length > 0 && (
                        <MoreMenu
                          label={t('rowActions', {
                            name: job.name || job.fileName,
                          })}
                        >
                          {secondaryActions(job)}
                        </MoreMenu>
                      )
                    : secondaryActions(job)}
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
          disabled={!jobs.data?.nextCursor}
          disabledReason={t('common:disabledReasons.next')}
          onClick={() =>
            setCursors((current) => [...current, jobs.data!.nextCursor!])
          }
        >
          {t('next')}
        </Button>
      </Toolbar>
      {importOpen && (
        <ImportDialog
          open
          projectId={params.get('projectId') ?? ''}
          onClose={() => setImportOpen(false)}
          onValidated={(job) => onCreated(job, dialogToken)}
        />
      )}
      {exportOpen && (
        <ExportDialog
          projectId={params.get('projectId') ?? ''}
          initialConditions={view?.filters}
          initialView={view?.layout}
          onClose={() => setExportOpen(false)}
          onCreated={(job) => onCreated(job, dialogToken)}
        />
      )}
      {activeJob &&
        (activeJob.kind === 'import' ? (
          <JobPreview key={activeJob.id} id={activeJob.id} onClose={closeJob} />
        ) : (
          <JobDetails key={activeJob.id} id={activeJob.id} onClose={closeJob} />
        ))}
    </>
  )
}
