import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ApiError,
  useApi,
  useEntity,
  useSave,
  invalidateFresh,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  CheckboxField,
  Dialog,
  Field,
  TextAreaField,
  DataTable,
} from '../../shared/ui'
import { Failure } from '../governance/Failure'
import {
  inspectionErrors,
  scopedInspection,
} from '../../shared/api/planInspection'
import { usePlanInspection } from '../plan-inspection/usePlanInspection'
import { InspectionResults } from '../plan-inspection/PlanInspection'
import { Receipt } from '../governance/Receipt'

export function VersionMetadata({
  versionId,
  onClose,
  finalize = false,
}: {
  versionId: string
  onClose: () => void
  finalize?: boolean
}) {
  const version = useEntity('versions', versionId)
  const api = useApi()
  const cache = useQueryClient()
  const project = useEntity(
    'projects',
    finalize ? version.data?.projectId : undefined,
  )
  const { t, i18n } = useTranslation('versions')
  const save = useSave('versions')
  const [name, setName] = useState<string | null>(null)
  const [tags, setTags] = useState<string | null>(null)
  const [description, setDescription] = useState<string | null>(null)
  const [baseline, setBaseline] = useState<boolean | null>(null)
  const [validation, setValidation] = useState(false)
  const [processIds, setProcessIds] = useState<string[]>([])
  const [orderNumber, setOrderNumber] = useState('')
  const [operationId] = useState(() => crypto.randomUUID())
  const inspection = usePlanInspection(
    finalize ? version.data?.projectId : undefined,
    versionId,
  )
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const unit = version.data?.policy?.finalizationUnit
  const scope =
    unit === 'process'
      ? processIds
      : unit === 'order'
        ? version.data?.snapshot.processes
            .filter(
              (row) =>
                orderNumber.trim() &&
                row.attributes.orderNumber === orderNumber.trim(),
            )
            .map((row) => row.id)
        : undefined
  const report =
    inspection.data && !inspection.error && !inspection.isFetching
      ? scopedInspection(inspection.data, scope)
      : undefined
  const errors = report ? inspectionErrors(report) : []
  const checkKey = JSON.stringify([scope, errors])
  const confirmed = confirmation === checkKey
  const needsReview =
    finalize &&
    (!report ||
      (errors.length > 0 && (!report.allowFinalizeWithErrors || !confirmed)))
  const createVersion = useMutation({
    mutationFn: () =>
      api.finalizeVersion({
        projectId: version.data!.projectId,
        sourceVersionId: versionId,
        version: version.data!.version,
        baseVersion: project.data!.version,
        name: (name ?? '').trim(),
        tags: (tags ?? '')
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
        description: description ?? '',
        baseline: baseline ?? false,
        idempotencyKey: operationId,
        ...(confirmed && errors.length > 0 && { confirmedPlanErrors: errors }),
        ...(version.data?.policy?.finalizationUnit === 'process'
          ? { processIds }
          : {}),
        ...(version.data?.policy?.finalizationUnit === 'order'
          ? { orderNumber: orderNumber.trim() }
          : {}),
      }),
    onSuccess: async () => {
      await invalidateFresh(cache, { queryKey: ['workspace'] })
      onClose()
    },
    retry: false,
  })
  const pending = save.isPending || createVersion.isPending
  const error = save.error ?? createVersion.error
  const item = version.data
  const dirty =
    name !== null ||
    tags !== null ||
    description !== null ||
    baseline !== null ||
    processIds.length > 0 ||
    Boolean(orderNumber)
  const onSave = () => {
    if (!item) return
    const finalName = name ?? (finalize ? '' : item.name)
    if (
      (baseline ?? (finalize ? false : item.baseline)) &&
      item.policy?.baselineNameRequired &&
      !finalName.trim()
    ) {
      setValidation(true)
      return
    }
    if (finalize) {
      if (
        !project.data ||
        (item.policy?.finalizationUnit === 'process' && !processIds.length) ||
        (item.policy?.finalizationUnit === 'order' && !orderNumber.trim())
      ) {
        setValidation(true)
        return
      }
      if (!needsReview) createVersion.mutate()
      return
    }
    save.mutate(
      {
        id: item.id,
        input: {
          version: item.version,
          ...(name !== null && item.policy?.canRename
            ? {
                name: finalName.trim(),
                names: { ja: finalName.trim(), en: finalName.trim() },
              }
            : {}),
          ...(tags !== null && item.policy?.canTag
            ? {
                tags: tags
                  .split(',')
                  .map((tag) => tag.trim())
                  .filter(Boolean),
              }
            : {}),
          ...(description !== null && item.policy?.canRename
            ? { description }
            : {}),
          ...(baseline !== null && item.policy?.canSetBaseline
            ? { baseline }
            : {}),
        },
      },
      { onSuccess: onClose },
    )
  }
  return (
    <Dialog
      title={t(finalize ? 'finalize' : 'editMetadata')}
      open
      onClose={() => {
        if (!pending) onClose()
      }}
      dirty={dirty}
      footer={
        <>
          <Button
            disabled={pending}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={() => {
              void Promise.all([
                version.refetch(),
                ...(finalize ? [project.refetch(), inspection.refetch()] : []),
              ]).then((results) => {
                if (results.every((result) => !result.error)) {
                  setConfirmation(null)
                  save.reset()
                  if (!(
                    createVersion.error instanceof ApiError &&
                    createVersion.error.problem.code === 'result-unknown'
                  ))
                    createVersion.reset()
                }
              })
            }}
          >
            {t('refresh')}
          </Button>
          <Button
            variant="primary"
            pending={pending}
            disabled={
              !item ||
              !dirty ||
              Boolean(error) ||
              (finalize && !project.data) ||
              needsReview
            }
            disabledReason={
              needsReview
                ? t(
                    !report
                      ? 'common:disabledReasons.loading'
                      : report.allowFinalizeWithErrors
                        ? 'planInspection:confirmFirst'
                        : 'planInspection:blocked',
                  )
                : t(
                    `common:disabledReasons.${!item || (finalize && !project.data) ? 'loading' : error ? 'receipt' : 'unchanged'}`,
                  )
            }
            onClick={onSave}
          >
            {t('save')}
          </Button>
        </>
      }
    >
      {(version.isPending || (finalize && project.isPending)) && (
        <p role="status">{t('loading')}</p>
      )}
      {(version.error || error || (finalize && project.error)) && (
        <Failure
          error={version.error ?? error ?? project.error}
          onReload={() => {
            void version.refetch()
          }}
        />
      )}
      {error instanceof ApiError && error.problem.code.startsWith('plan-') && (
        <p role="alert">{t('planInspection:stale')}</p>
      )}
      {createVersion.error && (
        <Receipt
          operationId={operationId}
          onAccepted={() => {
            void invalidateFresh(cache, { queryKey: ['workspace'] })
            onClose()
          }}
          onNotFound={() => createVersion.reset()}
        />
      )}
      {item && (
        <>
          {item.policy?.finalizationUnit && (
            <p>
              {t('unit')}: {t(item.policy.finalizationUnit)}
            </p>
          )}
          <Field
            label={t('name')}
            value={name ?? (finalize ? '' : item.name)}
            onChange={setName}
            required={
              (baseline ?? (finalize ? false : item.baseline)) &&
              item.policy?.baselineNameRequired
            }
            disabled={!item.policy?.canRename || pending}
            error={validation ? t('required') : undefined}
          />
          <Field
            label={t('tags')}
            value={tags ?? (finalize ? '' : item.tags.join(', '))}
            onChange={setTags}
            disabled={!item.policy?.canTag || pending}
          />
          {item.tags.includes('initial') && <p>{t('initialTagHint')}</p>}
          <TextAreaField
            label={t('description')}
            value={description ?? (finalize ? '' : item.description)}
            onChange={setDescription}
            disabled={!item.policy?.canRename || pending}
          />
          <CheckboxField
            label={t('baseline')}
            checked={baseline ?? (finalize ? false : item.baseline)}
            onChange={setBaseline}
            disabled={!item.policy?.canSetBaseline || pending}
          />
          {finalize && item.policy?.finalizationUnit === 'process' && (
            <>
              <DataTable
                tableId="version-metadata"
                rows={item.snapshot.processes}
                rowKey={(row) => row.id}
                rowLabel={(row) =>
                  row.names[i18n.language === 'en' ? 'en' : 'ja'] || row.name
                }
                selectedIds={processIds}
                onSelectionChange={(ids) => setProcessIds(ids.map(String))}
                columns={[
                  {
                    key: 'name',
                    label: t('process'),
                    render: (row) =>
                      row.names[i18n.language === 'en' ? 'en' : 'ja'] ||
                      row.name,
                  },
                  { key: 'code', label: t('number') },
                ]}
              />
              {validation && !processIds.length && (
                <p role="alert">{t('required')}</p>
              )}
            </>
          )}
          {finalize && item.policy?.finalizationUnit === 'order' && (
            <Field
              label={t('orderNumber')}
              value={orderNumber}
              onChange={setOrderNumber}
              required
              disabled={pending}
              error={
                validation && !orderNumber.trim() ? t('required') : undefined
              }
            />
          )}
          {finalize && (
            <>
              {inspection.isFetching && (
                <p role="status">{t('planInspection:checking')}</p>
              )}
              {inspection.error && (
                <Failure
                  error={inspection.error}
                  onReload={() => void inspection.refetch()}
                />
              )}
              {report && (scope === undefined || scope.length > 0) && (
                <>
                  <h3>{t('planInspection:source')}</h3>
                  <InspectionResults report={report} />
                  {errors.length > 0 &&
                    (report.allowFinalizeWithErrors ? (
                      <CheckboxField
                        label={t('planInspection:confirm')}
                        checked={confirmed}
                        onChange={(checked) =>
                          setConfirmation(checked ? checkKey : null)
                        }
                        disabled={pending}
                      />
                    ) : (
                      <p role="alert">{t('planInspection:blocked')}</p>
                    ))}
                </>
              )}
            </>
          )}
        </>
      )}
    </Dialog>
  )
}
