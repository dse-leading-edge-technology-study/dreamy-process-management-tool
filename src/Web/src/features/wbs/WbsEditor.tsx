import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router-dom'
import {
  useCollection,
  useCollectionPages,
  useApi,
  useSave,
  useSession,
  type CreateInput,
  type Wbs,
  type WbsMetadata,
  type Change,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  Button,
  CheckboxField,
  DataTable,
  Dialog,
  ErrorState,
  Field,
  SelectField,
  TextAreaField,
  Toolbar,
} from '../../shared/ui'
import { nullableNumber } from './planning'
import styles from './wbs.module.css'

type Form = {
  name: string
  parentId: string
  order: string
  kind: Wbs['kind']
  status: Wbs['status']
  startDate: string
  endDate: string
  progress: string
  effort: string
  remainingEffort: string
  actualValue: string
  unit: string
  responsibleId: string
  assigneeIds: string[]
  dependencies: string[]
  deliverables: string
  issues: string
  comment: string
  progressBasis: string
  documentId: string
  numberingPolicy: 'preserve' | 'renumber'
  progressPolicy: 'manual' | 'effort-weighted'
  gate: '' | NonNullable<Wbs['gate']>
  issueRecords: {
    recordId: string
    title: string
    status: '' | 'open' | 'resolved'
    responsibleId: string
    kind: '' | 'issue' | 'risk' | 'decision'
    dueDate: string
    response: string
    documentIds: string[]
    relatedProcessIds: string[]
  }[]
  zeroWeight: '' | NonNullable<Wbs['progressAggregation']>['zeroWeight']
  missingWeight: '' | NonNullable<Wbs['progressAggregation']>['missingWeight']
  precision: string
  roundingMode: '' | NonNullable<Wbs['progressAggregation']>['rounding']['mode']
  reason: string
}
export function WbsEditor({
  task,
  projectId,
  tasks,
  metadata,
  evidenceOnly = false,
  startWithIssue = false,
  onClose,
}: {
  task: Wbs | null
  projectId: string
  tasks: Wbs[]
  metadata: WbsMetadata
  evidenceOnly?: boolean
  startWithIssue?: boolean
  onClose: () => void
}) {
  const { t, i18n } = useTranslation('wbs')
  const save = useSave('wbs'),
    session = useSession()
  const display = useDisplayPreferences()
  const displayDate = (value: string | null | undefined) =>
    value ? display.formatDate(value) : t('unscheduled')
  const api = useApi()
  const [datePreview, setDatePreview] = useState<Change | null>(null)
  const [operationKey, setOperationKey] = useState('')
  const [newIssueId] = useState(() => crypto.randomUUID())
  const [invalidDates, setInvalidDates] = useState<string[]>([])
  const trackInvalid = (name: string) => (invalid: boolean) =>
    setInvalidDates((current) =>
      current.includes(name) === invalid
        ? current
        : invalid
          ? [...current, name]
          : current.filter((item) => item !== name),
    )
  const documents = useCollection('jobs', {
    projectId,
    conditions: [{ field: 'kind', operator: 'eq', value: 'attachment' }],
  })
  const processes = useCollectionPages('processes', { projectId })
  const aggregation =
    task?.progressAggregation ?? metadata.progressAggregationDefaults
  const [hierarchyOpen, setHierarchyOpen] = useState(false)
  const form = useForm<Form>({
    defaultValues: {
      name: task?.name ?? '',
      parentId: task?.parentId ?? '',
      order: String(task?.order ?? tasks.length),
      kind: task?.kind ?? metadata.defaults.kind,
      status: task?.status ?? metadata.defaults.status,
      startDate: task?.startDate ?? '',
      endDate: task?.endDate ?? '',
      progress: task
        ? task.progress === null
          ? ''
          : String(task.progress)
        : metadata.defaults.progress === null
          ? ''
          : String(metadata.defaults.progress),
      effort: task?.effort == null ? '' : String(task.effort),
      remainingEffort:
        task?.remainingEffort == null ? '' : String(task.remainingEffort),
      actualValue: task?.actualValue == null ? '' : String(task.actualValue),
      unit: task?.unit ?? '',
      responsibleId: task?.responsibleId ?? '',
      assigneeIds: task?.assigneeIds ?? [],
      dependencies: task?.dependencies ?? [],
      deliverables: task?.deliverables?.join('\n') ?? '',
      issues: task?.issues?.join('\n') ?? '',
      comment: '',
      progressBasis: task?.progressBasis ?? '',
      documentId: '',
      numberingPolicy:
        task?.numberingPolicy ?? metadata.defaults.numberingPolicy,
      progressPolicy: task?.progressPolicy ?? metadata.defaults.progressPolicy,
      gate: task?.gate ?? '',
      zeroWeight: aggregation?.zeroWeight ?? '',
      missingWeight: aggregation?.missingWeight ?? '',
      precision:
        aggregation?.rounding.precision == null
          ? ''
          : String(aggregation.rounding.precision),
      roundingMode: aggregation?.rounding.mode ?? '',
      reason: '',
      issueRecords: [
        ...(task?.issueRecords?.map<Form['issueRecords'][number]>((record) => ({
          ...record,
          recordId: record.id,
          responsibleId: record.responsibleId ?? '',
          kind: record.kind ?? '',
          dueDate: record.dueDate ?? '',
          response: record.response ?? '',
          documentIds: record.documentIds ?? [],
          relatedProcessIds: record.relatedProcessIds ?? [],
        })) ?? []),
        ...(startWithIssue
          ? [
              {
                recordId: newIssueId,
                title: '',
                status: '' as const,
                responsibleId: '',
                kind: '' as const,
                dueDate: '',
                response: '',
                documentIds: [],
                relatedProcessIds: [],
              },
            ]
          : []),
      ],
    },
  })
  const issues = useFieldArray({ control: form.control, name: 'issueRecords' })
  const values = useWatch({ control: form.control })
  const datesChanged = Boolean(
    task &&
    ((values.startDate || null) !== (task.startDate ?? null) ||
      (values.endDate || null) !== (task.endDate ?? null)),
  )
  const previewDates = useMutation({
    mutationFn: async ({
      input,
      reason,
    }: {
      input: CreateInput<'wbs'>
      reason: string
    }) => {
      const project = await api.get('projects', projectId)
      return api.previewWbsChange({
        projectId,
        baseVersion: project.version,
        wbsId: task!.id,
        version: task!.version,
        startDate: input.startDate,
        endDate: input.endDate,
        reason,
        patches: input,
      })
    },
    onSuccess: (change) => {
      setDatePreview(change)
      setOperationKey(crypto.randomUUID())
    },
  })
  const requestDates = useMutation({
    mutationFn: () =>
      api.submitChange({
        previewId: datePreview!.id,
        reason: form.getValues('reason'),
        idempotencyKey: operationKey,
      }),
    onSuccess: (change) => setDatePreview(change),
  })
  const pending =
    save.isPending || previewDates.isPending || requestDates.isPending
  const numberField = (
    name: 'progress' | 'effort' | 'remainingEffort' | 'order' | 'actualValue',
    label: string,
    max?: number,
  ) => (
    <Controller
      name={name}
      control={form.control}
      rules={{
        validate: (value) =>
          value === '' ||
          (Number.isFinite(Number(value)) &&
            Number(value) >= 0 &&
            (max === undefined || Number(value) <= max)) ||
          t('invalidNumber'),
      }}
      render={({ field, fieldState }) => (
        <Field
          label={label}
          type="number"
          step="any"
          min={0}
          max={max}
          value={field.value}
          onChange={field.onChange}
          error={fieldState.error?.message}
        />
      )}
    />
  )
  const textField = (
    name: 'name' | 'startDate' | 'endDate' | 'documentId' | 'unit',
    label: string,
    type = 'text',
    required = false,
  ) => (
    <Controller
      name={name}
      control={form.control}
      rules={required ? { required: t('required') } : undefined}
      render={({ field, fieldState }) => (
        <Field
          label={label}
          type={type}
          required={required}
          value={field.value}
          onChange={field.onChange}
          onInvalidChange={trackInvalid(name)}
          error={fieldState.error?.message}
        />
      )}
    />
  )
  const textarea = (
    name: 'deliverables' | 'issues' | 'comment' | 'progressBasis',
    label: string,
  ) => (
    <Controller
      name={name}
      control={form.control}
      render={({ field }) => (
        <TextAreaField
          label={label}
          value={field.value}
          onChange={field.onChange}
          rows={3}
        />
      )}
    />
  )
  const submit = form.handleSubmit(async (input) => {
    // Unparsable date text is emitted as '' and must not be saved as empty.
    if (invalidDates.length > 0) return
    if (input.startDate && input.endDate && input.endDate < input.startDate) {
      form.setError('endDate', { message: t('invalidDates') })
      return
    }
    if (
      input.kind !== 'milestone' &&
      Boolean(input.startDate) !== Boolean(input.endDate)
    ) {
      form.setError(input.startDate ? 'endDate' : 'startDate', {
        message: t('required'),
      })
      return
    }
    if (
      input.issueRecords.some(
        (record) =>
          !record.title.trim() ||
          !record.status ||
          Boolean(metadata.issueKinds?.length && !record.kind),
      )
    ) {
      form.setError('issueRecords', { message: t('required') })
      return
    }
    const hasAggregation = Boolean(
      input.zeroWeight || input.missingWeight || input.roundingMode,
    )
    if (
      hasAggregation &&
      (!input.zeroWeight || !input.missingWeight || !input.roundingMode)
    ) {
      form.setError('roundingMode', { message: t('required') })
      return
    }
    if (
      input.precision !== '' &&
      (!Number.isInteger(Number(input.precision)) ||
        Number(input.precision) < 0)
    ) {
      form.setError('precision', { message: t('invalidNumber') })
      return
    }
    const evidence = [...(task?.evidence ?? [])]
    if (
      session.data?.user &&
      (input.comment ||
        input.documentId ||
        input.progress !==
          (task?.progress == null ? '' : String(task.progress)))
    ) {
      evidence.push({
        actorId: session.data.user.id,
        recordedAt: new Date().toISOString(),
        comment: input.comment,
        documentId: input.documentId || null,
      })
    }
    const base: CreateInput<'wbs'> = {
      ...task,
      projectId,
      name: input.name,
      names:
        task && task.name === input.name
          ? task.names
          : { ja: input.name, en: input.name },
      description: task?.description ?? '',
      code: task?.code ?? '',
      parentId: input.parentId || null,
      order: Number(input.order),
      kind: input.kind,
      status: input.status,
      startDate: input.startDate || null,
      endDate: input.endDate || null,
      progress: nullableNumber(input.progress),
      effort: nullableNumber(input.effort),
      remainingEffort: nullableNumber(input.remainingEffort),
      responsibleId: input.responsibleId || null,
      actualValue: nullableNumber(input.actualValue),
      unit: input.unit,
      assigneeIds: input.assigneeIds,
      dependencies: input.dependencies,
      processIds: task?.processIds ?? [],
      progressBasis: input.progressBasis,
      comments: input.comment
        ? [...(task?.comments ?? []), input.comment]
        : (task?.comments ?? []),
      deliverables: input.deliverables
        .split('\n')
        .filter((value) => value.trim()),
      issues: input.issues.split('\n').filter((value) => value.trim()),
      evidence,
      numberingPolicy: input.numberingPolicy,
      progressPolicy: input.progressPolicy,
      progressAggregation: hasAggregation
        ? {
            zeroWeight: input.zeroWeight as NonNullable<
              Wbs['progressAggregation']
            >['zeroWeight'],
            missingWeight: input.missingWeight as NonNullable<
              Wbs['progressAggregation']
            >['missingWeight'],
            rounding: {
              precision: nullableNumber(input.precision),
              mode: input.roundingMode as NonNullable<
                Wbs['progressAggregation']
              >['rounding']['mode'],
            },
          }
        : undefined,
      gate: input.gate || undefined,
      issueRecords: input.issueRecords.map((record) => ({
        id: record.recordId,
        title: record.title,
        status: record.status as 'open' | 'resolved',
        responsibleId: record.responsibleId || null,
        kind: record.kind || undefined,
        dueDate: record.dueDate || null,
        response: record.response,
        documentIds: record.documentIds,
        relatedProcessIds: record.relatedProcessIds,
      })),
    }
    try {
      if (datesChanged) {
        if (!input.reason.trim()) {
          form.setError('reason', { message: t('required') })
          return
        }
        await previewDates.mutateAsync({ input: base, reason: input.reason })
        return
      }
      if (task)
        await save.mutateAsync({
          id: task.id,
          input: { ...base, version: task.version },
        })
      else await save.mutateAsync({ input: base })
      onClose()
    } catch {
      /* Input is retained for correction or retry. */
    }
  })
  const descendantIds = new Set<string>()
  const descendants = (id: string) =>
    tasks
      .filter((row) => row.parentId === id)
      .forEach((row) => {
        if (!descendantIds.has(row.id)) {
          descendantIds.add(row.id)
          descendants(row.id)
        }
      })
  if (task) {
    descendantIds.add(task.id)
    descendants(task.id)
  }
  return (
    <Dialog
      title={t(
        startWithIssue
          ? 'addIssue'
          : evidenceOnly
            ? 'evidence'
            : task
              ? 'edit'
              : 'add',
      )}
      open
      onClose={() => {
        if (!pending) onClose()
      }}
      dirty={form.formState.isDirty}
      footer={
        <>
          <Button
            disabled={pending}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={() => setHierarchyOpen(true)}
          >
            {t('hierarchy')}
          </Button>
          <Button
            variant="primary"
            pending={pending}
            onClick={() => void submit()}
          >
            {t('save')}
          </Button>
        </>
      }
    >
      <form className={styles.form} onSubmit={submit}>
        {datesChanged && (
          <Controller
            name="reason"
            control={form.control}
            render={({ field, fieldState }) => (
              <TextAreaField
                label={t('reason')}
                value={field.value}
                onChange={field.onChange}
                error={fieldState.error?.message}
              />
            )}
          />
        )}
        {!evidenceOnly && (
          <>
            {textField('name', t('name'), 'text', true)}
            <Controller
              name="parentId"
              control={form.control}
              render={({ field }) => (
                <SelectField
                  native
                  label={t('parent')}
                  value={field.value}
                  onChange={field.onChange}
                  options={[
                    { value: '', label: t('root') },
                    ...tasks
                      .filter((row) => !descendantIds.has(row.id))
                      .map((row) => ({
                        value: row.id,
                        label: `${row.code} ${row.name}`,
                      })),
                  ]}
                />
              )}
            />
            {numberField('order', t('order'))}
            <Controller
              name="kind"
              control={form.control}
              render={({ field }) => (
                <SelectField
                  native
                  label={t('kind')}
                  value={field.value}
                  onChange={field.onChange}
                  options={metadata.kinds.map((kind) => ({
                    value: kind.code,
                    label:
                      kind.names[i18n.resolvedLanguage === 'en' ? 'en' : 'ja'],
                  }))}
                />
              )}
            />
            {textField('startDate', t('startDate'), 'date')}
            {textField('endDate', t('endDate'), 'date')}
            <Controller
              name="status"
              control={form.control}
              render={({ field }) => (
                <SelectField
                  native
                  label={t('status')}
                  value={field.value}
                  onChange={field.onChange}
                  options={(['open', 'in-progress', 'completed'] as const).map(
                    (value) => ({ value, label: t(value) }),
                  )}
                />
              )}
            />
            <Controller
              name="responsibleId"
              control={form.control}
              render={({ field }) => (
                <SelectField
                  native
                  label={t('responsible')}
                  value={field.value}
                  onChange={field.onChange}
                  options={[
                    { value: '', label: '—' },
                    ...metadata.assignees.map((user) => ({
                      value: user.id,
                      label: user.name,
                    })),
                  ]}
                />
              )}
            />
            <fieldset>
              <legend>{t('assignees')}</legend>
              <Controller
                name="assigneeIds"
                control={form.control}
                render={({ field }) => (
                  <div className={styles.choices}>
                    {metadata.assignees.map((user) => (
                      <CheckboxField
                        key={user.id}
                        label={user.name}
                        checked={field.value.includes(user.id)}
                        onChange={(checked) =>
                          field.onChange(
                            checked
                              ? [...field.value, user.id]
                              : field.value.filter((id) => id !== user.id),
                          )
                        }
                      />
                    ))}
                  </div>
                )}
              />
            </fieldset>
            <fieldset>
              <legend>{t('predecessors')}</legend>
              <Controller
                name="dependencies"
                control={form.control}
                render={({ field }) => (
                  <div className={styles.choices}>
                    {tasks
                      .filter((row) => row.id !== task?.id)
                      .map((row) => (
                        <CheckboxField
                          key={row.id}
                          label={`${row.code} ${row.name}`}
                          checked={field.value.includes(row.id)}
                          onChange={(checked) =>
                            field.onChange(
                              checked
                                ? [...field.value, row.id]
                                : field.value.filter((id) => id !== row.id),
                            )
                          }
                        />
                      ))}
                  </div>
                )}
              />
            </fieldset>
            {textarea('deliverables', t('deliverables'))}
          </>
        )}
        {numberField('progress', t('progress'), 100)}
        {numberField('effort', t('effort'))}
        {numberField('remainingEffort', t('remaining'))}
        {numberField('actualValue', t('actual'))}
        {textField('unit', t('unit'))}
        {metadata.progressAggregationOptions && (
          <fieldset className={styles.full}>
            <legend>{t('progressAggregation')}</legend>
            <Toolbar>
              <Controller
                name="zeroWeight"
                control={form.control}
                render={({ field }) => (
                  <SelectField
                    native
                    label={t('zeroWeight')}
                    value={field.value}
                    onChange={field.onChange}
                    options={[
                      { value: '', label: '—' },
                      ...metadata.progressAggregationOptions!.zeroWeight.map(
                        (value) => ({
                          value,
                          label: t(`zeroWeightOptions.${value}`),
                        }),
                      ),
                    ]}
                  />
                )}
              />
              <Controller
                name="missingWeight"
                control={form.control}
                render={({ field }) => (
                  <SelectField
                    native
                    label={t('missingWeight')}
                    value={field.value}
                    onChange={field.onChange}
                    options={[
                      { value: '', label: '—' },
                      ...metadata.progressAggregationOptions!.missingWeight.map(
                        (value) => ({
                          value,
                          label: t(`missingWeightOptions.${value}`),
                        }),
                      ),
                    ]}
                  />
                )}
              />
              <Controller
                name="precision"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field
                    type="number"
                    step="1"
                    min={0}
                    label={t('precision')}
                    value={field.value}
                    onChange={field.onChange}
                    error={fieldState.error?.message}
                  />
                )}
              />
              <Controller
                name="roundingMode"
                control={form.control}
                render={({ field, fieldState }) => (
                  <SelectField
                    native
                    label={t('roundingMode')}
                    value={field.value}
                    onChange={field.onChange}
                    error={fieldState.error?.message}
                    options={[
                      { value: '', label: '—' },
                      ...metadata.progressAggregationOptions!.roundingModes.map(
                        (value) => ({
                          value,
                          label: t(`roundingOptions.${value}`),
                        }),
                      ),
                    ]}
                  />
                )}
              />
            </Toolbar>
          </fieldset>
        )}
        {textarea('progressBasis', t('evidence'))}
        {textField('documentId', t('document'))}
        {textarea('comment', t('comment'))}
        {textarea('issues', t('issues'))}
        <Controller
          name="gate"
          control={form.control}
          render={({ field }) => (
            <SelectField
              native
              label={t('gate')}
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: '', label: '—' },
                ...(['none', 'pending', 'approved', 'returned'] as const).map(
                  (value) => ({ value, label: t(`gateStates.${value}`) }),
                ),
              ]}
            />
          )}
        />
        <section className={styles.full}>
          <Toolbar>
            <h3>{t('issues')}</h3>
            <Button
              onClick={() =>
                issues.append({
                  recordId: crypto.randomUUID(),
                  title: '',
                  status: '',
                  responsibleId: '',
                  kind: '',
                  dueDate: '',
                  response: '',
                  documentIds: [],
                  relatedProcessIds: [],
                })
              }
            >
              {t('addIssue')}
            </Button>
          </Toolbar>
          {issues.fields.map((record, index) => (
            <fieldset className={styles.issue} key={record.id}>
              <Controller
                name={`issueRecords.${index}.title`}
                control={form.control}
                render={({ field }) => (
                  <Field
                    label={t('issueTitle')}
                    value={field.value}
                    onChange={field.onChange}
                    required
                  />
                )}
              />
              {metadata.issueKinds && (
                <Controller
                  name={`issueRecords.${index}.kind`}
                  control={form.control}
                  render={({ field }) => (
                    <SelectField
                      native
                      label={t('issueKind')}
                      value={field.value}
                      onChange={field.onChange}
                      required
                      options={[
                        { value: '', label: '—' },
                        ...metadata.issueKinds!.map((kind) => ({
                          value: kind.code,
                          label:
                            kind.names[
                              i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
                            ],
                        })),
                      ]}
                    />
                  )}
                />
              )}
              <Controller
                name={`issueRecords.${index}.status`}
                control={form.control}
                render={({ field }) => (
                  <SelectField
                    native
                    label={t('issueStatus')}
                    value={field.value}
                    onChange={field.onChange}
                    required
                    options={[
                      { value: '', label: '—' },
                      ...(metadata.issueStatuses ?? []).map((status) => ({
                        value: status.code,
                        label:
                          status.names[
                            i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
                          ],
                      })),
                    ]}
                  />
                )}
              />
              <Controller
                name={`issueRecords.${index}.dueDate`}
                control={form.control}
                render={({ field }) => (
                  <Field
                    label={t('dueDate')}
                    type="date"
                    value={field.value}
                    onChange={field.onChange}
                    onInvalidChange={trackInvalid(`issue-${record.id}`)}
                  />
                )}
              />
              <Controller
                name={`issueRecords.${index}.response`}
                control={form.control}
                render={({ field }) => (
                  <TextAreaField
                    label={t('response')}
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
              <fieldset>
                <legend>{t('documents')}</legend>
                {documents.isError && (
                  <ErrorState onRetry={() => void documents.refetch()} />
                )}
                <Controller
                  name={`issueRecords.${index}.documentIds`}
                  control={form.control}
                  render={({ field }) => (
                    <div className={styles.choices}>
                      {(documents.data?.items ?? [])
                        .filter((document) => document.kind === 'attachment')
                        .map((document) => (
                          <div key={document.id}>
                            <CheckboxField
                              label={document.name}
                              checked={field.value.includes(document.id)}
                              onChange={(checked) =>
                                field.onChange(
                                  checked
                                    ? [...field.value, document.id]
                                    : field.value.filter(
                                        (id) => id !== document.id,
                                      ),
                                )
                              }
                            />
                            {field.value.includes(document.id) && (
                              <Link
                                to={`/jobs?jobId=${encodeURIComponent(document.id)}&projectId=${encodeURIComponent(projectId)}`}
                              >
                                {document.fileName || document.name}
                              </Link>
                            )}
                          </div>
                        ))}
                    </div>
                  )}
                />
              </fieldset>
              <fieldset>
                <legend>{t('issueProcesses')}</legend>
                {processes.isError && (
                  <ErrorState onRetry={() => void processes.refetch()} />
                )}
                <Controller
                  name={`issueRecords.${index}.relatedProcessIds`}
                  control={form.control}
                  render={({ field }) => (
                    <div className={styles.choices}>
                      {(processes.data ?? []).map((process) => (
                        <div key={process.id}>
                          <CheckboxField
                            label={`${process.code} ${process.names[i18n.resolvedLanguage === 'en' ? 'en' : 'ja'] || process.name}`}
                            checked={field.value.includes(process.id)}
                            onChange={(checked) =>
                              field.onChange(
                                checked
                                  ? [...field.value, process.id]
                                  : field.value.filter(
                                      (id) => id !== process.id,
                                    ),
                              )
                            }
                          />
                          {field.value.includes(process.id) && (
                            <Link
                              to={`/projects/${projectId}/processes/${process.id}`}
                            >
                              {process.names[
                                i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
                              ] || process.name}
                            </Link>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                />
              </fieldset>
              <Controller
                name={`issueRecords.${index}.responsibleId`}
                control={form.control}
                render={({ field }) => (
                  <SelectField
                    native
                    label={t('responsible')}
                    value={field.value}
                    onChange={field.onChange}
                    options={[
                      { value: '', label: '—' },
                      ...metadata.assignees.map((user) => ({
                        value: user.id,
                        label: user.name,
                      })),
                    ]}
                  />
                )}
              />
              <Button variant="ghost" onClick={() => issues.remove(index)}>
                {t('removeIssue')}
              </Button>
            </fieldset>
          ))}
          {form.formState.errors.issueRecords?.message && (
            <p role="alert">{form.formState.errors.issueRecords.message}</p>
          )}
        </section>
        {task?.evidence && task.evidence.length > 0 && (
          <div className={styles.full}>
            <DataTable
              tableId="wbs-editor-1"
              rows={task.evidence}
              rowKey={(entry) => `${entry.recordedAt}:${entry.actorId}`}
              columns={[
                {
                  key: 'actorId',
                  label: t('updatedBy'),
                  render: (entry) =>
                    metadata.assignees.find((user) => user.id === entry.actorId)
                      ?.name ?? entry.actorId,
                },
                {
                  key: 'recordedAt',
                  label: t('updatedAt'),
                  render: (entry) => display.formatDateTime(entry.recordedAt),
                },
                { key: 'comment', label: t('comment') },
                { key: 'documentId', label: t('document') },
              ]}
            />
          </div>
        )}
        {(save.isError || previewDates.isError) && (
          <div className={styles.full}>
            <ErrorState
              description={(save.error ?? previewDates.error)?.message}
            />
          </div>
        )}
        <button type="submit" hidden />
      </form>
      <Dialog
        title={t(
          datePreview?.status === 'pending' ? 'submitted' : 'datePreview',
        )}
        open={Boolean(datePreview)}
        onClose={() => {
          if (requestDates.isPending) return
          if (datePreview?.status === 'pending') onClose()
          else setDatePreview(null)
        }}
        footer={
          datePreview?.status === 'pending' ? (
            <Button onClick={onClose}>{t('close')}</Button>
          ) : (
            <Button
              variant="primary"
              pending={requestDates.isPending}
              disabled={!datePreview || !datePreview.diffs.length}
              disabledReason={t(
                `common:disabledReasons.${!datePreview ? 'preview' : 'noDiff'}`,
              )}
              onClick={() => requestDates.mutate()}
            >
              {t('requestChange')}
            </Button>
          )
        }
      >
        {datePreview && (
          <>
            <DataTable
              tableId="wbs-editor-2"
              rows={datePreview.diffs}
              rowKey={(diff) => `${diff.resource}:${diff.entityId}`}
              columns={[
                {
                  key: 'entityId',
                  label: t('name'),
                  render: (diff) =>
                    diff.after && 'name' in diff.after
                      ? diff.after.name
                      : diff.entityId,
                },
                {
                  key: 'startDate',
                  label: t('startDate'),
                  render: (diff) => (
                    <span>
                      {diff.before && 'startDate' in diff.before
                        ? displayDate(diff.before.startDate)
                        : t('unscheduled')}{' '}
                      →{' '}
                      {diff.after && 'startDate' in diff.after
                        ? displayDate(diff.after.startDate)
                        : t('unscheduled')}
                    </span>
                  ),
                },
                {
                  key: 'endDate',
                  label: t('endDate'),
                  render: (diff) => (
                    <span>
                      {diff.before && 'endDate' in diff.before
                        ? displayDate(diff.before.endDate)
                        : t('unscheduled')}{' '}
                      →{' '}
                      {diff.after && 'endDate' in diff.after
                        ? displayDate(diff.after.endDate)
                        : t('unscheduled')}
                    </span>
                  ),
                },
              ]}
            />
            {datePreview.exclusions.map((exclusion) => (
              <p key={exclusion.entityId}>
                {exclusion.entityId}:{' '}
                {t(`exclusions.${exclusion.reason}`, {
                  defaultValue: exclusion.reason,
                })}
              </p>
            ))}
            {datePreview.warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
            {requestDates.isError && (
              <ErrorState description={requestDates.error.message} />
            )}
          </>
        )}
      </Dialog>
      <Dialog
        title={t('hierarchy')}
        open={hierarchyOpen}
        onClose={() => setHierarchyOpen(false)}
      >
        <Toolbar>
          <Controller
            name="numberingPolicy"
            control={form.control}
            render={({ field }) => (
              <SelectField
                native
                label={t('numbering')}
                value={field.value}
                onChange={field.onChange}
                options={(['preserve', 'renumber'] as const).map((value) => ({
                  value,
                  label: t(value),
                }))}
              />
            )}
          />
          <Controller
            name="progressPolicy"
            control={form.control}
            render={({ field }) => (
              <SelectField
                native
                label={t('progressPolicy')}
                value={field.value}
                onChange={field.onChange}
                options={(['manual', 'effort-weighted'] as const).map(
                  (value) => ({ value, label: t(value) }),
                )}
              />
            )}
          />
        </Toolbar>
        <DataTable
          tableId="wbs-editor-3"
          rows={[
            {
              id: task?.id ?? 'new',
              name: values.name,
              parent:
                tasks.find((row) => row.id === values.parentId)?.name ??
                t('root'),
              code: task?.code ?? t('automatic'),
            },
          ]}
          rowKey={(row) => row.id}
          columns={[
            { key: 'name', label: t('name') },
            { key: 'parent', label: t('parent') },
            { key: 'code', label: t('code') },
          ]}
        />
      </Dialog>
    </Dialog>
  )
}
