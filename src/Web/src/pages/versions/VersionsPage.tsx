import { useState } from 'react'
import styles from './versions.module.css'
import { useMutation } from '@tanstack/react-query'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ApiError, useApi, useCollection, useEntity } from '../../shared/api'
import type { ChangeDiff, Version, VersionEdit } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  Card,
  CheckboxField,
  DataTable,
  Dialog,
  Field,
  PageHeader,
  SelectField,
  StatusBadge,
  Toolbar,
} from '../../shared/ui'
import { Failure } from '../../features/governance/Failure'
import { formatValue } from '../../features/governance/format'
import { useDisplayPreferences } from '../../shared/hooks'
import { Receipt } from '../../features/governance/Receipt'
import { flattenDiffs } from '../../features/versions/comparison'
import { VersionMetadata } from '../../features/versions/VersionMetadata'
import { RestoreDialog } from '../../features/versions/RestoreDialog'
import {
  exportComparison,
  decodeDownload,
  downloadFile,
} from '../../features/documents/exports'
import { waitForJob } from '../../features/jobs/waitForJob'
import { useFieldLabel } from '../../features/governance/useFieldLabel'
import {
  VersionApproval,
  VersionApprovalTime,
} from '../../features/versions/VersionApproval'

export default function VersionsPage() {
  const { id: projectId = '' } = useParams()
  return <VersionsWorkspace key={projectId} projectId={projectId} />
}

