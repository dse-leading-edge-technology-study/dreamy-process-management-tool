import { useState } from 'react'
import { useForm, Controller, useFieldArray, useWatch } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ApiError,
  useApi,
  useCollection,
  useCollectionPages,
  useEntity,
  invalidateFresh,
} from '../../shared/api'
import type {
  AttributeValue,
  Change,
  Process,
  ScheduleEdit,
  SchedulePreviewInput,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { withAssigneeLabels } from './assigneeLabels'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  Button,
  CheckboxField,
  ConfirmDialog,
  DataTable,
  Dialog,
  Field,
  SelectField,
  StatusBadge,
  TextAreaField,
  Toolbar,
} from '../../shared/ui'
import { daysBetween } from '../../shared/lib/dateOnly'
import { shiftDate, validateDates } from './workspace'
import { ApiFeedback } from './ApiFeedback'
import { AttributeField } from './AttributeField'
import { validateDefinition } from './validateDefinition'
import styles from './processes.module.css'

interface ChangeForm {
  method: string
  days: string
  startDate: string
  endDate: string
  reason: string
  cascade: boolean
  includeChildren: boolean
  skipHolidays: boolean
  excludeFixed: boolean
  aggregateParent: boolean
  dependencies: {
    processId: string
    predecessorId: string
    type: 'FS' | 'SS' | 'FF' | 'SF'
    lag: number
  }[]
  patchField: string
  patchValue: AttributeValue
  patchIds: string[]
}
export interface ChangeDialogProps {
  projectId: string
  processes: Process[]
  initialMethod?: 'attributes'
  initialEdits?: ScheduleEdit[]
  initialDays?: number
  initialDependency?: boolean
  onClose: () => void
  onAccepted: (change: Change) => void
}

function dependencyDraft(
  processId: string,
): ChangeForm['dependencies'][number] {
  return { processId, predecessorId: '', type: 'FS', lag: 0 }
}

