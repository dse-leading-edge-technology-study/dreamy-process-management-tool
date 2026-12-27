import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ApiError,
  invalidateFresh,
  useApi,
  useCollectionPages,
  type Project,
  type Wbs,
} from '../../shared/api'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  DataTable,
  Dialog,
  ErrorState,
  Field,
  MoreMenu,
} from '../../shared/ui'
import { namespace } from './messages'

type Row = Project | Wbs
type Scope =
  | { resource: 'projects'; projectId?: never; selected?: Project }
  | { resource: 'wbs'; projectId: string; selected?: Wbs }

export function RecoveryMenu({
  resource,
  projectId,
  selected,
  editable,
  clearSelection,
}: Scope & { editable: boolean; clearSelection: () => void }) {
  const { t } = useTranslation(namespace)
  const [open, setOpen] = useState(false)
  const [removing, setRemoving] = useState<Row>()
  const permission = t('common:disabledReasons.permission')
  return (
    <>
      <MoreMenu label={t(resource + '.menu')}>
        <Button
          disabled={!editable}
          disabledReason={permission}
          onClick={() => setOpen(true)}
        >
          {t(resource + '.deleted')}
        </Button>
        <Button
          disabled={!selected || !editable}
          disabledReason={!editable ? permission : t(resource + '.select')}
          onClick={() => setRemoving(selected)}
        >
          {t(resource + '.remove')}
        </Button>
        {!editable && <p>{permission}</p>}
      </MoreMenu>
      {open && editable && (
        <DeletedList
          resource={resource}
          projectId={projectId}
          close={() => setOpen(false)}
        />
      )}
      {removing && editable && (
        <Review
          resource={resource}
          row={removing}
          close={() => setRemoving(undefined)}
          complete={() => {
            setRemoving(undefined)
            clearSelection()
          }}
        />
      )}
    </>
  )
}

function DeletedList({
  resource,
  projectId,
  close,
}: {
  resource: Scope['resource']
  projectId?: string
  close: () => void
}) {
  const { t } = useTranslation(namespace)
  const display = useDisplayPreferences()
  const [search, setSearch] = useState('')
  const [target, setTarget] = useState<Row>()
  const [restored, setRestored] = useState('')
  const deleted = useCollectionPages(resource, {
    projectId,
    includeDeleted: true,
    conditions: [{ field: 'deletedAt', operator: 'notEmpty', value: null }],
    sort: 'deletedAt',
    direction: 'desc',
  })
  const rows = (deleted.data ?? []).filter(
    (row) =>
      row.deletedAt &&
      (resource === 'projects' ||
        ('projectId' in row && row.projectId === projectId)) &&
      [row.code, row.name, row.names.ja, row.names.en].some((value) =>
        value?.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
      ),
  )
  const label = (row: Row) =>
    row.code + ' ' + (row.names[display.language] || row.name)
  return (
    <Dialog
      open
      title={t(resource + '.deleted')}
      onClose={close}
      footer={
        <>
          <Button onClick={() => void deleted.refetch()}>
            {t('common:refresh')}
          </Button>
          <Button onClick={close}>{t('common:close')}</Button>
        </>
      }
    >
      <Field
        label={t('search')}
        type="search"
        value={search}
        onChange={setSearch}
      />
      {restored && <p role="status">{t('restored', { name: restored })}</p>}
      {deleted.isPending ? (
        <p role="status">{t('common:loading')}</p>
      ) : deleted.isError ? (
        <ErrorState onRetry={() => void deleted.refetch()} />
      ) : rows.length === 0 ? (
        <p role="status">{t('empty')}</p>
      ) : (
        <DataTable
          tableId={'deleted-' + resource}
          rows={rows}
          rowKey={(row) => row.id}
          columns={[
            {
              key: 'name',
              label: t(resource + '.name'),
              whiteSpace: 'normal',
              grow: true,
              minWidth: 164,
              render: (row) => label(row),
            },
            {
              key: 'deletedAt',
              label: t('time'),
              minWidth: 145,
              render: (row) => display.formatDateTime(row.deletedAt!),
            },
            {
              key: 'actions',
              kind: 'actions',
              label: t('action'),
              render: (row) => (
                <Button size="sm" onClick={() => setTarget(row)}>
                  {t('restore')}
                </Button>
              ),
            },
          ]}
        />
      )}
      {target && (
        <Review
          resource={resource}
          row={target}
          close={() => setTarget(undefined)}
          complete={() => {
            setRestored(label(target))
            setTarget(undefined)
          }}
        />
      )}
    </Dialog>
  )
}

