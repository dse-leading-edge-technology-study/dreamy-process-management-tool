import { useEffect, useMemo, useRef, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ApiError,
  inheritedProcessAttributes,
  useApi,
  useProcessIcons,
  useCollection,
  useCollectionPages,
  useEntity,
  invalidateFresh,
} from '../../shared/api'
import type {
  AttributeValue,
  CreateInput,
  FieldDefinition,
  Process,
  UpdateInput,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { withAssigneeLabels } from './assigneeLabels'
import { useDisplayPreferences, useInvalidDates } from '../../shared/hooks'
import {
  Button,
  CheckboxField,
  ConfirmDialog,
  DataTable,
  Dialog,
  ErrorState,
  Field,
  SelectField,
  TextAreaField,
} from '../../shared/ui'
import { toDateOnly } from '../../shared/lib/dateOnly'
import { resourceOptions } from '../../shared/lib/resourceHierarchy'
import { validateDates } from './workspace'
import { ChangeDialog } from './ChangeDialog'
import { ApiFeedback } from './ApiFeedback'
import { validateDefinition } from './validateDefinition'
import { ProcessIconField } from './ProcessIcon'
import { AttributeField } from './AttributeField'
import { compareEdits, type EditDifference } from './compareEdits'
import styles from './processes.module.css'

export interface EditForm {
  name: string
  code: string
  typeCode: string
  iconOverride: string
  description: string
  status: Process['status']
  startDate: string
  endDate: string
  dueDate: string
  actualStartDate: string
  actualEndDate: string
  progress: string
  effort: string
  parentId: string
  assigneeIds: string[]
  resourceIds: string[]
  fixed: boolean
  milestone: boolean
  attributes: Record<string, AttributeValue>
  responsibleId: string
  barColor: string
}
export interface ProcessEditorProps {
  projectId: string
  process?: Process
  completing?: boolean
  wbsId?: string
  draft?: Record<string, AttributeValue>
  onClose: () => void
  onSaved: (process: Process) => void
}
function defaults(process?: Process): EditForm {
  return {
    name: process?.name ?? '',
    code: process?.code ?? '',
    typeCode: process?.typeCode ?? '',
    iconOverride: process?.iconOverride ?? '',
    description: process?.description ?? '',
    status: process?.status ?? 'not-started',
    startDate: process?.startDate ?? '',
    endDate: process?.endDate ?? '',
    dueDate: process?.dueDate ?? '',
    actualStartDate: process?.actualStartDate ?? '',
    actualEndDate: process?.actualEndDate ?? '',
    progress: process?.progressUnset ? '' : String(process?.progress ?? 0),
    effort: process?.effort == null ? '' : String(process.effort),
    parentId: process?.parentId ?? '',
    assigneeIds: process?.assigneeIds ?? [],
    resourceIds: process?.resourceIds ?? [],
    fixed: process?.fixed ?? false,
    milestone: process?.milestone ?? false,
    attributes: process?.attributes ?? {},
    responsibleId: process?.responsibleId ?? '',
    barColor: process?.barColor ?? '',
  }
}
export function ProcessEditor({
  projectId,
  process,
  completing,
  wbsId,
  draft,
  onClose,
  onSaved,
}: ProcessEditorProps) {
  const { t, i18n } = useTranslation('processDetail')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const display = useDisplayPreferences()
  const api = useApi(),
    client = useQueryClient()
  const project = useEntity('projects', projectId)
  const resources = useCollectionPages('resources', { projectId })
  const [resourceSearch, setResourceSearch] = useState('')
  const resourceChoices = useMemo(
    () => resourceOptions(resources.data ?? []),
    [resources.data],
  )
  const search = resourceSearch.trim().toLocaleLowerCase()
  const matchingResources = resourceChoices.filter(({ names }) =>
    names[locale].toLocaleLowerCase().includes(search),
  )
  const parents = useCollection('processes', { projectId })
  const sourceWbs = useEntity('wbs', wbsId)
  const metadata = useQuery({
    select: (data) => withAssigneeLabels(data, resources.data),
    queryKey: ['process-metadata', projectId],
    queryFn: () => api.getProcessMetadata(projectId),
  })
  const projectMetadata = useQuery({
    queryKey: ['workspace', 'project-metadata', projectId],
    queryFn: () => api.getProjectMetadata(projectId),
    enabled: !process,
  })
  const icons = useProcessIcons()
  const allowOverrides = icons.data?.settings.allowOverrides
  const [base, setBase] = useState(process)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [scheduleProcess, setScheduleProcess] = useState<Process>()
  const [reloadError, setReloadError] = useState<unknown>()
  const formRef = useRef<HTMLFormElement>(null)
  const {
    control,
    handleSubmit,
    getValues,
    reset,
    setValue,
    setError,
    formState: { isDirty, errors, submitCount },
  } = useForm<EditForm>({
    defaultValues: completing
      ? { ...defaults(process), progress: '100', status: 'completed' }
      : defaults(process),
  })
  const { invalidDates, trackInvalid } = useInvalidDates()
  const hasChanges = isDirty || invalidDates.length > 0
  useEffect(() => {
    if (!sourceWbs.data || process || hasChanges) return
    const wbs = sourceWbs.data
    reset({
      ...defaults(),
      name: wbs.name,
      startDate: wbs.startDate ?? '',
      endDate: wbs.endDate ?? '',
      assigneeIds: wbs.assigneeIds,
      progress: String(wbs.progress ?? 0),
      effort: wbs.effort == null ? '' : String(wbs.effort),
      parentId:
        parents.data?.items.find((process) => process.wbsId === wbs.parentId)
          ?.id ?? '',
    })
  }, [sourceWbs.data, process, reset, hasChanges, parents.data])
  useEffect(() => {
    if (!draft) return
    for (const name of [
      'name',
      'code',
      'description',
      'startDate',
      'endDate',
      'dueDate',
      'actualStartDate',
      'actualEndDate',
      'progress',
      'effort',
    ] as const) {
      const value = draft[name]
      if (typeof value === 'string' || typeof value === 'number')
        setValue(name, String(value), { shouldDirty: true })
    }
  }, [draft, setValue])
  const values = useWatch({ control, compute: (values: EditForm) => values })
  const policy = metadata.data?.entryPolicy
  const syncProgress = !policy || policy.progressSync === 'sync-status'
  const requireEnd = policy?.completionDate !== 'recommend-end'
  const requireCode = policy?.blankCode === 'require-code'
  const warnDuplicate = policy?.duplicateCode === 'warn-duplicate'
  const codes = useCollectionPages('processes', { projectId }, warnDuplicate)
  const duplicate =
    warnDuplicate &&
    values.code.trim() &&
    codes.data?.find(
      (row) =>
        !row.deletedAt &&
        row.id !== base?.id &&
        row.code.trim() === values.code.trim(),
    )
  const progressMismatch =
    !base?.aggregated &&
    ((values.status === 'completed' && Number(values.progress) !== 100) ||
      (values.status === 'not-started' && Number(values.progress) > 0))
  const permission = base?.permissions
  const canEdit = base
    ? (permission?.canEdit ?? metadata.data?.canEdit ?? false)
    : (metadata.data?.canCreate ?? false)
  const editable = (field: string) =>
    !base ||
    (
      permission?.editableFields ??
      metadata.data?.editableFields ??
      []
    ).includes(field)
  const scheduleAllowed =
    !base ||
    ((permission?.canSchedule ?? metadata.data?.canEdit) &&
      !base.fixed &&
      !base.actualStartDate &&
      !base.actualEndDate)
  const fieldDisabled = (field: string) => !canEdit || !editable(field)
  const attributes = metadata.data?.attributes ?? []
  // New processes start with the project values that are copied on creation.
  const inherited = base
    ? {}
    : inheritedProcessAttributes(
        project.data?.attributes ?? {},
        projectMetadata.data?.attributes ?? [],
        attributes,
      )
  const initialValue = (definition: FieldDefinition) =>
    definition.id in inherited
      ? inherited[definition.id]
      : definition.defaultValue
  const mutation = useMutation({
    mutationFn: async (form: EditForm) => {
      const attributes = Object.fromEntries(
        (metadata.data?.attributes ?? [])
          .filter(
            (definition) =>
              definition.editable &&
              editable('attributes') &&
              (!base || definition.id in form.attributes),
          )
          .map((definition) => [
            definition.id,
            definition.id in form.attributes
              ? form.attributes[definition.id]
              : initialValue(definition),
          ]),
      )
      const allowed: UpdateInput<'processes'> = { version: base?.version ?? 0 }
      if (editable('name')) allowed.name = form.name.trim()
      if (editable('description')) allowed.description = form.description
      if (editable('code')) allowed.code = form.code
      if (editable('typeCode')) allowed.typeCode = form.typeCode
      if (
        allowOverrides &&
        editable('iconOverride') &&
        form.iconOverride !== (base?.iconOverride ?? '')
      )
        allowed.iconOverride = form.iconOverride || null
      if (editable('status')) allowed.status = form.status
      if (editable('progress')) allowed.progress = Number(form.progress)
      if (editable('effort'))
        allowed.effort = form.effort === '' ? null : Number(form.effort)
      if (editable('parentId')) allowed.parentId = form.parentId || null
      if (editable('assigneeIds')) allowed.assigneeIds = form.assigneeIds
      if (editable('resourceIds')) allowed.resourceIds = form.resourceIds
      if (editable('fixed')) allowed.fixed = form.fixed
      if (editable('milestone')) allowed.milestone = form.milestone
      if (editable('dueDate') && form.dueDate !== (base?.dueDate ?? ''))
        allowed.dueDate = form.dueDate || null
      if (
        editable('actualStartDate') &&
        form.actualStartDate !== (base?.actualStartDate ?? '')
      )
        allowed.actualStartDate = form.actualStartDate || null
      if (
        editable('actualEndDate') &&
        form.actualEndDate !== (base?.actualEndDate ?? '')
      )
        allowed.actualEndDate = form.actualEndDate || null
      if (editable('attributes'))
        allowed.attributes = { ...(base?.attributes ?? {}), ...attributes }
      if (
        editable('responsibleId') &&
        form.responsibleId !== (base?.responsibleId ?? '')
      )
        allowed.responsibleId = form.responsibleId || null
      if (editable('barColor') && form.barColor !== (base?.barColor ?? ''))
        allowed.barColor = form.barColor || null
      if (base) {
        const original = new Map(Object.entries(base))
        const changed = Object.entries(allowed).some(
          ([key, value]) =>
            key !== 'version' &&
            JSON.stringify(value) !== JSON.stringify(original.get(key)),
        )
        if (!changed) return base
        return api.update('processes', base.id, allowed)
      }
      if (!project.data) throw new Error('Project not loaded')
      const input: CreateInput<'processes'> = {
        name: form.name.trim(),
        names: { ja: form.name.trim(), en: form.name.trim() },
        description: form.description,
        projectId,
        code: form.code,
        typeCode: form.typeCode,
        ...(allowed.iconOverride ? { iconOverride: allowed.iconOverride } : {}),
        parentId: form.parentId || null,
        wbsId: wbsId ?? null,
        order: parents.data?.total ?? 0,
        status: form.status,
        startDate: form.startDate,
        endDate: form.endDate,
        dueDate: editable('dueDate') ? form.dueDate || null : null,
        actualStartDate: editable('actualStartDate')
          ? form.actualStartDate || null
          : null,
        actualEndDate: editable('actualEndDate')
          ? form.actualEndDate || null
          : null,
        progress: Number(form.progress),
        effort: form.effort === '' ? null : Number(form.effort),
        unit: metadata.data?.defaults?.unit ?? '',
        fixed: form.fixed,
        milestone: form.milestone,
        resourceIds: form.resourceIds,
        assigneeIds: form.assigneeIds,
        dependencies: [],
        calendarId:
          metadata.data?.defaults?.calendarId ?? project.data.calendarId,
        attributes,
        source: metadata.data?.defaults?.source ?? 'manual',
        generationKey: null,
        responsibleId: form.responsibleId || null,
        barColor: form.barColor || null,
      }
      return api.create('processes', input)
    },
    onError: (error) => {
      if (
        error instanceof ApiError &&
        ['duplicate-process-code', 'process-code-required'].includes(
          error.problem.code,
        )
      ) {
        setError('code', {
          type: 'server',
          message:
            error.problem.code === 'process-code-required'
              ? t('required')
              : error.problem.errors?.code?.[0]
                ? t('duplicateCode', {
                    name: error.problem.errors.code[0],
                  })
                : t('codeReserved'),
        })
        const code =
          formRef.current?.querySelector<HTMLInputElement>('input[name="code"]')
        code?.focus()
        code?.scrollIntoView?.({ block: 'center' })
      }
    },
    onSuccess: async (saved) => {
      await invalidateFresh(client, { queryKey: ['workspace'] })
      if (
        base &&
        (values.startDate !== base.startDate || values.endDate !== base.endDate)
      )
        setScheduleProcess(saved)
      else onSaved(saved)
    },
    retry: false,
  })
  const [reviewNeeded, setReviewNeeded] = useState(false)
  const conflicting =
    reviewNeeded ||
    (mutation.error instanceof ApiError &&
      (mutation.error.problem.status === 412 ||
        mutation.error.problem.status === 409))
  const current = useQuery({
    queryKey: ['process-edit-conflict', base?.id, base?.version],
    enabled: conflicting && Boolean(base),
    retry: false,
    queryFn: ({ signal }) => api.get('processes', base!.id, signal),
  })
  const [choices, setChoices] = useState<Record<string, string>>({})
  const [reloading, setReloading] = useState(false)
  const differences =
    base && current.data
      ? compareEdits(defaults(base), defaults(current.data), values)
      : []
  const choiceKey = (row: EditDifference, version: number) =>
    JSON.stringify([version, row.key, row.edited])
  const label = (row: EditDifference) => {
    const definition = attributes.find((item) => item.id === row.attribute)
    if (definition) return definition.names[locale] || definition.names.ja
    const labels: Partial<Record<keyof EditForm, string>> = {
      parentId: 'parent',
      responsibleId: 'owner',
      typeCode: 'type',
      assigneeIds: 'assignees',
      resourceIds: 'resources',
    }
    return t(labels[row.field] ?? row.field)
  }
  const formatConflict = (
    row: EditDifference,
    value: EditDifference['edited'],
  ): string => {
    if (value == null || value === '') return '—'
    const { field } = row
    const definition = attributes.find((item) => item.id === row.attribute)
    if (Array.isArray(value))
      return value.map((id) => formatConflict(row, id)).join(', ') || '—'
    if (typeof value === 'boolean')
      return t(value ? 'booleanTrue' : 'booleanFalse', { ns: 'processes' })
    if (field === 'status') return t('statuses.' + value, { ns: 'processes' })
    if (field === 'parentId')
      return (
        parents.data?.items.find((item) => item.id === value)?.name ??
        t('unavailableTarget')
      )
    if (field === 'resourceIds')
      return (
        resourceChoices.find((item) => item.code === value)?.names[locale] ??
        t('unavailableTarget')
      )
    if (field === 'responsibleId' || field === 'assigneeIds')
      return (
        metadata.data?.assignees?.find((item) => item.id === value)?.names[
          locale
        ] ?? t('unavailableTarget')
      )
    if (field === 'typeCode')
      return (
        metadata.data?.processTypes?.find((item) => item.id === value)?.names[
          locale
        ] ?? t('unavailableTarget')
      )
    if (definition?.type === 'select')
      return (
        definition.options?.find((option) => option.code === value)?.names[
          locale
        ] ?? t('unavailableTarget')
      )
    if (
      typeof value === 'string' &&
      (field.endsWith('Date') || definition?.type === 'date')
    ) {
      try {
        return display.formatDate(value)
      } catch {
        return value
      }
    }
    return String(value)
  }
  const reload = async () => {
    if (!base || reloading || invalidDates.length) return
    setReloading(true)
    setReloadError(undefined)
    try {
      const latest = await api.get('processes', base.id)
      const draft = getValues()
      const changes = compareEdits(defaults(base), defaults(latest), draft)
      if (
        changes.some(
          (row) => row.conflict && !choices[choiceKey(row, latest.version)],
        )
      ) {
        setReviewNeeded(true)
        client.setQueryData(
          ['process-edit-conflict', base.id, base.version],
          latest,
        )
        return
      }
      // Reset the dirty baseline to the fetched version, then reapply only
      // local changes, including each custom attribute independently.
      setBase(latest)
      reset(defaults(latest))
      for (const row of changes) {
        if (
          JSON.stringify(row.edited) === JSON.stringify(row.original) ||
          (row.conflict &&
            choices[choiceKey(row, latest.version)] === 'current')
        )
          continue
        if (row.field === 'attributes' && row.attribute)
          setValue(
            `attributes.${row.attribute}`,
            draft.attributes[row.attribute],
            { shouldDirty: true },
          )
        else setValue(row.field, draft[row.field], { shouldDirty: true })
      }
      setChoices({})
      setReviewNeeded(false)
      mutation.reset()
    } catch (error) {
      setReloadError(error)
    } finally {
      setReloading(false)
    }
  }
  // Wait for validation (including dynamic attributes) to render. Revalidating
  // while the user types must not move focus to the next error.
  useEffect(() => {
    if (!submitCount) return
    const invalid = formRef.current?.querySelector<HTMLElement>(
      'input[aria-invalid="true"]:enabled, [data-invalid] button:enabled',
    )
    invalid?.focus({ preventScroll: true })
    invalid?.scrollIntoView?.({ block: 'center' })
  }, [submitCount])
  const dateFields = (metadata.data?.fields ?? []).filter(
    (
      definition,
    ): definition is typeof definition & {
      id: 'dueDate' | 'actualStartDate' | 'actualEndDate'
    } =>
      ['dueDate', 'actualStartDate', 'actualEndDate'].includes(definition.id) &&
      definition.active !== false,
  )
  const firstError = () => {
    if (!submitCount) return
    const message = (key: string, label: string, error?: string) => {
      const reason =
        error ||
        (invalidDates.includes(key)
          ? t('common:dateInvalid', { format: display.dateFormat })
          : undefined)
      return reason && t('invalidField', { label, reason })
    }
    for (const key of [
      'name',
      'code',
      'typeCode',
      'startDate',
      'endDate',
    ] as const) {
      const issue = message(
        key,
        t(key === 'typeCode' ? 'type' : key),
        errors[key]?.message,
      )
      if (issue) return issue
    }
    for (const { id, names } of dateFields) {
      const issue = message(id, names[locale] || names.ja, errors[id]?.message)
      if (issue) return issue
    }
    for (const key of ['progress', 'effort'] as const) {
      const issue = message(key, t(key), errors[key]?.message)
      if (issue) return issue
    }
    for (const { id, names } of attributes) {
      const error = errors.attributes?.[id]?.message
      const issue = message(
        `attributes.${id}`,
        names[locale] || names.ja,
        typeof error === 'string' ? error : undefined,
      )
      if (issue) return issue
    }
  }
  const feedback = firstError()
  const submit = handleSubmit((form) => {
    // Unparsable date text is emitted as '' and must not be saved as empty.
    if (invalidDates.length > 0) return
    let invalid = false
    for (const definition of attributes) {
      if (!definition.editable || !editable('attributes')) continue
      const value =
        definition.id in form.attributes
          ? form.attributes[definition.id]
          : initialValue(definition)
      let message = ''
      if (definition.required && (value == null || value === ''))
        message = t('required')
      else if (
        definition.type === 'number' &&
        value != null &&
        value !== '' &&
        (typeof value !== 'number' || !Number.isFinite(value))
      )
        message = t('invalidNumber')
      else if (
        typeof value === 'number' &&
        ((definition.minimum != null && value < definition.minimum) ||
          (definition.maximum != null && value > definition.maximum))
      )
        message = t('invalidRange')
      if (message) {
        invalid = true
        setError(`attributes.${definition.id}`, { type: 'validate', message })
      }
    }
    if (!invalid) mutation.mutate(form)
  })
  const cancel = () => {
    if (mutation.isPending || reloading) return
    if (hasChanges) setConfirmCancel(true)
    else onClose()
  }
  const field = (
    name: 'name' | 'code' | 'startDate' | 'endDate' | 'progress' | 'effort',
    options: { required?: boolean; type?: string; disabled?: boolean } = {},
  ) => (
    <Controller
      name={name}
      control={control}
      rules={{
        required: options.required ? t('required') : false,
        validate: (value) => {
          if (name === 'name' || (name === 'code' && requireCode))
            return !!value.trim() || t('required')
          if (name === 'startDate' || name === 'endDate')
            return (
              validateDates(values.startDate, values.endDate) ||
              t('invalidDate')
            )
          if (name === 'progress')
            return (
              (Number.isFinite(Number(value)) &&
                Number(value) >= 0 &&
                Number(value) <= 100) ||
              t('invalidRange')
            )
          if (name === 'effort')
            return (
              value === '' ||
              Number.isFinite(Number(value)) ||
              t('invalidNumber')
            )
          return true
        },
      }}
      render={({ field, fieldState }) => (
        <Field
          label={t(name)}
          name={name}
          value={field.value}
          onChange={(next) => {
            field.onChange(next)
            if (
              name !== 'progress' ||
              !syncProgress ||
              base?.aggregated ||
              fieldDisabled('status')
            )
              return
            if (Number(next) === 100)
              setValue('status', 'completed', { shouldDirty: true })
            else if (values.status === 'completed' && Number(next) < 100)
              setValue(
                'status',
                Number(next) === 0 ? 'not-started' : 'in-progress',
                { shouldDirty: true },
              )
          }}
          type={options.type ?? 'text'}
          onInvalidChange={trackInvalid(name)}
          required={options.required}
          disabled={options.disabled ?? fieldDisabled(name)}
          error={fieldState.error?.message}
        />
      )}
    />
  )
  return (
    <Dialog
      open
      title={t(base ? 'edit' : 'create')}
      dirty={hasChanges}
      pending={mutation.isPending || reloading}
      onClose={onClose}
      footer={
        <>
          {feedback && (
            <span role="alert" className={styles.validationSummary}>
              {feedback}
            </span>
          )}
          <Button
            onClick={cancel}
            disabled={mutation.isPending || reloading}
            disabledReason={t('common:disabledReasons.pending')}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="primary"
            pending={mutation.isPending || reloading}
            disabled={!canEdit || metadata.isPending}
            disabledReason={t(
              `common:disabledReasons.${metadata.isPending ? 'loading' : 'permission'}`,
            )}
            onClick={() => void submit()}
          >
            {t('save')}
          </Button>
        </>
      }
    >
      {metadata.isPending ? (
        <p role="status">{t('loading')}</p>
      ) : (
        <form
          ref={formRef}
          onSubmit={submit}
          className={styles.form}
          noValidate
        >
          {field('name', { required: true })}
          {field('code', { required: requireCode })}
          {duplicate && (
            <p role="status">
              {t('duplicateWarning', { name: duplicate.name })}
            </p>
          )}
          <Controller
            name="typeCode"
            control={control}
            rules={{ required: t('required') }}
            render={({ field, fieldState }) => (
              <SelectField
                label={t('type')}
                value={field.value}
                onChange={field.onChange}
                required
                disabled={fieldDisabled('typeCode')}
                error={fieldState.error?.message}
                options={(metadata.data?.processTypes ?? []).map((type) => ({
                  value: type.id,
                  label: type.names[locale] || type.names.ja,
                }))}
              />
            )}
          />
          {icons.isError ? (
            <ErrorState
              title={t('iconsFailed')}
              onRetry={() => void icons.refetch()}
            />
          ) : (
            allowOverrides && (
              <Controller
                name="iconOverride"
                control={control}
                render={({ field }) => (
                  <ProcessIconField
                    label={t('iconOverride')}
                    value={field.value}
                    onChange={field.onChange}
                    colors={
                      icons.data?.settings.colorMode === 'icon'
                        ? icons.data.settings.colors
                        : undefined
                    }
                    inherit
                    disabled={fieldDisabled('iconOverride')}
                  />
                )}
              />
            )
          )}
          <Controller
            name="parentId"
            control={control}
            render={({ field }) => (
              <SelectField
                label={t('parent')}
                value={field.value}
                onChange={field.onChange}
                disabled={fieldDisabled('parentId')}
                options={[
                  { value: '', label: t('none') },
                  ...(parents.data?.items ?? [])
                    .filter((row) => row.id !== base?.id)
                    .map((row) => ({
                      value: row.id,
                      label: `${row.code} ${row.name}`,
                    })),
                ]}
              />
            )}
          />
          {field('startDate', { type: 'date', disabled: !scheduleAllowed })}
          {field('endDate', { type: 'date', disabled: !scheduleAllowed })}
          {dateFields.map((definition) => (
            <Controller
              key={definition.id}
              name={definition.id}
              control={control}
              rules={{
                validate: (value, form) =>
                  requireEnd &&
                  definition.id === 'actualEndDate' &&
                  form.status === 'completed' &&
                  !base?.aggregated &&
                  !value
                    ? t('completionDateRequired')
                    : (validateDefinition(value || null, definition) &&
                        (definition.id !== 'actualEndDate' ||
                          !form.actualStartDate ||
                          !value ||
                          validateDates(form.actualStartDate, value))) ||
                      t('invalidDate'),
              }}
              render={({ field, fieldState }) => (
                <Field
                  label={definition.names[locale] || definition.names.ja}
                  type="date"
                  value={field.value}
                  onChange={field.onChange}
                  onInvalidChange={trackInvalid(definition.id)}
                  required={
                    definition.required ||
                    (requireEnd &&
                      definition.id === 'actualEndDate' &&
                      values.status === 'completed' &&
                      !base?.aggregated)
                  }
                  disabled={
                    !definition.editable || fieldDisabled(definition.id)
                  }
                  error={fieldState.error?.message}
                />
              )}
            />
          ))}
          {[values.actualStartDate, values.actualEndDate].some(
            (date) => date > toDateOnly(new Date(), display.timeZone),
          ) && <p role="status">{t('futureActual')}</p>}
          {!requireEnd &&
            !base?.aggregated &&
            values.status === 'completed' &&
            !values.actualEndDate && (
              <p role="status">{t('completionDateWarning')}</p>
            )}
          {field('progress', { type: 'number' })}
          {policy?.progressSync === 'warn-status' && progressMismatch && (
            <p role="status">{t('progressWarning')}</p>
          )}
          {base?.aggregated && (
            <p className={styles.aggregatedHint}>
              {t(
                base.manualProgress ? 'aggregatedManualHint' : 'aggregatedHint',
              )}
            </p>
          )}
          {field('effort', { type: 'number' })}
          <Controller
            name="status"
            control={control}
            render={({ field }) => (
              <SelectField
                label={t('status')}
                value={field.value}
                onChange={(status) => {
                  field.onChange(status)
                  if (!syncProgress || fieldDisabled('progress')) return
                  if (status === 'completed')
                    setValue('progress', '100', {
                      shouldDirty: true,
                      shouldValidate: true,
                    })
                  else if (status === 'not-started')
                    setValue('progress', '0', {
                      shouldDirty: true,
                      shouldValidate: true,
                    })
                }}
                disabled={fieldDisabled('status')}
                options={(
                  [
                    'not-started',
                    'in-progress',
                    'completed',
                    'blocked',
                  ] as const
                ).map((status) => ({
                  value: status,
                  label: t(`statuses.${status}`, {
                    ns: 'processes',
                    defaultValue: status,
                  }),
                }))}
              />
            )}
          />
          <Controller
            name="description"
            control={control}
            render={({ field }) => (
              <TextAreaField
                label={t('description')}
                value={field.value}
                onChange={field.onChange}
                disabled={fieldDisabled('description')}
              />
            )}
          />
          <Controller
            name="responsibleId"
            control={control}
            render={({ field }) => (
              <SelectField
                label={t('owner')}
                value={field.value}
                onChange={field.onChange}
                disabled={fieldDisabled('responsibleId')}
                options={[
                  { value: '', label: t('none') },
                  ...(metadata.data?.assignees ?? []).map((person) => ({
                    value: person.id,
                    label: person.names[locale] || person.names.ja,
                  })),
                ]}
              />
            )}
          />
          <Controller
            name="barColor"
            control={control}
            render={({ field }) => (
              <Field
                label={t('barColor')}
                type="color"
                value={field.value}
                onChange={field.onChange}
                disabled={fieldDisabled('barColor')}
              />
            )}
          />
          <Button
            disabled={fieldDisabled('barColor')}
            disabledReason={t('common:disabledReasons.permission')}
            onClick={() => setValue('barColor', '', { shouldDirty: true })}
          >
            {t('defaultColor', { ns: 'processes' })}
          </Button>
          <fieldset
            className={styles.resourceAssignments}
            disabled={fieldDisabled('assigneeIds')}
          >
            <legend>{t('assignees')}</legend>
            <div className={styles.assigneeChoices}>
              {metadata.data?.assignees?.map((person) => (
                <CheckboxField
                  key={person.id}
                  label={person.names[locale] || person.names.ja}
                  checked={values.assigneeIds.includes(person.id)}
                  onChange={(checked) =>
                    setValue(
                      'assigneeIds',
                      checked
                        ? [...values.assigneeIds, person.id]
                        : values.assigneeIds.filter((id) => id !== person.id),
                      { shouldDirty: true },
                    )
                  }
                />
              ))}
            </div>
          </fieldset>
          <fieldset
            className={styles.resourceAssignments}
            disabled={fieldDisabled('resourceIds')}
          >
            <legend>{t('resources')}</legend>
            {resources.isError ? (
              <ErrorState onRetry={() => void resources.refetch()} />
            ) : resources.isPending ? (
              <p role="status">{t('loading')}</p>
            ) : (
              <>
                <Field
                  type="search"
                  label={t('resourceSearch')}
                  value={resourceSearch}
                  onChange={setResourceSearch}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.preventDefault()
                  }}
                />
                <div className={styles.resourceChoices}>
                  {matchingResources.length === 0 && (
                    <span role="status">{t('common:empty')}</span>
                  )}
                  {matchingResources.map(({ code: id, names }) => (
                    <CheckboxField
                      key={id}
                      label={names[locale]}
                      checked={values.resourceIds.includes(id)}
                      onChange={(checked) =>
                        setValue(
                          'resourceIds',
                          checked
                            ? [...values.resourceIds, id]
                            : values.resourceIds.filter(
                                (current) => current !== id,
                              ),
                          { shouldDirty: true },
                        )
                      }
                    />
                  ))}
                </div>
              </>
            )}
          </fieldset>
          <Controller
            name="fixed"
            control={control}
            render={({ field }) => (
              <CheckboxField
                label={t('fixed')}
                checked={field.value}
                onChange={field.onChange}
                disabled={fieldDisabled('fixed')}
              />
            )}
          />
          <Controller
            name="milestone"
            control={control}
            render={({ field }) => (
              <CheckboxField
                label={t('milestone')}
                checked={field.value}
                onChange={field.onChange}
                disabled={fieldDisabled('milestone')}
              />
            )}
          />
          {attributes.map((definition) => (
            <AttributeField
              key={definition.id}
              definition={definition}
              value={
                definition.id in values.attributes
                  ? values.attributes[definition.id]
                  : initialValue(definition)
              }
              disabled={
                !canEdit || !definition.editable || !editable('attributes')
              }
              error={
                typeof errors.attributes?.[definition.id]?.message === 'string'
                  ? errors.attributes[definition.id]?.message
                  : undefined
              }
              onInvalidChange={trackInvalid(`attributes.${definition.id}`)}
              onChange={(value) =>
                setValue(`attributes.${definition.id}`, value, {
                  shouldDirty: true,
                  shouldValidate: true,
                })
              }
            />
          ))}
        </form>
      )}
      <ApiFeedback
        error={
          metadata.error ??
          (mutation.error instanceof ApiError &&
          ['duplicate-process-code', 'process-code-required'].includes(
            mutation.error.problem.code,
          )
            ? undefined
            : mutation.error) ??
          project.error ??
          sourceWbs.error ??
          reloadError
        }
      />
      {conflicting && base && current.isError && (
        <ApiFeedback error={current.error} />
      )}
      {conflicting && base && current.data && (
        <>
          {differences.some((row) => row.conflict) && (
            <p role="alert">{t('chooseConflicts')}</p>
          )}
          <DataTable
            tableId="process-editor"
            rows={differences}
            rowKey={(row) => row.key}
            columns={[
              { key: 'field', label: t('attributes'), render: label },
              {
                key: 'base',
                label: t('original'),
                render: (row) => formatConflict(row, row.original),
              },
              {
                key: 'current',
                label: t('current'),
                render: (row) => formatConflict(row, row.current),
              },
              {
                key: 'edited',
                label: t('edited'),
                render: (row) => formatConflict(row, row.edited),
              },
              {
                key: 'choice',
                label: t('useValue'),
                render: (row) => {
                  if (!row.conflict) return '—'
                  const key = choiceKey(row, current.data!.version)
                  return (
                    <SelectField
                      label={t('chooseField', { field: label(row) })}
                      placeholder={t('pleaseChoose')}
                      value={choices[key] ?? ''}
                      onChange={(value) =>
                        setChoices((previous) => ({
                          ...previous,
                          [key]: value,
                        }))
                      }
                      options={[
                        { value: 'edited', label: t('edited') },
                        { value: 'current', label: t('current') },
                      ]}
                    />
                  )
                },
              },
            ]}
          />
        </>
      )}
      {mutation.error && base && (
        <Button
          onClick={() => void reload()}
          pending={reloading}
          disabled={invalidDates.length > 0 || mutation.isPending}
          disabledReason={
            invalidDates.length
              ? t('invalidDate')
              : t('common:disabledReasons.pending')
          }
        >
          {t('reload')}
        </Button>
      )}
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
      {scheduleProcess && (
        <ChangeDialog
          projectId={projectId}
          processes={[scheduleProcess]}
          initialEdits={[
            {
              processId: scheduleProcess.id,
              startDate: values.startDate,
              endDate: values.endDate,
            },
          ]}
          onClose={() => setScheduleProcess(undefined)}
          onAccepted={() => onSaved(scheduleProcess)}
        />
      )}
    </Dialog>
  )
}
