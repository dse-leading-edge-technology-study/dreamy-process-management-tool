import { ProcessIcon } from './ProcessIcon'
import { processProgressText } from './progressText'
import { useContext, useEffect, useRef, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  useApi,
  useProcessIcons,
  useCollection,
  useCollectionPages,
  invalidateFresh,
} from '../../shared/api'
import type {
  AttributeValue,
  DuplicateProcessInput,
  Process,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { withAssigneeLabels } from './assigneeLabels'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  Button,
  Card,
  CheckboxField,
  ConfirmDialog,
  Dialog,
  ErrorState,
  Field,
  SelectField,
  StatusBadge,
  Toolbar,
} from '../../shared/ui'
import { ProcessEditor } from './ProcessEditor'
import { ApiFeedback } from './ApiFeedback'
import {
  ProcessDocumentsContext,
  type ProcessDocumentsSlot,
} from './documentsSlot'
import { ProcessRelations } from './ProcessRelations'
import { ProcessAllocations } from './ProcessAllocations'
import { ProcessHistory } from './ProcessHistory'
import { ActualReleaseDialog } from './ActualReleaseDialog'
export { ProcessDocumentsContext } from './documentsSlot'
export type { ProcessDocumentsSlot } from './documentsSlot'
import styles from './processes.module.css'
import { AggregatedMark } from './AggregatedMark'

function ProcessDocuments(props: Parameters<ProcessDocumentsSlot>[0]) {
  const renderer = useContext(ProcessDocumentsContext)
  return renderer?.(props) ?? null
}