function Review({
  resource,
  row,
  close,
  complete,
}: {
  resource: Scope['resource']
  row: Row
  close: () => void
  complete: () => void
}) {
  const api = useApi()
  const client = useQueryClient()
  const { t } = useTranslation(namespace)
  const display = useDisplayPreferences()
  const restoring = Boolean(row.deletedAt)
  const preview = useQuery({
    queryKey: ['deletion-impact', resource, row.id, row.version],
    queryFn: ({ signal }) => api.getDeletionImpact(resource, row.id, signal),
    retry: false,
    gcTime: 0,
    refetchOnMount: 'always',
  })
  const impact = preview.data
  const change = useMutation({
    mutationFn: () =>
      restoring
        ? api.restore(resource, row.id, row.version)
        : api.delete(resource, row.id, row.version),
    retry: false,
    onSuccess: async () => {
      await invalidateFresh(client, { queryKey: ['workspace'] })
      complete()
    },
    onError: async (error) => {
      if (
        error instanceof ApiError &&
        error.problem.code === 'duplicate-process-code'
      )
        await preview.refetch()
      await invalidateFresh(client, { queryKey: ['workspace'] })
    },
  })
  const status = (error: unknown) =>
    error instanceof ApiError ? error.problem.status : undefined
  const problem = change.error ?? preview.error
  const blocked = impact?.blockedBy
  const message =
    status(problem) === 403
      ? t('common:disabledReasons.permission')
      : blocked === 'duplicate-process-code' && impact?.duplicateCode
        ? t('blocked.duplicate-process-code', { code: impact.duplicateCode })
        : (impact &&
              (impact.version !== row.version ||
                impact.deleted !== restoring)) ||
            [404, 409, 412, 422].includes(status(problem) ?? 0)
          ? t('conflict')
          : change.error
            ? t('failed')
            : blocked
              ? t('blocked.' + blocked)
              : undefined
  return (
    <Dialog
      open
      title={t(resource + (restoring ? '.confirmRestore' : '.confirmDelete'))}
      pending={change.isPending}
      onClose={close}
      footer={
        <>
          <Button
            disabled={change.isPending}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={close}
          >
            {t('common:cancel')}
          </Button>
          <Button
            variant={restoring ? 'primary' : 'danger'}
            pending={change.isPending}
            disabled={
              !impact || !!message || preview.isFetching || preview.isError
            }
            disabledReason={
              message ??
              t(
                preview.isError
                  ? 'common:error'
                  : 'common:disabledReasons.loading',
              )
            }
            onClick={() => change.mutate()}
          >
            {t(restoring ? 'restore' : 'remove')}
          </Button>
        </>
      }
    >
      <strong>
        {row.code} {row.names[display.language] || row.name}
      </strong>
      {preview.isFetching ? (
        <p role="status">{t('common:loading')}</p>
      ) : preview.isError && !message ? (
        <ErrorState onRetry={() => void preview.refetch()} />
      ) : (
        <>
          {impact && (
            <p>
              {t(resource + '.impact', {
                processCount: impact.processes,
                taskCount: impact.tasks,
                dependentCount: impact.dependents,
              })}
            </p>
          )}
          {message ? (
            <p role="alert">{message}</p>
          ) : (
            <p>{t(resource + (restoring ? '.restoreNote' : '.deleteNote'))}</p>
          )}
        </>
      )}
    </Dialog>
  )
}