function VersionsWorkspace({ projectId }: { projectId: string }) {
  const { t, i18n } = useTranslation('versions')
  const api = useApi()
  const [params, setParams] = useSearchParams()
  const project = useEntity('projects', projectId)
  const showAutomatic = params.get('automatic') === '1'
  const versions = useCollection('versions', {
    keyVersionsOnly: !showAutomatic,
    projectId,
    sort: 'number',
    direction: 'desc',
    cursor: params.get('cursor') ?? undefined,
  })
  const display = useDisplayPreferences()
  const leftId = params.get('left') ?? ''
  const rightId = params.get('right') ?? ''
  const leftVersion = useEntity('versions', leftId || undefined)
  const rightVersion = useEntity('versions', rightId || undefined)
  const [comparison, setComparison] = useState<{
    left: string
    right: string
    diffs: ChangeDiff[]
    calculatedAt: string
  } | null>(null)
  const fieldLabel = useFieldLabel(projectId, comparison?.diffs)
  const [search, setSearch] = useState('')
  const [detailId, setDetailId] = useState<string | null>(null)
  const [metadataId, setMetadataId] = useState<string | null>(null)
  const [finalizeId, setFinalizeId] = useState<string | null>(null)
  const [restoreId, setRestoreId] = useState<string | null>(null)
  const [exportOperationId, setExportOperationId] = useState<string | null>(
    null,
  )
  const selectedVersion = useEntity('versions', detailId ?? undefined)
  const compare = useMutation({
    mutationFn: async ({ left, right }: { left: string; right: string }) => ({
      left,
      right,
      diffs: await api.compareVersions(projectId, left, right),
      calculatedAt:
        versions.data?.calculatedAt ?? project.data?.updatedAt ?? '',
    }),
    onSuccess: setComparison,
    retry: false,
  })
  const exportResult = useMutation({
    mutationFn: async (operationId: string) => {
      const file = await exportComparison(comparison!.diffs, {
        locale: i18n.language === 'en' ? 'en' : 'ja',
        format: 'xlsx',
        baseline: `${comparison!.left} → ${comparison!.right}`,
        calculatedAt: comparison!.calculatedAt,
      })
      const job = await api.createExport({
        projectId,
        name: t('output'),
        format: 'xlsx',
        content: file.content,
        contentEncoding: 'base64',
        fileName: file.fileName,
        mediaType: file.mediaType,
        idempotencyKey: operationId,
      })
      await waitForJob(api, job.id)
      const downloaded = await api.downloadJob(job.id)
      downloadFile(decodeDownload(downloaded))
    },
    retry: false,
  })
  const receiptDownload = useMutation({
    mutationFn: async (jobId: string) => {
      await waitForJob(api, jobId)
      downloadFile(decodeDownload(await api.downloadJob(jobId)))
    },
    onSuccess: () => exportResult.reset(),
    retry: false,
  })
  const validComparison =
    comparison?.left === leftId && comparison?.right === rightId
  const rows = validComparison
    ? flattenDiffs(comparison.diffs).filter((row) =>
        `${row.entityId} ${row.field}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      )
    : []
  const optionVersions = new Map(
    (versions.data?.items ?? []).map((version) => [version.id, version]),
  )
  for (const version of [leftVersion.data, rightVersion.data])
    if (version) optionVersions.set(version.id, version)
  const versionName = (version: Version) =>
    i18n.language === 'en' ? version.name : version.names.ja || version.name
  const editTarget = (edit: VersionEdit) =>
    [edit.code, edit.name].filter(Boolean).join(' ')
  const editFields = (edit: VersionEdit) =>
    [...new Set(edit.fields.map((key) => fieldLabel(key)))].join(
      i18n.language === 'en' ? ', ' : '、',
    )
  const edit = selectedVersion.data?.edit
  const options = [...optionVersions.values()].map((version) => ({
    value: version.id,
    label: `${version.number} — ${versionName(version)}`,
  }))
  const choose = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    next.set(key, value)
    setParams(next)
    compare.reset()
    exportResult.reset()
    setComparison(null)
  }
  const unknownExport =
    exportResult.error instanceof ApiError &&
    exportResult.error.problem.code === 'result-unknown'
  const reload = () => {
    void Promise.all([project.refetch(), versions.refetch()]).then(
      (results) => {
        if (!unknownExport && results.every((result) => !result.error))
          exportResult.reset()
      },
    )
  }
  const value = (entry: unknown) =>
    formatValue(entry, t('unset'), display.language, display.preferences)
  const tagsLabel = (tags: string[]) =>
    tags.map((tag) => (tag === 'initial' ? t('initialTag') : tag)).join(', ')
  const frozen =
    compare.isPending || exportResult.isPending || receiptDownload.isPending
  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={
          project.data &&
          (project.data.names[i18n.language === 'en' ? 'en' : 'ja'] ||
            project.data.name)
        }
        actions={<Button onClick={reload}>{t('refresh')}</Button>}
      >
        <Toolbar>
          <SelectField
            label={t('left')}
            required
            value={leftId}
            onChange={(value) => choose('left', value)}
            options={options}
            disabled={frozen}
          />
          <SelectField
            label={t('right')}
            required
            value={rightId}
            onChange={(value) => choose('right', value)}
            options={options}
            disabled={frozen}
            error={leftId && leftId === rightId ? t('different') : undefined}
          />
          <Button
            variant="primary"
            pending={compare.isPending}
            disabled={!leftId || !rightId || leftId === rightId || frozen}
            disabledReason={t(
              `common:disabledReasons.${frozen ? 'pending' : 'compare'}`,
            )}
            onClick={() => compare.mutate({ left: leftId, right: rightId })}
          >
            {t('compare')}
          </Button>
          <Button
            pending={exportResult.isPending}
            disabled={!validComparison || frozen || Boolean(exportResult.error)}
            disabledReason={t(
              `common:disabledReasons.${frozen ? 'pending' : exportResult.error ? 'receipt' : 'export'}`,
            )}
            onClick={() => {
              const operationId = crypto.randomUUID()
              setExportOperationId(operationId)
              exportResult.mutate(operationId)
            }}
          >
            {t('excel')}
          </Button>
        </Toolbar>
      </PageHeader>
      {(project.isPending || versions.isPending) && (
        <p role="status">{t('loading')}</p>
      )}
      {(project.error || versions.error) && (
        <Failure error={project.error ?? versions.error} onReload={reload} />
      )}
      {compare.error && <Failure error={compare.error} onReload={reload} />}
      {exportResult.error && (
        <Failure error={exportResult.error} onReload={reload} />
      )}
      {receiptDownload.error && (
        <Failure error={receiptDownload.error} onReload={reload} />
      )}
      {exportResult.error && exportOperationId && (
        <Receipt
          operationId={exportOperationId}
          onNotFound={() => exportResult.reset()}
          onAccepted={(receipt) => {
            if (receipt.result && 'fileName' in receipt.result)
              receiptDownload.mutate(receipt.result.id)
          }}
        />
      )}
      {versions.data && (
        <Card
          title={t('version')}
          actions={
            <CheckboxField
              label={t('showAutomatic')}
              checked={showAutomatic}
              onChange={(checked) => {
                const next = new URLSearchParams(params)
                next.delete('cursor')
                if (checked) next.set('automatic', '1')
                else next.delete('automatic')
                setParams(next)
              }}
            />
          }
        >
          <DataTable
            tableId="versions-1"
            rows={versions.data.items}
            rowKey={(row) => row.id}
            onRowClick={(row) => setDetailId(row.id)}
            columns={[
              {
                key: 'number',
                label: t('version'),
                kind: 'number',
                sortable: true,
              },
              {
                key: 'name',
                label: t('name'),
                kind: 'name',
                minWidth: 120,
                whiteSpace: 'nowrap',
                sortable: true,
                render: versionName,
                sortValue: versionName,
              },
              ...(showAutomatic || versions.data.items.some((row) => row.edit)
                ? [
                    {
                      key: 'edit',
                      label: t('editSummary'),
                      minWidth: 260,
                      whiteSpace: 'normal' as const,
                      render: (row: Version) =>
                        row.edit ? (
                          <>
                            <div>
                              {row.edit.actorName} ·{' '}
                              {t(`editAction.${row.edit.action}`)}
                            </div>
                            <div>
                              {[editTarget(row.edit), editFields(row.edit)]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </>
                        ) : (
                          '—'
                        ),
                    },
                  ]
                : []),
              {
                key: 'baseline',
                label: t('baseline'),
                render: (row) =>
                  row.baseline ? (
                    <StatusBadge status="approved" label={t('baseline')} />
                  ) : (
                    '—'
                  ),
              },
              {
                key: 'tags',
                label: t('tags'),
                minWidth: 80,
                render: (row) => tagsLabel(row.tags),
              },
              {
                key: 'approvedBy',
                label: t('approval'),
                minWidth: 144,
                render: (row) => <VersionApproval version={row} />,
              },
              {
                key: 'approvedAt',
                label: t('approvedAt'),
                kind: 'date',
                render: (row) => <VersionApprovalTime version={row} />,
                sortable: true,
              },
              {
                key: 'updatedAt',
                label: t('time'),
                kind: 'date',
                render: (row) => display.formatDateTime(row.updatedAt),
                sortable: true,
              },
              {
                key: 'actions',
                label: t('actions'),
                kind: 'actions',
                render: (row) => (
                  <Toolbar style={{ flexWrap: 'nowrap' }}>
                    <Button
                      size="compact"
                      disabled={
                        !row.policy?.canSetBaseline &&
                        !row.policy?.canRename &&
                        !row.policy?.canTag
                      }
                      disabledReason={t('common:disabledReasons.permission')}
                      onClick={() => setMetadataId(row.id)}
                    >
                      {t('editMetadata')}
                    </Button>
                    <Button
                      size="compact"
                      disabled={!row.policy?.canSetBaseline}
                      disabledReason={t('common:disabledReasons.permission')}
                      onClick={() => setFinalizeId(row.id)}
                    >
                      {t('finalize')}
                    </Button>
                    <Button
                      size="compact"
                      disabled={!row.policy?.canRestore}
                      disabledReason={t('common:disabledReasons.restore')}
                      onClick={() => setRestoreId(row.id)}
                    >
                      {t('restore')}
                    </Button>
                  </Toolbar>
                ),
              },
            ]}
          />
          {versions.data.nextCursor && (
            <Button
              onClick={() => choose('cursor', versions.data!.nextCursor!)}
            >
              {t('next')}
            </Button>
          )}
          {params.has('cursor') && (
            <Button
              onClick={() => {
                const next = new URLSearchParams(params)
                next.delete('cursor')
                setParams(next)
              }}
            >
              {t('first')}
            </Button>
          )}
        </Card>
      )}
      {validComparison && (
        <Card title={t('output')}>
          <Field label={t('filter')} value={search} onChange={setSearch} />
          <DataTable
            tableId="versions-2"
            rows={rows}
            rowKey={(row) => row.id}
            columns={[
              {
                key: 'entityId',
                label: t('target'),
                sortable: true,
                render: (row) =>
                  row.resource === 'processes' ? (
                    <Link
                      to={`/projects/${projectId}/processes/${row.entityId}`}
                    >
                      {row.entityName
                        ? `${row.entityName} (${row.entityId})`
                        : row.entityId}
                    </Link>
                  ) : row.entityName ? (
                    `${row.entityName} (${row.entityId})`
                  ) : (
                    row.entityId
                  ),
              },
              {
                key: 'field',
                label: t('field'),
                sortable: true,
                render: (row) => fieldLabel(row.field),
              },
              {
                key: 'kind',
                label: t('kind'),
                sortable: true,
                render: (row) => t(row.kind),
              },
              {
                key: 'before',
                label: t('before'),
                sortable: true,
                sortValue: (row) =>
                  row.before === null || row.before === undefined
                    ? null
                    : typeof row.before === 'number'
                      ? row.before
                      : value(row.before),
                render: (row) => value(row.before),
              },
              {
                key: 'after',
                label: t('after'),
                sortable: true,
                sortValue: (row) =>
                  row.after === null || row.after === undefined
                    ? null
                    : typeof row.after === 'number'
                      ? row.after
                      : value(row.after),
                render: (row) => value(row.after),
              },
            ]}
          />
        </Card>
      )}
      {detailId && (
        <Dialog title={t('detail')} open onClose={() => setDetailId(null)}>
          {selectedVersion.isPending && <p role="status">{t('loading')}</p>}
          {selectedVersion.error && (
            <Failure
              error={selectedVersion.error}
              onReload={() => {
                void selectedVersion.refetch()
              }}
            />
          )}
          {selectedVersion.data && (
            <dl className={styles.details}>
              <dt>{t('version')}</dt>
              <dd>{selectedVersion.data.number}</dd>
              <dt>{t('name')}</dt>
              <dd>{versionName(selectedVersion.data)}</dd>
              {edit && (
                <>
                  <dt>{t('editor')}</dt>
                  <dd>{edit.actorName}</dd>
                  <dt>{t('editedAt')}</dt>
                  <dd>{display.formatDateTime(edit.occurredAt)}</dd>
                  <dt>{t('target')}</dt>
                  <dd>
                    {editTarget(edit)} · {t(`editAction.${edit.action}`)}
                  </dd>
                  {edit.fields.length > 0 && (
                    <>
                      <dt>{t('field')}</dt>
                      <dd>{editFields(edit)}</dd>
                    </>
                  )}
                  {edit.descriptionChange && (
                    <>
                      <dt>{t('descriptionBefore')}</dt>
                      <dd>{edit.descriptionChange.before || '—'}</dd>
                      <dt>{t('descriptionAfter')}</dt>
                      <dd>{edit.descriptionChange.after || '—'}</dd>
                    </>
                  )}
                  <dt>{t('editReason')}</dt>
                  <dd>{edit.reason || '—'}</dd>
                </>
              )}
              <dt>{t('description')}</dt>
              <dd>{selectedVersion.data.description || '—'}</dd>
              <dt>{t('tags')}</dt>
              <dd>{tagsLabel(selectedVersion.data.tags) || '—'}</dd>
              <dt>{t('approval')}</dt>
              <dd>
                <VersionApproval version={selectedVersion.data} />
              </dd>
              <dt>{t('approvedAt')}</dt>
              <dd>
                <VersionApprovalTime version={selectedVersion.data} />
              </dd>
            </dl>
          )}
        </Dialog>
      )}
      {metadataId && (
        <VersionMetadata
          key={metadataId}
          versionId={metadataId}
          onClose={() => setMetadataId(null)}
        />
      )}
      {finalizeId && (
        <VersionMetadata
          key={`finalize-${finalizeId}`}
          versionId={finalizeId}
          finalize
          onClose={() => setFinalizeId(null)}
        />
      )}
      {restoreId && (
        <RestoreDialog
          key={restoreId}
          projectId={projectId}
          versionId={restoreId}
          onClose={() => setRestoreId(null)}
        />
      )}
    </>
  )
}