export interface ProcessDetailProps {
  process: Process
  onClose: () => void
  modal?: boolean
  onChanged?: (process: Process) => void
  startEditing?: boolean
  initialAction?: 'edit' | 'duplicate' | 'delete'
  draft?: Record<string, AttributeValue>
  readOnly?: boolean
}
export function ProcessDetail({
  process,
  onClose,
  modal = false,
  onChanged,
  startEditing = false,
  initialAction,
  draft,
  readOnly = false,
}: ProcessDetailProps) {
  const { t, i18n } = useTranslation('processDetail')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const formats = useDisplayPreferences()
  const icons = useProcessIcons()
  const api = useApi(),
    client = useQueryClient()
  const [editing, setEditing] = useState(
    startEditing || initialAction === 'edit',
  )
  const [confirming, setConfirming] = useState(initialAction === 'delete')
  const [duplicating, setDuplicating] = useState(initialAction === 'duplicate')
  const [releasing, setReleasing] = useState(false)
  const resources = useCollectionPages('resources', {
    projectId: process.projectId,
  })
  const metadata = useQuery({
    select: (data) => withAssigneeLabels(data, resources.data),
    queryKey: ['process-metadata', process.projectId],
    queryFn: () => api.getProcessMetadata(process.projectId),
  })
  const related = useCollection('processes', {
    projectId: process.projectId,
    includeDeleted: true,
  })
  const pendingChanges = useCollection('changes', {
    projectId: process.projectId,
    status: 'pending',
  })
  const referenceLoadFailed =
    icons.isError || metadata.isError || related.isError || resources.isError
  const retryReferenceQueries = () => {
    if (icons.isError) void icons.refetch()
    if (metadata.isError) void metadata.refetch()
    if (related.isError) void related.refetch()
    if (resources.isError) void resources.refetch()
  }
  const summary = useRef<HTMLDivElement>(null)
  const refocusSummary = useRef(false)
  const confirmMarker = useRef<HTMLSpanElement>(null)
  const extendedChanged = async (saved: Process) => {
    await invalidateFresh(client, { queryKey: ['workspace'] })
    await invalidateFresh(client, {
      queryKey: ['process-history', process.id],
    })
    onChanged?.(saved)
  }
  const canEdit =
    !readOnly &&
    !process.deletedAt &&
    (process.permissions?.canEdit ?? metadata.data?.canEdit)
  const canDelete =
    !readOnly && (process.permissions?.canDelete ?? metadata.data?.canDelete)
  const change = useMutation({
    mutationFn: () =>
      process.deletedAt
        ? api.restore('processes', process.id, process.version)
        : api.delete('processes', process.id, process.version),
    onSuccess: async (result) => {
      await invalidateFresh(client, { queryKey: ['workspace'] })
      onChanged?.(result)
      refocusSummary.current = true
      setConfirming(false)
    },
    retry: false,
  })
  // The opener unmounts when deletedAt flips, so land on the stable summary region once the dialog is gone.
  useEffect(() => {
    if (confirming || !refocusSummary.current) return
    refocusSummary.current = false
    // Wait until the dialog (and React Aria's own focus restore) is really gone.
    let frame = 0
    let tries = 0
    const settle = () => {
      // Only the confirm dialog's own content matters; a parent dialog stays open.
      if (confirmMarker.current?.isConnected && tries++ < 60) {
        frame = requestAnimationFrame(settle)
        return
      }
      summary.current?.scrollIntoView?.({ block: 'nearest' })
      summary.current?.focus({ preventScroll: true })
    }
    frame = requestAnimationFrame(settle)
    return () => cancelAnimationFrame(frame)
  }, [confirming])
  const children =
    related.data?.items.filter(
      (row) => row.parentId === process.id && !row.deletedAt,
    ) ?? []
  const type = metadata.data?.processTypes.find(
    (type) => type.id === process.typeCode,
  )
  const displayResources = (ids: string[]) =>
    ids
      .map((id) => {
        const resource = resources.data?.find((resource) => resource.id === id)
        return (
          resource?.names[locale] ||
          resource?.names.ja ||
          referenceFallback(resources.isPending, resources.isError)
        )
      })
      .join(', ') || t('none')
  const displayAssignees = (ids: string[]) =>
    ids
      .map((id) => {
        const person = metadata.data?.assignees?.find(
          (person) => person.id === id,
        )
        return (
          person?.names[locale] ||
          person?.names.ja ||
          referenceFallback(metadata.isPending, metadata.isError)
        )
      })
      .join(', ') || t('none')
  const referenceFallback = (
    isPending: boolean,
    isError: boolean,
    fallback = t('unavailableTarget'),
  ) =>
    isPending ? t('loading') : isError ? t('referenceLoadFailed') : fallback
  const actions = (
    <Toolbar>
      <Button
        variant="primary"
        disabled={!canEdit}
        disabledReason={t(
          `common:disabledReasons.${readOnly ? 'readOnly' : process.deletedAt ? 'deleted' : 'permission'}`,
        )}
        onClick={() => setEditing(true)}
      >
        {t('edit')}
      </Button>
      <Button
        disabled={!canEdit}
        disabledReason={t(
          `common:disabledReasons.${readOnly ? 'readOnly' : process.deletedAt ? 'deleted' : 'permission'}`,
        )}
        onClick={() => setDuplicating(true)}
      >
        {t('duplicate')}
      </Button>
      {process.deletedAt && (
        <Button
          variant="secondary"
          disabled={!canDelete}
          disabledReason={t(
            `common:disabledReasons.${readOnly ? 'readOnly' : 'permission'}`,
          )}
          onClick={() => setConfirming(true)}
        >
          {t('restore')}
        </Button>
      )}
      <Button onClick={onClose}>{t(modal ? 'close' : 'back')}</Button>
    </Toolbar>
  )
  const content = (
    <>
      <div
        ref={summary}
        className={styles.status}
        role="region"
        aria-label={`${process.code} ${process.name}`}
        tabIndex={-1}
      >
        <strong>
          <ProcessIcon process={process} catalog={icons.data} />
          {process.code} {process.name}
        </strong>
        <StatusBadge
          status={process.deletedAt ? 'deleted' : process.status}
          label={
            process.deletedAt
              ? t('deleted')
              : t(`statuses.${process.status}`, { ns: 'processes' })
          }
        />
        {process.aggregated && !process.deletedAt && (
          <AggregatedMark label={t('aggregated')} />
        )}
        <span>
          {t('version')} {formats.formatNumber(process.version)}
        </span>
        {pendingChanges.data?.items.some((change) =>
          change.diffs.some((diff) => diff.entityId === process.id),
        ) && (
          <StatusBadge
            status="pending"
            label={t('pending', { ns: 'processes' })}
          />
        )}
      </div>
      {actions}
      {referenceLoadFailed && (
        <ErrorState
          title={t('referenceLoadFailed')}
          description={t('referenceLoadError')}
          onRetry={retryReferenceQueries}
        />
      )}
      <dl className={styles.detail}>
        <dt>{t('type')}</dt>
        <dd aria-busy={metadata.isPending && Boolean(process.typeCode)}>
          {type
            ? type.names[locale] || type.names.ja
            : process.typeCode
              ? referenceFallback(
                  metadata.isPending,
                  metadata.isError,
                  t('none'),
                )
              : t('none')}
        </dd>
        <dt>{t('description')}</dt>
        <dd>{process.description || '—'}</dd>
        <dt>{t('parent')}</dt>
        <dd aria-busy={related.isPending && Boolean(process.parentId)}>
          {process.parentId
            ? (related.data?.items.find((row) => row.id === process.parentId)
                ?.name ??
              referenceFallback(related.isPending, related.isError, t('none')))
            : t('none')}
        </dd>
        <dt>{t('startDate')}</dt>
        <dd>
          {process.startDate
            ? formats.formatDate(process.startDate)
            : t('unscheduled')}
        </dd>
        <dt>{t('endDate')}</dt>
        <dd>
          {process.endDate
            ? formats.formatDate(process.endDate)
            : t('unscheduled')}
        </dd>
        <dt>{t('actualStartDate')}</dt>
        <dd>
          {process.actualStartDate
            ? formats.formatDate(process.actualStartDate)
            : '—'}
        </dd>
        <dt>{t('dueDate')}</dt>
        <dd>{process.dueDate ? formats.formatDate(process.dueDate) : '—'}</dd>
        <dt>{t('actualEndDate')}</dt>
        <dd>
          {process.actualEndDate
            ? formats.formatDate(process.actualEndDate)
            : '—'}
        </dd>
        <dt>{t('progress')}</dt>
        <dd>
          {processProgressText(process, formats)}
          {process.aggregated && <AggregatedMark label={t('aggregated')} />}
        </dd>
        <dt>{t('effort')}</dt>
        <dd>
          {process.effort == null
            ? '—'
            : `${formats.formatNumber(process.effort)} ${process.unit}`}
        </dd>
        <dt>{t('assignees')}</dt>
        <dd aria-busy={metadata.isPending && process.assigneeIds.length > 0}>
          {displayAssignees(process.assigneeIds)}
        </dd>
        <dt>{t('resources')}</dt>
        <dd aria-busy={resources.isPending && process.resourceIds.length > 0}>
          {displayResources(process.resourceIds)}
        </dd>
        <dt>{t('owner')}</dt>
        <dd aria-busy={metadata.isPending && Boolean(process.responsibleId)}>
          {process.responsibleId
            ? metadata.data?.assignees?.find(
                (person) => person.id === process.responsibleId,
              )?.names[locale] ||
              metadata.data?.assignees?.find(
                (person) => person.id === process.responsibleId,
              )?.names.ja ||
              referenceFallback(metadata.isPending, metadata.isError, t('none'))
            : t('none')}
        </dd>
        <dt>{t('barColor')}</dt>
        <dd>{process.barColor ?? t('defaultColor', { ns: 'processes' })}</dd>
        <dt>{t('fixed')}</dt>
        <dd>
          {t(process.fixed ? 'booleanTrue' : 'booleanFalse', {
            ns: 'processes',
          })}
        </dd>
        <dt>{t('milestone')}</dt>
        <dd>
          {t(process.milestone ? 'booleanTrue' : 'booleanFalse', {
            ns: 'processes',
          })}
        </dd>
        {(metadata.data?.attributes ?? []).map((definition) => {
          const value = process.attributes[definition.id]
          const option =
            definition.type === 'select'
              ? definition.options?.find((option) => option.code === value)
              : undefined
          return (
            <div key={definition.id} style={{ display: 'contents' }}>
              <dt>{definition.names[locale] || definition.names.ja}</dt>
              <dd>
                {value == null
                  ? '—'
                  : typeof value === 'boolean'
                    ? t(value ? 'booleanTrue' : 'booleanFalse', {
                        ns: 'processes',
                      })
                    : definition.type === 'select'
                      ? option?.names[locale] ||
                        option?.names.ja ||
                        t('unavailableTarget')
                      : typeof value === 'number'
                        ? formats.formatNumber(value)
                        : definition.type === 'date' &&
                            typeof value === 'string'
                          ? formats.formatDate(value)
                          : String(value)}
              </dd>
            </div>
          )
        })}
      </dl>
      {(process.actualStartDate ||
        process.actualEndDate ||
        process.fixed ||
        process.status === 'completed') && (
        <Button
          disabled={
            readOnly ||
            !metadata.data?.actualRelease?.canRequest ||
            Boolean(process.deletedAt)
          }
          disabledReason={t(
            `common:disabledReasons.${readOnly ? 'readOnly' : process.deletedAt ? 'deleted' : 'permission'}`,
          )}
          onClick={() => setReleasing(true)}
        >
          {t('actualRelease')}
        </Button>
      )}
      <ProcessRelations
        process={process}
        metadata={metadata.data}
        readOnly={readOnly}
        onChanged={extendedChanged}
      />
      <ProcessAllocations
        process={process}
        metadata={metadata.data}
        readOnly={readOnly}
        onChanged={extendedChanged}
      />
      <ProcessHistory process={process} metadata={metadata.data} />
      <Card title={t('dependencies')}>
        <ul>
          {process.dependencies.map((id) => (
            <li key={id}>
              {related.data?.items.find((row) => row.id === id)?.name ?? id}
              {process.dependencyLinks?.find(
                (link) => link.processId === id,
              ) && (
                <>
                  {' '}
                  ·{' '}
                  {
                    process.dependencyLinks.find(
                      (link) => link.processId === id,
                    )?.type
                  }{' '}
                  ·{' '}
                  {
                    process.dependencyLinks.find(
                      (link) => link.processId === id,
                    )?.lag
                  }
                </>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <ProcessDocuments
        projectId={process.projectId}
        processId={process.id}
        readOnly={readOnly}
        onBack={() => {
          summary.current?.scrollIntoView?.({ block: 'start' })
          summary.current?.focus({ preventScroll: true })
        }}
      />
      <ApiFeedback error={change.error} />
      {!process.deletedAt && (
        <Card title={t('dangerZone')}>
          <p>{t('recoveryNote')}</p>
          <Button
            variant="danger"
            disabled={!canDelete}
            disabledReason={t(
              `common:disabledReasons.${readOnly ? 'readOnly' : 'permission'}`,
            )}
            onClick={() => setConfirming(true)}
          >
            {t('delete')}
          </Button>
        </Card>
      )}
      <ConfirmDialog
        title={t(process.deletedAt ? 'restoreTitle' : 'deleteTitle')}
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => change.mutate()}
        pending={change.isPending}
        danger={!process.deletedAt}
        confirmLabel={t(process.deletedAt ? 'restore' : 'delete')}
      >
        <span ref={confirmMarker} hidden />
        <p>{t('deleteWarning')}</p>
        {!process.deletedAt && <p>{t('recoveryNote')}</p>}
        {children.length > 0 && (
          <p>{t('childrenWarning', { count: children.length })}</p>
        )}
        <ul>
          {children.map((child) => (
            <li key={child.id}>
              {child.code} {child.name}
            </li>
          ))}
        </ul>
        <ApiFeedback error={change.error} />
      </ConfirmDialog>
      {editing && (
        <ProcessEditor
          projectId={process.projectId}
          process={process}
          draft={draft}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            onChanged?.(saved)
            setEditing(false)
          }}
        />
      )}
      {releasing && metadata.data && (
        <ActualReleaseDialog
          process={process}
          metadata={metadata.data}
          onClose={() => setReleasing(false)}
          onAccepted={() => {
            void invalidateFresh(client, { queryKey: ['workspace'] })
            void invalidateFresh(client, {
              queryKey: ['process-history', process.id],
            })
          }}
        />
      )}
      {duplicating && (
        <DuplicateDialog
          keepDates={metadata.data?.allocations?.keepDates === true}
          process={process}
          onClose={() => setDuplicating(false)}
          onSaved={(saved) => {
            onChanged?.(saved)
            setDuplicating(false)
          }}
        />
      )}
    </>
  )
  return modal ? (
    <Dialog open title={t('title')} onClose={onClose}>
      {content}
    </Dialog>
  ) : (
    <div className={styles.workspace}>{content}</div>
  )
}
function DuplicateDialog({
  process,
  keepDates,
  onClose,
  onSaved,
}: {
  keepDates: boolean
  process: Process
  onClose: () => void
  onSaved: (process: Process) => void
}) {
  const { t, i18n } = useTranslation('processDetail')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const api = useApi(),
    client = useQueryClient()
  const projects = useCollection('projects')
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const {
    control,
    handleSubmit,
    formState: { isDirty },
  } = useForm<DuplicateProcessInput>({
    defaultValues: {
      processId: process.id,
      version: process.version,
      name: process.name,
      includeChildren: false,
      targetProjectId: process.projectId,
      baseDate: process.startDate,
      copyDependencies: false,
      copyResources: false,
      copyDocuments: false,
      copyComments: false,
      copyActuals: false,
      orderNumber: '',
      productionNumber: '',
    },
  })
  const [copyResources, baseDate] = useWatch({
    control,
    name: ['copyResources', 'baseDate'],
  })
  const mutation = useMutation({
    mutationFn: (input: DuplicateProcessInput) => api.duplicateProcess(input),
    onSuccess: async (saved) => {
      await invalidateFresh(client, { queryKey: ['workspace'] })
      onSaved(saved)
    },
    retry: false,
  })
  const submit = handleSubmit((input) => mutation.mutate(input))
  const cancel = () => {
    if (isDirty) setConfirmingCancel(true)
    else onClose()
  }
  return (
    <Dialog
      open
      title={t('duplicateTitle')}
      dirty={isDirty}
      onClose={mutation.isPending ? () => {} : onClose}
      footer={
        <>
          <Button
            disabled={mutation.isPending}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={cancel}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="primary"
            pending={mutation.isPending}
            onClick={() => void submit()}
          >
            {t('duplicate')}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className={styles.form}>
        <Controller
          name="name"
          control={control}
          rules={{
            required: t('required'),
            validate: (value) => !!value.trim() || t('required'),
          }}
          render={({ field, fieldState }) => (
            <Field
              label={t('name')}
              value={field.value}
              onChange={field.onChange}
              required
              error={fieldState.error?.message}
            />
          )}
        />
        <Controller
          name="targetProjectId"
          control={control}
          rules={{ required: t('required') }}
          render={({ field }) => (
            <SelectField
              label={t('targetProject')}
              value={field.value ?? ''}
              onChange={field.onChange}
              options={(projects.data?.items ?? []).map((project) => ({
                value: project.id,
                label: project.names[locale] || project.names.ja,
              }))}
            />
          )}
        />
        <Controller
          name="baseDate"
          control={control}
          render={({ field }) => (
            <Field
              label={t('baseDate')}
              type="date"
              value={field.value ?? ''}
              onChange={field.onChange}
            />
          )}
        />
        <Controller
          name="orderNumber"
          control={control}
          render={({ field }) => (
            <Field
              label={t('orderNumber')}
              value={field.value ?? ''}
              onChange={field.onChange}
            />
          )}
        />
        <Controller
          name="productionNumber"
          control={control}
          render={({ field }) => (
            <Field
              label={t('productionNumber')}
              value={field.value ?? ''}
              onChange={field.onChange}
            />
          )}
        />
        {keepDates &&
          copyResources &&
          baseDate &&
          baseDate !== process.startDate && (
            <p role="status">{t('allocationCopyKept')}</p>
          )}
        {(
          [
            ['includeChildren', 'descendants'],
            ['copyDependencies', 'copyDependencies'],
            ['copyResources', 'copyResources'],
            ['copyDocuments', 'copyDocuments'],
            ['copyComments', 'copyComments'],
            ['copyActuals', 'copyActuals'],
          ] as const
        ).map(([name, label]) => (
          <Controller
            key={name}
            name={name}
            control={control}
            render={({ field }) => (
              <CheckboxField
                label={t(label)}
                checked={field.value ?? false}
                onChange={field.onChange}
              />
            )}
          />
        ))}
      </form>
      <ApiFeedback error={mutation.error} />
      <ConfirmDialog
        open={confirmingCancel}
        title={t('discardTitle', { ns: 'common' })}
        onClose={() => setConfirmingCancel(false)}
        onConfirm={onClose}
        confirmLabel={t('discard', { ns: 'common' })}
        cancelLabel={t('keepEditing', { ns: 'common' })}
        danger
      >
        {t('discardDescription', { ns: 'common' })}
      </ConfirmDialog>
    </Dialog>
  )
}
