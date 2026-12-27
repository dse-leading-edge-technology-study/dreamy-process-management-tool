import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  useApi,
  useCollection,
  useEntity,
  invalidateFresh,
} from '../../shared/api'
import type { AttributeValue, JobRow, Process } from '../../shared/api'
import { registerNamespace, useTranslation } from '../../shared/i18n'
import {
  Button,
  ConfirmDialog,
  DataTable,
  Dialog,
  ErrorState,
  Field,
  SelectField,
  StatusBadge,
  Toolbar,
} from '../../shared/ui'
import { errorMessage } from './errors'
import { repairFailedRows } from './workbook'
import { namespace, ja, en } from './messages'
import styles from './jobs.module.css'
registerNamespace(namespace, { ja, en })
const numeric = new Set(['version', 'order', 'progress', 'effort'])
const boolean = new Set(['fixed', 'milestone'])
export function JobPreview({
  id,
  onClose,
}: {
  id: string
  onClose: () => void
}) {
  const { t } = useTranslation('jobs'),
    api = useApi(),
    client = useQueryClient()
  const job = useEntity('jobs', id)
  const processes = useCollection('processes', {
    projectId: job.data?.projectId ?? undefined,
    limit: 1000,
  })
  const [repair, setRepair] = useState(false)
  const [repairs, setRepairs] = useState<
    Record<number, Record<string, AttributeValue>>
  >({})
  const [repairErrors, setRepairErrors] = useState<Record<string, string>>({})
  const [numberDrafts, setNumberDrafts] = useState<Record<string, string>>({})
  const [operationId, setOperationId] = useState('')
  const [confirming, setConfirming] = useState(false)
  const refresh = () => invalidateFresh(client, { queryKey: ['workspace'] })
  const commit = useMutation({
    mutationFn: () => api.commitImport(id, job.data!.version),
    onSuccess: refresh,
    retry: false,
  })
  const retry = useMutation({
    mutationFn: () => {
      const key = operationId || crypto.randomUUID()
      setOperationId(key)
      return api.retryJob(
        id,
        job.data!.version,
        key,
        repairFailedRows(job.data!.rows, repairs),
      )
    },
    onSuccess: async () => {
      setOperationId('')
      await refresh()
      setRepair(false)
      setRepairs({})
      setNumberDrafts({})
    },
    retry: false,
  })
  const latest = useMutation({
    mutationFn: async (row: JobRow) => {
      if (!job.data?.projectId) return
      const current = row.values.id
        ? await api.get('processes', String(row.values.id))
        : (
            await api.list('processes', {
              projectId: job.data.projectId,
              conditions: [
                {
                  field: 'code',
                  operator: 'eq',
                  value: row.values.code ?? null,
                },
              ],
            })
          ).items[0]
      if (current)
        setRepairs((values) => ({
          ...values,
          [row.row]: { ...values[row.row], version: current.version },
        }))
    },
    retry: false,
  })
  const receipt = useMutation({
    mutationFn: () => api.getOperationReceipt(operationId),
    onSuccess: async (result) => {
      if (result.status === 'accepted') {
        retry.reset()
        setRepair(false)
        await refresh()
      }
    },
    retry: false,
  })
  const setValue = (row: number, field: string, value: AttributeValue) => {
    setOperationId('')
    setRepairs((current) => ({
      ...current,
      [row]: { ...current[row], [field]: value },
    }))
  }
  const currentProcess = (row: JobRow) =>
    processes.data?.items.find(
      (process) =>
        process.id === row.values.id || process.code === row.values.code,
    )
  const action = (row: JobRow) =>
    String(
      row.action ??
        row.values.action ??
        (currentProcess(row) ? 'update' : 'create'),
    )
  const display = (value: unknown) =>
    value === null || value === undefined
      ? '—'
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value)
  const before = (process: Process | undefined, field: string) =>
    process ? (process as unknown as Record<string, unknown>)[field] : null
  const rows = job.data?.rows ?? []
  return (
    <Dialog
      open
      title={t('preview')}
      onClose={() => {
        if (!commit.isPending && !retry.isPending) onClose()
      }}
      dirty={Object.keys(repairs).length > 0}
      footer={
        <>
          <Button
            disabled={commit.isPending || retry.isPending}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={() => {
              if (Object.keys(repairs).length) setConfirming(true)
              else onClose()
            }}
          >
            {t('back')}
          </Button>
          {repair ? (
            <Button
              variant="primary"
              pending={retry.isPending}
              disabled={
                Object.keys(repairErrors).length > 0 ||
                (retry.isError && !!operationId)
              }
              disabledReason={t(
                `common:disabledReasons.${Object.keys(repairErrors).length ? 'repair' : 'receipt'}`,
              )}
              onClick={() => retry.mutate()}
            >
              {t('revalidate')}
            </Button>
          ) : (
            <Button
              variant="primary"
              pending={commit.isPending}
              disabled={
                !rows.some((row) => row.status === 'valid') || commit.isError
              }
              disabledReason={t(
                `common:disabledReasons.${commit.isError ? 'receipt' : 'noDiff'}`,
              )}
              onClick={() => commit.mutate()}
            >
              {t('apply')}
            </Button>
          )}
        </>
      }
    >
      {job.isPending && <p role="status">{t('loading')}</p>}
      {job.data && (
        <>
          <p>
            {job.data.name}{' '}
            <StatusBadge
              status={job.data.status}
              label={t(`states.${job.data.status}`)}
            />
          </p>
          <div className={styles.counts}>
            {(['create', 'update', 'delete'] as const).map((kind) => (
              <span key={kind} className={styles.count}>
                {t(`actions.${kind}`)}:{' '}
                {
                  rows.filter(
                    (row) =>
                      action(row) === kind ||
                      (kind === 'create' && action(row) === 'add'),
                  ).length
                }
              </span>
            ))}
            {(['valid', 'failed', 'applied', 'pending'] as const).map(
              (state) => (
                <span key={state} className={styles.count}>
                  {t(state === 'pending' ? 'pendingApproval' : state)}:{' '}
                  {rows.filter((row) => row.status === state).length}
                </span>
              ),
            )}
          </div>
          <Toolbar>
            <Button
              disabled={!rows.some((row) => row.status === 'failed')}
              disabledReason={t('common:disabledReasons.noFailed')}
              onClick={() => {
                setRepair(true)
                retry.reset()
              }}
            >
              {t('repair')}
            </Button>
            <Button
              onClick={() => {
                commit.reset()
                void refresh()
              }}
            >
              {t('refresh')}
            </Button>
          </Toolbar>
          <DataTable
            tableId="job-preview"
            rows={rows}
            rowKey={(row) => row.row}
            caption={t('validation')}
            columns={[
              { key: 'row', label: t('row'), kind: 'number' },
              {
                key: 'action',
                label: t('action'),
                whiteSpace: 'nowrap',
                render: (row) =>
                  t(`actions.${action(row)}`, { defaultValue: action(row) }),
              },
              {
                key: 'id',
                label: t('fields.id'),
                kind: 'code',
                render: (row) =>
                  String(row.values.id ?? row.values.code ?? '—'),
              },
              {
                key: 'status',
                label: t('status'),
                kind: 'status',
                render: (row) => (
                  <>
                    <StatusBadge
                      status={row.status === 'valid' ? 'success' : row.status}
                      label={t(
                        row.status === 'pending'
                          ? 'pendingApproval'
                          : row.status,
                      )}
                    />
                    {row.approvalId && (
                      <Link to="/approvals">{t('pendingApproval')}</Link>
                    )}
                  </>
                ),
              },
              {
                key: 'diff',
                label: t('details'),
                render: (row) => (
                  <details>
                    <summary>
                      {t('before')} / {t('after')}
                    </summary>
                    <div className={styles.diff}>
                      {Object.entries(row.values)
                        .filter(([field]) => field !== '_row')
                        .map(([field, value]) => (
                          <div className={styles.values} key={field}>
                            <strong>
                              {t(`fields.${field}`, { defaultValue: field })}
                            </strong>
                            <span>
                              {display(
                                before(
                                  row.before === undefined
                                    ? currentProcess(row)
                                    : (row.before ?? undefined),
                                  field,
                                ),
                              )}
                            </span>
                            <span>
                              {display(
                                row.after === undefined
                                  ? value
                                  : before(row.after ?? undefined, field),
                              )}
                            </span>
                          </div>
                        ))}
                    </div>
                  </details>
                ),
              },
              {
                key: 'errors',
                label: t('errorsLabel'),
                render: (row) => (
                  <>
                    {Object.entries(row.errors).map(([field, errors]) => (
                      <p key={field} className={styles.error}>
                        {t(`fields.${field}`, { defaultValue: field })}:{' '}
                        {errors
                          .map((error) =>
                            t(`errors.${error}`, { defaultValue: t('error') }),
                          )
                          .join('; ')}
                      </p>
                    ))}
                  </>
                ),
              },
            ]}
          />
          {repair &&
            rows
              .filter((row) => row.status === 'failed')
              .map((row) => (
                <section className={styles.repair} key={row.row}>
                  <h3>
                    {t('row')} {row.row}
                  </h3>
                  <fieldset
                    className={styles.inputGroup}
                    disabled={
                      retry.isPending || (retry.isError && !!operationId)
                    }
                  >
                    <div className={styles.grid}>
                      {Object.entries(row.values)
                        .filter(([field]) => field !== '_row')
                        .map(([field, original]) => {
                          const value =
                            repairs[row.row]?.[field] === undefined
                              ? original
                              : repairs[row.row][field]
                          const key = `${row.row}-${field}`,
                            fieldLabel = `${t(`fields.${field}`, { defaultValue: field })} (${row.row})`
                          if (boolean.has(field))
                            return (
                              <SelectField
                                key={field}
                                label={fieldLabel}
                                value={value === null ? 'null' : String(value)}
                                options={[
                                  { value: 'null', label: '—' },
                                  { value: 'true', label: 'true' },
                                  { value: 'false', label: 'false' },
                                ]}
                                onChange={(input) =>
                                  setValue(
                                    row.row,
                                    field,
                                    input === 'null' ? null : input === 'true',
                                  )
                                }
                              />
                            )
                          return (
                            <Field
                              key={field}
                              label={fieldLabel}
                              value={
                                numberDrafts[key] ??
                                (value === null ? '' : String(value))
                              }
                              readOnly={['id', 'projectId'].includes(field)}
                              error={repairErrors[key]}
                              disabled={retry.isPending}
                              type={
                                numeric.has(field)
                                  ? 'number'
                                  : field.endsWith('Date')
                                    ? 'date'
                                    : 'text'
                              }
                              onChange={(input) => {
                                if (numeric.has(field)) {
                                  setNumberDrafts((current) => ({
                                    ...current,
                                    [key]: input,
                                  }))
                                  const valid =
                                    input === '' ||
                                    Number.isFinite(Number(input))
                                  setRepairErrors((current) => {
                                    const next = { ...current }
                                    if (valid) delete next[key]
                                    else next[key] = t('errors.number')
                                    return next
                                  })
                                  if (valid)
                                    setValue(
                                      row.row,
                                      field,
                                      input === '' ? null : Number(input),
                                    )
                                } else setValue(row.row, field, input || null)
                              }}
                            />
                          )
                        })}
                    </div>
                    <Button
                      pending={latest.isPending}
                      disabled={
                        retry.isPending || (retry.isError && !!operationId)
                      }
                      disabledReason={t(
                        `common:disabledReasons.${retry.isPending ? 'pending' : 'receipt'}`,
                      )}
                      onClick={() => latest.mutate(row)}
                    >
                      {t('latest')}
                    </Button>
                  </fieldset>
                </section>
              ))}
          {job.data.errors.map((error) => (
            <p key={error} role="status">
              {t(`errors.${error}`, { defaultValue: t('error') })}
            </p>
          ))}
          {job.data.projectId && (
            <Link
              to={`/projects/${encodeURIComponent(job.data.projectId)}/processes`}
            >
              {t('project')}
            </Link>
          )}
        </>
      )}
      {[job.error, commit.error, retry.error, latest.error, receipt.error]
        .filter(Boolean)
        .map((error, index) => (
          <ErrorState
            key={index}
            description={errorMessage(error, t)}
            onRetry={() => {
              void job.refetch()
              commit.reset()
            }}
          />
        ))}
      {retry.isError && operationId && (
        <Toolbar>
          <Button pending={receipt.isPending} onClick={() => receipt.mutate()}>
            {t('receipt')}
          </Button>
          {receipt.data?.status === 'not-found' && (
            <Button
              onClick={() => {
                retry.reset()
                receipt.reset()
                setOperationId('')
              }}
            >
              {t('retrySend')}
            </Button>
          )}
        </Toolbar>
      )}
      <ConfirmDialog
        open={confirming}
        title={t('common:discardTitle')}
        onClose={() => setConfirming(false)}
        onConfirm={onClose}
        confirmLabel={t('common:discard')}
        cancelLabel={t('common:keepEditing')}
        danger
      >
        {t('common:discardDescription')}
      </ConfirmDialog>
    </Dialog>
  )
}