export function ChangeDialog({
  projectId,
  processes,
  initialMethod,
  initialEdits,
  initialDays,
  initialDependency,
  onClose,
  onAccepted,
}: ChangeDialogProps) {
  const { t, i18n } = useTranslation('processDetail')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const api = useApi(),
    client = useQueryClient()
  const project = useEntity('projects', projectId)
  const related = useCollection('processes', { projectId })
  const resources = useCollectionPages('resources', { projectId })
  const display = useDisplayPreferences()
  const metadata = useQuery({
    select: (data) => withAssigneeLabels(data, resources.data),
    queryKey: ['process-metadata', projectId],
    queryFn: () => api.getProcessMetadata(projectId),
  })
  const fieldLabels: Record<string, string> = {
    startDate: 'startDate',
    endDate: 'endDate',
    dueDate: 'dueDate',
    actualStartDate: 'actualStartDate',
    actualEndDate: 'actualEndDate',
    name: 'name',
    names: 'name',
    code: 'code',
    description: 'description',
    status: 'status',
    progress: 'progress',
    effort: 'effort',
    assigneeIds: 'assignees',
    responsibleId: 'owner',
    resourceIds: 'resources',
    resourceAllocations: 'resourceAllocations',
    parentId: 'parent',
    attributes: 'attributes',
    barColor: 'barColor',
    fixed: 'fixed',
    milestone: 'milestone',
    typeId: 'type',
    typeCode: 'type',
    dependencies: 'dependencies',
    dependencyLinks: 'dependencies',
    predecessorIds: 'dependencies',
    predecessorId: 'dependencies',
    processId: 'target',
    type: 'dependencyType',
    lag: 'lag',
  }
  const fieldLabel = (field: string) => {
    const definition = metadata.data?.attributes.find(
      (attribute) => attribute.id === field,
    )
    return (
      definition?.names[locale] ||
      definition?.names.ja ||
      t(fieldLabels[field] ?? 'attributes')
    )
  }
  const displayValue = (field: string, value: unknown): string => {
    if (value == null) return '—'
    const definition = metadata.data?.attributes.find(
      (attribute) => attribute.id === field,
    )
    if (typeof value === 'string') {
      if (
        [
          'startDate',
          'endDate',
          'actualStartDate',
          'actualEndDate',
          'dueDate',
        ].includes(field) ||
        definition?.type === 'date'
      )
        return value ? display.formatDate(value) : '—'
      if (field === 'status')
        return t(`statuses.${value}`, { ns: 'processes', defaultValue: value })
      if (['assigneeIds', 'responsibleId'].includes(field)) {
        const person = metadata.data?.assignees?.find(
          (person) => person.id === value,
        )
        return person?.names[locale] || person?.names.ja || '—'
      }
      if (field === 'resourceIds') {
        const resource = resources.data?.find(
          (resource) => resource.id === value,
        )
        return resource?.names[locale] || resource?.names.ja || '—'
      }
      if (
        [
          'parentId',
          'processId',
          'predecessorId',
          'predecessorIds',
          'dependencies',
        ].includes(field)
      )
        return (
          related.data?.items.find((process) => process.id === value)?.name ??
          '—'
        )
      if (definition?.type === 'select') {
        const option = definition.options?.find(
          (option) => option.code === value,
        )
        return (
          option?.names[locale] || option?.names.ja || t('unavailableTarget')
        )
      }
      return value
    }
    if (typeof value === 'boolean')
      return t(value ? 'booleanTrue' : 'booleanFalse', { ns: 'processes' })
    if (Array.isArray(value))
      return value.map((item) => displayValue(field, item)).join(', ') || '—'
    if (
      field === 'resourceAllocations' &&
      typeof value === 'object' &&
      'resourceId' in value &&
      'effectiveStartDate' in value &&
      'effectiveEndDate' in value
    )
      return [
        displayValue('resourceIds', value.resourceId),
        displayValue('startDate', value.effectiveStartDate),
        '–',
        displayValue('endDate', value.effectiveEndDate),
      ].join(' ')
    if (typeof value === 'object')
      return (
        Object.entries(value)
          .map(
            ([key, item]) => `${fieldLabel(key)}: ${displayValue(key, item)}`,
          )
          .join(' · ') || '—'
      )
    return typeof value === 'number'
      ? display.formatNumber(value)
      : String(value)
  }
  const [preview, setPreview] = useState<Change>()
  const [operationId, setOperationId] = useState(() => crypto.randomUUID())
  const [previewValues, setPreviewValues] = useState<string>()
  const [receiptError, setReceiptError] = useState<unknown>()
  const [receiptStatus, setReceiptStatus] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)
  const {
    control,
    handleSubmit,
    setValue,
    formState: { isDirty },
  } = useForm<ChangeForm>({
    defaultValues: {
      method: initialMethod ?? (initialEdits ? 'date' : 'days'),
      days: initialDependency ? '0' : (initialDays?.toString() ?? ''),
      startDate: initialEdits?.[0]?.startDate ?? processes[0]?.startDate ?? '',
      endDate: initialEdits?.[0]?.endDate ?? processes[0]?.endDate ?? '',
      reason: '',
      cascade: true,
      includeChildren: false,
      skipHolidays: false,
      excludeFixed: true,
      aggregateParent: true,
      dependencies:
        initialDependency && processes[0]
          ? [dependencyDraft(processes[0].id)]
          : [],
      patchField: 'status',
      patchValue: 'not-started',
      patchIds: [],
    },
  })
  const dependencyFields = useFieldArray({ control, name: 'dependencies' })
  const values = useWatch({ control, compute: (values: ChangeForm) => values })
  const currentFingerprint = JSON.stringify(values)
  const eligiblePreview =
    preview && previewValues === currentFingerprint && preview.diffs.length > 0
  const previewMutation = useMutation({
    mutationFn: async (form: ChangeForm) => {
      const latest = await api.get('projects', projectId)
      const days = form.method === 'days' ? Number(form.days) : 0
      const edits =
        form.method === 'attributes'
          ? []
          : form.method === 'date' &&
              initialEdits &&
              form.startDate === initialEdits[0]?.startDate &&
              form.endDate === initialEdits[0]?.endDate
            ? initialEdits
            : processes.map((process, index) => ({
                processId: process.id,
                startDate:
                  form.method === 'days'
                    ? shiftDate(process.startDate, days)
                    : index === 0
                      ? form.startDate
                      : shiftDate(
                          process.startDate,
                          daysBetween(processes[0].startDate, form.startDate),
                        ),
                endDate:
                  form.method === 'days'
                    ? shiftDate(process.endDate, days)
                    : index === 0
                      ? form.endDate
                      : shiftDate(
                          process.endDate,
                          daysBetween(processes[0].startDate, form.startDate),
                        ),
              }))
      const patches: SchedulePreviewInput['patches'] = []
      if (form.method === 'attributes')
        for (const process of processes) {
          const changes: NonNullable<
            SchedulePreviewInput['patches']
          >[number]['changes'] = {}
          if (form.patchField === 'status') {
            if (
              form.patchValue === 'not-started' ||
              form.patchValue === 'in-progress' ||
              form.patchValue === 'blocked' ||
              form.patchValue === 'completed'
            )
              changes.status = form.patchValue
          } else if (form.patchField === 'assigneeIds')
            changes.assigneeIds = form.patchIds
          else if (form.patchField === 'resourceIds')
            changes.resourceIds = form.patchIds
          else if (form.patchField === 'responsibleId')
            changes.responsibleId = form.patchValue
              ? String(form.patchValue)
              : null
          else if (form.patchField === 'barColor')
            changes.barColor = form.patchValue ? String(form.patchValue) : null
          else if (form.patchField === 'dueDate')
            changes.dueDate =
              typeof form.patchValue === 'string' && form.patchValue
                ? form.patchValue
                : null
          else
            changes.attributes = {
              ...process.attributes,
              [form.patchField.replace('attributes.', '')]: form.patchValue,
            }
          patches.push({ processId: process.id, changes })
        }
      return api.previewChange({
        projectId,
        baseVersion: latest.version,
        edits,
        reason: form.reason,
        cascade: form.cascade,
        patches,
        includeChildren: form.includeChildren,
        skipHolidays: form.skipHolidays,
        workingDays:
          form.method === 'days' && form.skipHolidays ? days : undefined,
        excludeFixed: form.excludeFixed,
        aggregateParent: form.aggregateParent,
        dependencies: form.dependencies,
      })
    },
    onSuccess: (change, form) => {
      setPreview(change)
      setPreviewValues(JSON.stringify(form))
      setOperationId(crypto.randomUUID())
      setReceiptError(undefined)
      setReceiptStatus('')
      submit.reset()
    },
    retry: false,
  })
  const submit = useMutation({
    mutationFn: () => {
      if (!eligiblePreview) throw new Error('Preview required')
      return api.submitChange({
        previewId: preview.id,
        reason: values.reason,
        idempotencyKey: operationId,
      })
    },
    onSuccess: async (change) => {
      if (change.status === 'pending' || change.status === 'approved') {
        await invalidateFresh(client, { queryKey: ['workspace'] })
        onAccepted(change)
      }
    },
    retry: false,
  })
  const unknown =
    submit.error instanceof ApiError &&
    (submit.error.problem.code.includes('unknown') ||
      submit.error.problem.status >= 500)
  const refresh = handleSubmit((form) => previewMutation.mutate(form))
  const busy = previewMutation.isPending || submit.isPending
  return (
    <Dialog
      open
      title={t('schedule')}
      onClose={busy ? () => {} : onClose}
      dirty={isDirty}
      footer={
        <>
          <Button
            disabled={busy}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={() => {
              if (isDirty) setConfirmCancel(true)
              else onClose()
            }}
          >
            {t('cancel')}
          </Button>
          <Button
            pending={previewMutation.isPending}
            onClick={() => void refresh()}
          >
            {t('preview')}
          </Button>
          <Button
            variant="primary"
            pending={submit.isPending}
            disabled={!eligiblePreview || unknown || busy}
            disabledReason={t(
              `common:disabledReasons.${busy ? 'pending' : unknown ? 'receipt' : 'preview'}`,
            )}
            onClick={() => submit.mutate()}
          >
            {t('submit')}
          </Button>
        </>
      }
    >
      <p>{t('protected')}</p>
      {processes.length > 1 && (
        <p>{t('processes:selected', { count: processes.length })}</p>
      )}
      <ul className={styles.targetList}>
        {processes.map((process) => (
          <li key={process.id}>
            {process.code} {process.name}
          </li>
        ))}
      </ul>
      <form onSubmit={refresh} className={styles.form}>
        <Controller
          name="method"
          control={control}
          render={({ field }) => (
            <SelectField
              label={t('method')}
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'days', label: t('byDays') },
                { value: 'date', label: t('byDate') },
                { value: 'attributes', label: t('byAttributes') },
              ]}
            />
          )}
        />
        {values.method === 'days' ? (
          <Controller
            name="days"
            control={control}
            rules={{
              required: t('required'),
              validate: (value) =>
                Number.isInteger(Number(value)) || t('invalidNumber'),
            }}
            render={({ field, fieldState }) => (
              <Field
                label={t('days')}
                type="number"
                value={field.value}
                onChange={field.onChange}
                error={fieldState.error?.message}
                required
              />
            )}
          />
        ) : values.method === 'date' ? (
          <>
            <Controller
              name="startDate"
              control={control}
              rules={{
                required: t('required'),
                validate: (value) =>
                  validateDates(value, values.endDate) || t('invalidDate'),
              }}
              render={({ field, fieldState }) => (
                <Field
                  label={t('startDate')}
                  type="date"
                  value={field.value}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                  required
                />
              )}
            />
            <Controller
              name="endDate"
              control={control}
              rules={{
                required: t('required'),
                validate: (value) =>
                  validateDates(values.startDate, value) || t('invalidDate'),
              }}
              render={({ field, fieldState }) => (
                <Field
                  label={t('endDate')}
                  type="date"
                  value={field.value}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                  required
                />
              )}
            />
          </>
        ) : (
          <>
            <Controller
              name="patchField"
              control={control}
              render={({ field }) => (
                <SelectField
                  label={t('changeField')}
                  value={field.value}
                  onChange={(value) => {
                    field.onChange(value)
                    setValue('patchValue', null)
                    setValue('patchIds', [])
                  }}
                  options={[
                    ...[
                      'status',
                      'assigneeIds',
                      'responsibleId',
                      'resourceIds',
                      'barColor',
                      'dueDate',
                    ]
                      .filter(
                        (field) =>
                          metadata.data?.editableFields.includes(field) &&
                          (field !== 'dueDate' ||
                            metadata.data.fields?.some(
                              (definition) =>
                                definition.id === 'dueDate' &&
                                definition.editable,
                            )),
                      )
                      .map((field) => ({
                        value: field,
                        label: t(
                          field === 'assigneeIds'
                            ? 'assignees'
                            : field === 'responsibleId'
                              ? 'owner'
                              : field === 'resourceIds'
                                ? 'resources'
                                : field,
                        ),
                      })),
                    ...(metadata.data?.attributes ?? [])
                      .filter((attribute) => attribute.editable)
                      .map((attribute) => ({
                        value: `attributes.${attribute.id}`,
                        label: attribute.names[locale] || attribute.names.ja,
                      })),
                  ]}
                />
              )}
            />
            {values.patchField === 'assigneeIds' ||
            values.patchField === 'resourceIds' ? (
              <fieldset>
                <legend>{t('changeValue')}</legend>
                {(values.patchField === 'assigneeIds'
                  ? (metadata.data?.assignees ?? [])
                  : (resources.data?.map((resource) => ({
                      id: resource.id,
                      names: resource.names,
                    })) ?? [])
                ).map((candidate) => (
                  <CheckboxField
                    key={candidate.id}
                    label={candidate.names[locale] || candidate.names.ja}
                    checked={values.patchIds.includes(candidate.id)}
                    onChange={(checked) =>
                      setValue(
                        'patchIds',
                        checked
                          ? [...values.patchIds, candidate.id]
                          : values.patchIds.filter((id) => id !== candidate.id),
                        { shouldDirty: true },
                      )
                    }
                  />
                ))}
              </fieldset>
            ) : values.patchField === 'status' ||
              values.patchField === 'responsibleId' ? (
              <Controller
                name="patchValue"
                control={control}
                render={({ field }) => (
                  <SelectField
                    label={t('changeValue')}
                    value={String(field.value ?? '')}
                    onChange={field.onChange}
                    options={
                      values.patchField === 'status'
                        ? [
                            'not-started',
                            'in-progress',
                            'completed',
                            'blocked',
                          ].map((status) => ({
                            value: status,
                            label: t(`statuses.${status}`, { ns: 'processes' }),
                          }))
                        : [
                            { value: '', label: t('none') },
                            ...(metadata.data?.assignees ?? []).map(
                              (person) => ({
                                value: person.id,
                                label: person.names[locale] || person.names.ja,
                              }),
                            ),
                          ]
                    }
                  />
                )}
              />
            ) : values.patchField === 'dueDate' ? (
              <Controller
                name="patchValue"
                control={control}
                rules={{
                  validate: (value) => {
                    const definition = metadata.data?.fields?.find(
                      (definition) => definition.id === 'dueDate',
                    )
                    return (
                      (definition && validateDefinition(value, definition)) ||
                      t('invalidDate')
                    )
                  },
                }}
                render={({ field, fieldState }) => {
                  const definition = metadata.data?.fields?.find(
                    (definition) => definition.id === 'dueDate',
                  )
                  return definition ? (
                    <AttributeField
                      definition={definition}
                      value={field.value}
                      onChange={field.onChange}
                      error={fieldState.error?.message}
                    />
                  ) : (
                    <></>
                  )
                }}
              />
            ) : values.patchField === 'barColor' ? (
              <Controller
                name="patchValue"
                control={control}
                render={({ field }) => (
                  <Field
                    label={t('barColor')}
                    type="color"
                    value={String(field.value ?? '')}
                    onChange={field.onChange}
                  />
                )}
              />
            ) : (
              metadata.data?.attributes.find(
                (attribute) =>
                  `attributes.${attribute.id}` === values.patchField,
              ) && (
                <AttributeField
                  definition={metadata.data.attributes.find(
                    (attribute) =>
                      `attributes.${attribute.id}` === values.patchField,
                  )!}
                  value={values.patchValue}
                  onChange={(value) =>
                    setValue('patchValue', value, { shouldDirty: true })
                  }
                />
              )
            )}
          </>
        )}
        <Controller
          name="cascade"
          control={control}
          render={({ field }) => (
            <CheckboxField
              label={t('cascade')}
              checked={field.value}
              onChange={field.onChange}
            />
          )}
        />
        {(
          [
            'includeChildren',
            'skipHolidays',
            'excludeFixed',
            'aggregateParent',
          ] as const
        ).map((name) => (
          <Controller
            key={name}
            name={name}
            control={control}
            render={({ field }) => (
              <CheckboxField
                label={t(name)}
                checked={field.value}
                onChange={field.onChange}
              />
            )}
          />
        ))}
        <Controller
          name="reason"
          control={control}
          rules={{
            required: t('required'),
            validate: (value) => !!value.trim() || t('required'),
          }}
          render={({ field, fieldState }) => (
            <TextAreaField
              label={t('reason')}
              value={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
              required
            />
          )}
        />
      </form>
      <h3>{t('dependencies')}</h3>
      {dependencyFields.fields.map((dependency, index) => (
        <div className={styles.condition} key={dependency.id}>
          <Controller
            name={`dependencies.${index}.processId`}
            control={control}
            render={({ field }) => (
              <SelectField
                label={`${t('target')} ${index + 1}`}
                value={field.value}
                onChange={field.onChange}
                options={processes.map((row) => ({
                  value: row.id,
                  label: row.name,
                }))}
              />
            )}
          />
          <Controller
            name={`dependencies.${index}.predecessorId`}
            control={control}
            rules={{ required: t('required') }}
            render={({ field, fieldState }) => (
              <SelectField
                label={`${t('predecessor')} ${index + 1}`}
                value={field.value}
                onChange={field.onChange}
                options={(related.data?.items ?? [])
                  .filter(
                    (row) => row.id !== values.dependencies[index]?.processId,
                  )
                  .map((row) => ({ value: row.id, label: row.name }))}
                error={fieldState.error?.message}
              />
            )}
          />
          <Controller
            name={`dependencies.${index}.type`}
            control={control}
            render={({ field }) => (
              <SelectField
                label={`${t('dependencyType')} ${index + 1}`}
                value={field.value}
                onChange={field.onChange}
                options={['FS', 'SS', 'FF', 'SF'].map((type) => ({
                  value: type,
                  label: t(type.toLowerCase()),
                }))}
              />
            )}
          />
          <Controller
            name={`dependencies.${index}.lag`}
            control={control}
            rules={{
              validate: (value) =>
                Number.isInteger(value) || t('invalidNumber'),
            }}
            render={({ field, fieldState }) => (
              <Field
                label={`${t('lag')} ${index + 1}`}
                value={String(field.value)}
                type="number"
                onChange={(value) => field.onChange(Number(value))}
                error={fieldState.error?.message}
              />
            )}
          />
          <Button onClick={() => dependencyFields.remove(index)}>
            {t('removeDependency')}
          </Button>
        </div>
      ))}
      <Button
        onClick={() =>
          dependencyFields.append(dependencyDraft(processes[0]?.id ?? ''))
        }
      >
        {t('addDependency')}
      </Button>
      <ApiFeedback
        error={
          previewMutation.error ?? submit.error ?? project.error ?? receiptError
        }
      />
      {preview && (
        <>
          <h3>
            {t('differences')} ({preview.diffs.length})
          </h3>
          <DataTable
            tableId="change-dialog"
            rows={preview.diffs}
            rowKey={(diff) => diff.entityId}
            columns={[
              {
                key: 'target',
                label: t('target'),
                render: (diff) => {
                  const entity = (diff.after ?? diff.before) as {
                    name?: string
                    names?: Partial<Record<'ja' | 'en', string>>
                  } | null
                  return (
                    processes.find((process) => process.id === diff.entityId)
                      ?.name ??
                    entity?.names?.[locale] ??
                    entity?.name ??
                    diff.entityId
                  )
                },
              },
              {
                key: 'before',
                label: t('before'),
                render: (diff) =>
                  formatDiff(diff.before, diff.after, fieldLabel, displayValue),
              },
              {
                key: 'after',
                label: t('after'),
                render: (diff) =>
                  formatDiff(diff.after, diff.before, fieldLabel, displayValue),
              },
            ]}
          />
          {preview.diffs.map(({ entityId, before, after }) => {
            if (!after || !('resourceAllocations' in after)) return null
            const kept =
              before &&
              'resourceAllocations' in before &&
              before.startDate !== after.startDate &&
              after.resourceAllocations?.some(
                (a) => a.effectiveStartDate || a.effectiveEndDate,
              ) &&
              JSON.stringify(before.resourceAllocations) ===
                JSON.stringify(after.resourceAllocations)
            const outside = after.resourceAllocations?.some(
              (a) =>
                (a.effectiveStartDate &&
                  (a.effectiveStartDate < after.startDate ||
                    a.effectiveStartDate > after.endDate)) ||
                (a.effectiveEndDate &&
                  (a.effectiveEndDate > after.endDate ||
                    a.effectiveEndDate < after.startDate)),
            )
            if (!kept && !outside) return null
            return (
              <p key={entityId}>
                <StatusBadge status="warning" label={t('warning')} />{' '}
                {kept && t('allocationDatesKept', { name: after.name })}{' '}
                {outside && t('allocationOutsidePeriod', { name: after.name })}
              </p>
            )
          })}
          <h3>{t('exclusions')}</h3>
          {preview.exclusions.length === 0 && <p>{t('none')}</p>}
          <ul>
            {preview.exclusions.map((exclusion) => (
              <li key={exclusion.entityId}>
                {processes.find((process) => process.id === exclusion.entityId)
                  ?.name ?? exclusion.entityId}
                :{' '}
                {t(
                  exclusion.reason === 'actual-protected'
                    ? 'actualProtected'
                    : exclusion.reason === 'fixed'
                      ? 'fixedProtected'
                      : exclusion.reason === 'completed'
                        ? 'completed'
                        : 'manualProtected',
                )}
              </li>
            ))}
          </ul>
          {preview.warnings.map((warning, index) => (
            <p key={index}>
              <StatusBadge status="warning" label={t('warning')} /> {warning}
            </p>
          ))}
          {previewValues !== currentFingerprint && (
            <p role="status">{t('stale')}</p>
          )}
        </>
      )}
      {unknown && (
        <Toolbar>
          <code>
            {t('operationId')}: {operationId}
          </code>
          <Button
            onClick={async () => {
              try {
                const receipt = await api.getOperationReceipt(operationId)
                if (
                  receipt.status === 'accepted' &&
                  receipt.result &&
                  'diffs' in receipt.result
                ) {
                  await invalidateFresh(client, { queryKey: ['workspace'] })
                  onAccepted(receipt.result)
                } else
                  setReceiptStatus(
                    receipt.status === 'not-found' ? 'notReceived' : 'unknown',
                  )
              } catch (error) {
                setReceiptError(error)
              }
            }}
          >
            {t('checkReceipt')}
          </Button>
        </Toolbar>
      )}
      {receiptStatus && <p role="status">{t(receiptStatus)}</p>}
      <ConfirmDialog
        title={t('discardTitle', { ns: 'common' })}
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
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
function formatDiff(
  value: Change['diffs'][number]['before'],
  comparison: Change['diffs'][number]['before'],
  fieldLabel: (field: string) => string,
  displayValue: (field: string, value: unknown) => string,
) {
  if (!value) return '—'
  const other = comparison
    ? new Map(Object.entries(comparison))
    : new Map<string, unknown>()
  return (
    Object.entries(value)
      .filter(
        ([key, val]) =>
          !['version', 'updatedAt', 'permissions'].includes(key) &&
          JSON.stringify(other.get(key)) !== JSON.stringify(val),
      )
      .map(([key, val]) => `${fieldLabel(key)}: ${displayValue(key, val)}`)
      .join(' · ') || '—'
  )
}
