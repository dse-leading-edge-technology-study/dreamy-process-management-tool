import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  useApi,
  useCollection,
  type AttributeValue,
  type Job,
  invalidateFresh,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  Button,
  Card,
  DataTable,
  Dialog,
  ErrorState,
  StatusBadge,
  TextAreaField,
  Toolbar,
} from '../../shared/ui'

export function IntegrationHistory({
  integrationId,
}: {
  integrationId: string
}) {
  const { t } = useTranslation('integrations')
  const api = useApi(),
    client = useQueryClient(),
    display = useDisplayPreferences()
  const [cursor, setCursor] = useState<string | undefined>()
  const jobs = useCollection('jobs', { cursor, integrationId })
  const [selected, setSelected] = useState<Job | null>(null)
  const [corrections, setCorrections] = useState(''),
    [error, setError] = useState<unknown>(null)
  const retry = useMutation({
    mutationFn: async () => {
      let values: unknown
      try {
        values = JSON.parse(corrections)
      } catch {
        throw new Error(t('jsonError'))
      }
      if (
        !Array.isArray(values) ||
        values.some(
          (value) =>
            !value || typeof value !== 'object' || Array.isArray(value),
        )
      )
        throw new Error(t('jsonError'))
      const expectedRows = selected!.rows
        .filter((row) => row.status === 'failed' || row.status === 'held')
        .map((row) => row.row)
      if (
        values.length !== expectedRows.length ||
        values.some((value) => !expectedRows.includes(value._row)) ||
        new Set(values.map((value) => value._row)).size !== expectedRows.length
      )
        throw new Error(t('rowIdentity'))
      return api.retryJob(
        selected!.id,
        selected!.version,
        crypto.randomUUID(),
        values as Record<string, AttributeValue>[],
      )
    },
    onSuccess: async (job) => {
      setSelected(job)
      setError(null)
      await invalidateFresh(client, { queryKey: ['workspace'] })
    },
    onError: setError,
    retry: false,
  })
  const rows =
    jobs.data?.items.filter(
      (job) =>
        job.kind === 'integration' &&
        job.provenance?.sourceId === integrationId,
    ) ?? []
  const date = (value: string | null | undefined) =>
    value ? display.formatDateTime(value) : '—'
  return (
    <Card
      title={t('history')}
      actions={
        <Button onClick={() => void jobs.refetch()}>{t('refresh')}</Button>
      }
    >
      {jobs.isPending ? (
        <p role="status">{t('loading')}</p>
      ) : jobs.isError ? (
        <ErrorState onRetry={() => void jobs.refetch()} />
      ) : (
        <DataTable
          tableId="integration-history-1"
          rows={rows}
          rowKey={(job) => job.id}
          onRowClick={(job) => {
            setSelected(job)
            setCorrections(
              JSON.stringify(
                job.rows
                  .filter(
                    (row) => row.status === 'failed' || row.status === 'held',
                  )
                  .map((row) => ({
                    ...(row.inputValues ?? row.values),
                    _row: row.row,
                  })),
                null,
                2,
              ),
            )
            setError(null)
          }}
          columns={[
            { key: 'id', label: t('jobId') },
            {
              key: 'status',
              label: t('status'),
              render: (job) => (
                <StatusBadge status={job.status} label={t(job.status)} />
              ),
            },
            {
              key: 'createdAt',
              label: t('startedAt'),
              render: (job) => date(job.createdAt ?? job.updatedAt),
            },
            {
              key: 'completedAt',
              label: t('finishedAt'),
              render: (job) => date(job.completedAt),
            },
            { key: 'createdBy', label: t('actor') },
            {
              key: 'mappingVersion',
              label: t('ruleVersion'),
              kind: 'number',
              render: (job) =>
                job.provenance?.mappingVersion ?? job.baseVersion,
            },
            {
              key: 'failed',
              label: t('failed'),
              kind: 'number',
              render: (job) =>
                display.formatNumber(
                  job.counts?.failed ??
                    job.rows.filter((row) => row.status === 'failed').length,
                ),
            },
            {
              key: 'warning',
              label: t('warning'),
              kind: 'number',
              render: (job) =>
                job.counts?.warning === undefined
                  ? '—'
                  : display.formatNumber(job.counts.warning),
            },
            {
              key: 'skipped',
              label: t('skipped'),
              kind: 'number',
              render: (job) =>
                job.counts?.skipped === undefined
                  ? '—'
                  : display.formatNumber(job.counts.skipped),
            },
            {
              key: 'held',
              label: t('held'),
              kind: 'number',
              render: (job) =>
                display.formatNumber(
                  job.counts?.held ??
                    job.rows.filter((row) => row.status === 'held').length,
                ),
            },
            {
              key: 'succeeded',
              label: t('succeeded'),
              kind: 'number',
              render: (job) =>
                display.formatNumber(
                  job.counts?.succeeded ??
                    job.rows.filter(
                      (row) =>
                        row.status === 'applied' || row.status === 'valid',
                    ).length,
                ),
            },
          ]}
        />
      )}
      {jobs.data?.nextCursor && (
        <Button onClick={() => setCursor(jobs.data!.nextCursor!)}>
          {t('next')}
        </Button>
      )}
      {cursor && (
        <Button onClick={() => setCursor(undefined)}>{t('first')}</Button>
      )}
      <Dialog
        open={!!selected}
        title={t('provenance')}
        onClose={() => {
          if (!retry.isPending) setSelected(null)
        }}
        dirty={
          selected !== null &&
          (selected.status === 'failed' || selected.status === 'held') &&
          corrections !==
            JSON.stringify(
              selected.rows
                .filter(
                  (row) => row.status === 'failed' || row.status === 'held',
                )
                .map((row) => ({
                  ...(row.inputValues ?? row.values),
                  _row: row.row,
                })),
              null,
              2,
            )
        }
        footer={<Link to="/jobs">{t('history')}</Link>}
      >
        {selected && (
          <>
            <dl>
              <dt>{t('jobId')}</dt>
              <dd>{selected.id}</dd>
              <dt>{t('sourceSystem')}</dt>
              <dd>{selected.provenance?.sourceId}</dd>
              <dt>{t('ruleVersion')}</dt>
              <dd>
                {selected.provenance?.mappingVersion ?? selected.baseVersion}
              </dd>
              <dt>{t('startedAt')}</dt>
              <dd>{date(selected.createdAt ?? selected.updatedAt)}</dd>
              <dt>{t('finishedAt')}</dt>
              <dd>{date(selected.completedAt)}</dd>
              <dt>{t('actor')}</dt>
              <dd>{selected.createdBy}</dd>
            </dl>
            <DataTable
              tableId="integration-history-2"
              rows={selected.rows}
              rowKey={(row) => row.row}
              columns={[
                { key: 'row', label: t('row') },
                {
                  key: 'values',
                  label: t('input'),
                  render: (row) => (
                    <pre>
                      {JSON.stringify(row.inputValues ?? row.values, null, 2)}
                    </pre>
                  ),
                },
                {
                  key: 'output',
                  label: t('output'),
                  render: (row) => (
                    <pre>
                      {JSON.stringify(
                        row.outputValues ??
                          (row.status === 'applied' ? row.values : null),
                        null,
                        2,
                      )}
                    </pre>
                  ),
                },
                {
                  key: 'sourceSystem',
                  label: t('sourceSystem'),
                  render: (row) => row.provenance?.sourceSystem,
                },
                {
                  key: 'sourceLocation',
                  label: t('sourceLocation'),
                  render: (row) => row.provenance?.sourceLocation,
                },
                {
                  key: 'targetId',
                  label: t('targetId'),
                  render: (row) => row.provenance?.targetId,
                },
                {
                  key: 'importedAt',
                  label: t('importedAt'),
                  render: (row) => date(row.provenance?.importedAt),
                },
                {
                  key: 'status',
                  label: t('status'),
                  render: (row) => t(row.status),
                },
                {
                  key: 'errors',
                  label: t('errors'),
                  render: (row) =>
                    Object.entries(row.errors).map(([key, messages]) => (
                      <p key={key}>
                        {key}: {messages.join(', ')}
                      </p>
                    )),
                },
              ]}
            />
            {selected.errors.length > 0 && (
              <ErrorState
                title={t('errors')}
                description={selected.errors.join(', ')}
              />
            )}
            {(selected.status === 'failed' || selected.status === 'held') && (
              <Toolbar>
                <TextAreaField
                  label={t('retryRows')}
                  value={corrections}
                  onChange={setCorrections}
                  disabled={retry.isPending}
                />
                <Button
                  variant="primary"
                  pending={retry.isPending}
                  onClick={() => retry.mutate()}
                  data-control="integrations.T04"
                >
                  {t('retry')}
                </Button>
              </Toolbar>
            )}
            {error !== null && (
              <ErrorState
                title={t('error')}
                description={error instanceof Error ? error.message : undefined}
              />
            )}
          </>
        )}
      </Dialog>
    </Card>
  )
}
