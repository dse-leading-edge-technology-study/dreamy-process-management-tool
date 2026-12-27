import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ApiError,
  invalidateFresh,
  useApi,
  type Process,
} from '../../shared/api'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  ConfirmDialog,
  DataTable,
  Dialog,
  ErrorState,
  Field,
} from '../../shared/ui'
import { ApiFeedback } from '../../features/processes/ApiFeedback'
import { useProcessOptions } from '../../features/processes/queries'

export function DeletedProcesses({
  projectId,
  canRestore,
  onClose,
}: {
  projectId: string
  canRestore: boolean
  onClose: () => void
}) {
  const { t } = useTranslation('processes')
  const api = useApi()
  const client = useQueryClient()
  const display = useDisplayPreferences()
  const [query, setQuery] = useState('')
  const [target, setTarget] = useState<Process>()
  const [restored, setRestored] = useState('')
  // This list has its own filters. A deleted process may be outside the current
  // Gantt range, and must never be included in a bulk schedule change.
  const deleted = useProcessOptions('processes', {
    projectId,
    includeDeleted: true,
    conditions: [{ field: 'deletedAt', operator: 'notEmpty', value: null }],
    sort: 'deletedAt',
    direction: 'desc',
  })
  const name = (row: Process) => row.names[display.language] || row.name
  const restore = useMutation({
    mutationFn: (row: Process) => api.restore('processes', row.id, row.version),
    retry: false,
    onSuccess: async (row) => {
      await invalidateFresh(client, { queryKey: ['workspace'] })
      setRestored(row.code + ' ' + name(row))
      setTarget(undefined)
    },
  })
  const rows = (deleted.data?.items ?? []).filter(
    (row) =>
      row.deletedAt &&
      row.projectId === projectId &&
      [row.code, row.name, row.names.ja, row.names.en].some((value) =>
        value.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  )
  const duplicate =
    restore.error instanceof ApiError &&
    restore.error.problem.code === 'duplicate-process-code'
      ? restore.error.problem.errors?.code?.[0]
      : undefined
  return (
    <Dialog
      title={t('deletedProcesses')}
      open
      onClose={onClose}
      pending={restore.isPending}
      footer={
        <Button
          disabled={restore.isPending}
          disabledReason={t('common:disabledReasons.pending')}
          onClick={onClose}
        >
          {t('close')}
        </Button>
      }
    >
      <Field
        label={t('findDeleted')}
        type="search"
        value={query}
        onChange={setQuery}
      />
      {restored && (
        <p role="status">{t('restoredProcess', { name: restored })}</p>
      )}
      {deleted.isPending ? (
        <p role="status">{t('loading')}</p>
      ) : deleted.error ? (
        <ErrorState onRetry={() => void deleted.refetch()} />
      ) : !rows.length ? (
        <p role="status">{t('noDeleted')}</p>
      ) : (
        <DataTable
          tableId="deleted-processes"
          caption={t('deletedProcesses')}
          captionVisuallyHidden
          rows={rows}
          rowKey={(row) => row.id}
          columns={[
            { key: 'code', label: t('code'), kind: 'code', sortable: true },
            {
              key: 'name',
              label: t('name'),
              kind: 'name',
              grow: true,
              render: name,
              sortable: true,
              sortValue: name,
            },
            {
              key: 'deletedAt',
              label: t('deletedAt'),
              kind: 'date',
              render: (row) => display.formatDateTime(row.deletedAt!),
              sortable: true,
            },
            {
              key: 'actions',
              label: t('actions'),
              kind: 'actions',
              render: (row) => (
                <Button
                  size="sm"
                  disabled={!canRestore || row.permissions?.canDelete === false}
                  disabledReason={t('common:disabledReasons.permission')}
                  aria-label={t('restoreNamed', {
                    name: row.code + ' ' + name(row),
                  })}
                  onClick={() => {
                    restore.reset()
                    setRestored('')
                    setTarget(row)
                  }}
                >
                  {t('processDetail:restore')}
                </Button>
              ),
            },
          ]}
        />
      )}
      {target && (
        <ConfirmDialog
          open
          title={t('processDetail:restoreTitle')}
          confirmLabel={t('processDetail:restore')}
          pending={restore.isPending}
          onClose={() => {
            setTarget(undefined)
            if (restore.isError) void deleted.refetch()
          }}
          onConfirm={() => restore.mutate(target)}
        >
          <p>
            {target.code} {name(target)}
          </p>
          {duplicate ? (
            <p role="alert">
              {t('restoreDuplicate', {
                name: duplicate,
              })}
            </p>
          ) : (
            <ApiFeedback error={restore.error} />
          )}
        </ConfirmDialog>
      )}
    </Dialog>
  )
}
