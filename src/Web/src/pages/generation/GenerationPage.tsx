import { useEffect, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  useApi,
  useCollection,
  useEntity,
  type AttributeValue,
  type Change,
  type GenerationInput,
  type Master,
  type Process,
  type Project,
  invalidateFresh,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  Button,
  Card,
  CheckboxField,
  DataTable,
  Dialog,
  Drawer,
  ErrorState,
  Field,
  PageHeader,
  SelectField,
  StatusBadge,
  TextAreaField,
  Toolbar,
} from '../../shared/ui'
import formLayout from '../../shared/ui/form-layout.module.css'
import {
  applyRequest,
  previewMatches,
} from '../../features/generation/generation'
import { useGenerationLabel } from '../../features/generation/useGenerationLabel'
import styles from './generation.module.css'
import { GenerationDetails } from '../../features/generation/GenerationDetails'

const conditionKeys = [
  'factory',
  'productionType',
  'costCode',
  'model',
  'modelType',
  'quantity',
  'length',
] as const
type Inputs = Record<string, string>
function GenerationForm({
  project,
  templates,
}: {
  project: Project
  templates: Master[]
}) {
  const { t, i18n } = useTranslation('generation')
  const display = useDisplayPreferences()
  const api = useApi(),
    navigate = useNavigate(),
    client = useQueryClient()
  const form = useForm<Inputs>({
    defaultValues: {
      templateId: '',
      policy: '',
      orderNumber: String(project.attributes?.orderNumber ?? ''),
      productionNumber: String(project.attributes?.productionNumber ?? ''),
      typeCode: String(project.attributes?.typeCode ?? ''),
      startDate: project.startDate,
      ...Object.fromEntries(
        conditionKeys.map((key) => [
          key,
          String(project.attributes?.[key] ?? ''),
        ]),
      ),
    },
  })
  const values = useWatch({ control: form.control }) as Inputs
  const template = templates.find((item) => item.id === values.templateId)
  const generationRules = useQuery({
    queryKey: ['workspace', 'generation-rules', project.id, template?.id],
    queryFn: () => api.getGenerationRules(project.id, template!.id),
    enabled: Boolean(template),
  })
  const [preview, setPreview] = useState<{
    change: Change
    input: GenerationInput
  } | null>(null)
  const [result, setResult] = useState<{ generationId: string | undefined }>()
  const [confirmation, setConfirmation] = useState(false)
  const [reason, setReason] = useState('')
  const [selected, setSelected] = useState<Process | null>(null)
  const [operationKey, setOperationKey] = useState<string | null>(null)
  const [expiredId, setExpiredId] = useState<string | null>(null)
  useEffect(() => {
    if (!preview) return
    let timer: number
    const check = () => {
      const remaining =
        new Date(preview.change.expiresAt).getTime() - Date.now()
      if (remaining <= 0) setExpiredId(preview.change.id)
      else timer = window.setTimeout(check, Math.min(remaining, 2_147_483_647))
    }
    timer = window.setTimeout(check, 0)
    return () => window.clearTimeout(timer)
  }, [preview])
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  // Project attributes with the same ID prefill template inputs.
  const projectValue = (key: string) => {
    const value = project.attributes?.[key]
    return value === null || value === undefined || value === ''
      ? undefined
      : value
  }
  const generationLabel = useGenerationLabel()
  const definitions = template?.inputDefinitions ?? template?.definitions ?? []
  const policyDefinition = definitions.find((field) => field.id === 'policy')
  const policyCodes =
    template?.policyOptions ??
    policyDefinition?.options?.map((option) => option.code) ??
    String(template?.values.policyOptions ?? '')
      .split(',')
      .filter(Boolean)
  const request = (): GenerationInput => {
    const conditions: Record<string, AttributeValue> = {}
    for (const key of new Set([
      ...conditionKeys,
      ...definitions.map((field) => field.id),
    ])) {
      if (
        [
          'templateId',
          'policy',
          'startDate',
          'orderNumber',
          'productionNumber',
          'typeCode',
        ].includes(key)
      )
        continue
      const definition = definitions.find((field) => field.id === key)
      const value = values[key] ?? ''
      conditions[key] =
        value === ''
          ? (definition?.defaultValue ?? null)
          : definition?.type === 'number' ||
              key === 'quantity' ||
              key === 'length'
            ? Number(value)
            : definition?.type === 'boolean'
              ? value === 'true'
              : value
    }
    return {
      projectId: project.id,
      baseVersion: project.version,
      templateId: values.templateId,
      templateVersion: template?.version,
      startDate: values.startDate || undefined,
      policy: values.policy
        ? (values.policy as GenerationInput['policy'])
        : undefined,
      orderNumber: values.orderNumber,
      productionNumber: values.productionNumber,
      typeCode: values.typeCode,
      conditions,
    }
  }
  const input = request()
  const current = previewMatches(preview, input)
  const trial = useMutation({
    mutationFn: (trialInput: GenerationInput) =>
      api.trialGeneration(trialInput),
    retry: false,
    onSuccess: (change, trialInput) => {
      setPreview({ change, input: trialInput })
      setOperationKey(null)
    },
  })
  const showResult = async (generationId: string | undefined) => {
    await invalidateFresh(client, { queryKey: ['workspace'] })
    setResult({ generationId })
  }
  const apply = useMutation({
    mutationFn: () =>
      api.applyGeneration(
        applyRequest(
          preview!.change.id,
          reason,
          operationKey ?? crypto.randomUUID(),
        ),
      ),
    retry: false,
    onSuccess: (change) => showResult(change.id),
  })
  const receipt = useMutation({
    mutationFn: () => api.getOperationReceipt(operationKey!),
    retry: false,
    onSuccess: async (result) => {
      if (result.status === 'accepted') {
        await showResult(result.result?.id)
      }
    },
  })
  const validate = () => {
    let valid = true
    for (const key of [
      'templateId',
      ...(generationRules.data?.overwritePolicyRequired ? ['policy'] : []),
      ...(generationRules.data?.baseDateRequired ? ['startDate'] : []),
      ...definitions
        .filter(
          (field) =>
            field.required && !['policy', 'startDate'].includes(field.id),
        )
        .map((field) => field.id),
    ]) {
      const defaultValue = definitions.find(
        (field) => field.id === key,
      )?.defaultValue
      if (
        !values[key] &&
        (defaultValue === null ||
          defaultValue === undefined ||
          defaultValue === '')
      ) {
        form.setError(key, { message: t('required') })
        valid = false
      }
    }
    for (const field of definitions.filter(
      (field) => field.type === 'number',
    )) {
      const value = values[field.id]
      if (
        value &&
        (!Number.isFinite(Number(value)) ||
          (field.minimum !== undefined && Number(value) < field.minimum) ||
          (field.maximum !== undefined && Number(value) > field.maximum))
      ) {
        form.setError(field.id, { message: t('invalid') })
        valid = false
      }
    }
    return valid
  }
  const fieldControl = (key: string, label: string, type = 'text') => {
    const definition = definitions.find((field) => field.id === key)
    const required =
      key === 'startDate'
        ? generationRules.data?.baseDateRequired
        : definition?.required
    return (
      <Controller
        key={key}
        name={key}
        control={form.control}
        defaultValue={String(
          projectValue(key) ?? definition?.defaultValue ?? '',
        )}
        render={({ field, fieldState }) =>
          definition?.type === 'boolean' ? (
            <CheckboxField
              label={label}
              checked={field.value === 'true'}
              onChange={(checked) => field.onChange(String(checked))}
              disabled={!definition.editable}
            />
          ) : definition?.options ? (
            <SelectField
              native
              label={label}
              value={field.value ?? ''}
              onChange={field.onChange}
              name={key}
              options={[
                { value: '', label: '—' },
                ...definition.options!.map((option) => ({
                  value: option.code,
                  label: option.names[language] || option.names.ja,
                })),
              ]}
              required={required}
              disabled={!definition.editable}
              error={fieldState.error?.message}
            />
          ) : (
            <Field
              label={label}
              value={field.value ?? ''}
              onChange={field.onChange}
              name={key}
              type={
                definition?.type === 'date'
                  ? 'date'
                  : definition?.type === 'number'
                    ? 'number'
                    : type
              }
              required={required}
              readOnly={definition ? !definition.editable : false}
              min={definition?.minimum}
              max={definition?.maximum}
              step="any"
              error={fieldState.error?.message}
            />
          )
        }
      />
    )
  }
  const diffs =
    preview?.change.diffs.filter((diff) => diff.resource === 'processes') ?? []
  const processLabel = (process: Pick<Process, 'code' | 'name' | 'names'>) => ({
    code: process.code,
    name: process.names[language] || process.name,
  })
  const processLabels = new Map(
    diffs.map((diff) => [
      diff.entityId,
      processLabel((diff.after ?? diff.before) as Process),
    ]),
  )
  for (const row of preview?.change.generationDetails?.allocation?.rows ?? []) {
    if (row.retainedProcess && !processLabels.has(row.entityId))
      processLabels.set(row.entityId, processLabel(row.retainedProcess))
  }
  const selectedDiff = diffs.find((diff) => diff.entityId === selected?.id)
  const displayValue = (value: unknown) =>
    value == null
      ? '—'
      : typeof value === 'number'
        ? display.formatNumber(value)
        : Array.isArray(value)
          ? value.join(', ')
          : String(value)
  // The confirmation owns a navigation guard until it is unmounted.
  if (result)
    return <Navigate to={`/projects/${project.id}/processes`} state={result} />
  return (
    <div className={styles.page}>
      <PageHeader title={t('title')} />
      <Card>
        <form
          className={formLayout.form}
          onSubmit={form.handleSubmit(() => {
            if (validate()) trial.mutate(input)
          })}
        >
          <Controller
            name="templateId"
            control={form.control}
            render={({ field, fieldState }) => (
              <SelectField
                native
                label={t('template')}
                value={field.value}
                onChange={(value) => {
                  field.onChange(value)
                  form.clearErrors()
                  const selectedTemplate = templates.find(
                    (item) => item.id === value,
                  )
                  for (const definition of selectedTemplate?.inputDefinitions ??
                    selectedTemplate?.definitions ??
                    []) {
                    const initial =
                      projectValue(definition.id) ?? definition.defaultValue
                    if (
                      definition.id !== 'policy' &&
                      !form.getValues(definition.id) &&
                      initial !== null
                    )
                      form.setValue(definition.id, String(initial))
                  }
                }}
                required
                error={fieldState.error?.message}
                options={[
                  { value: '', label: '—' },
                  ...templates.map((item) => ({
                    value: item.id,
                    label: `${item.names[language] || item.name} · ${t('version')} ${item.version}`,
                  })),
                ]}
              />
            )}
          />
          {fieldControl('orderNumber', t('order'))}
          {fieldControl('productionNumber', t('production'))}
          {fieldControl('startDate', t('startDate'), 'date')}
          {fieldControl('typeCode', t('type'))}
          {conditionKeys.map((key) =>
            fieldControl(
              key,
              t(key),
              key === 'quantity' || key === 'length' ? 'number' : 'text',
            ),
          )}
          {definitions
            .filter(
              (field) =>
                ![
                  ...conditionKeys,
                  'templateId',
                  'policy',
                  'orderNumber',
                  'productionNumber',
                  'startDate',
                  'typeCode',
                ].includes(field.id),
            )
            .map((field) =>
              fieldControl(
                field.id,
                generationLabel(field.id, field.names) ?? field.names.ja,
              ),
            )}
          <Controller
            name="policy"
            control={form.control}
            render={({ field, fieldState }) => (
              <SelectField
                native
                label={t('policy')}
                value={field.value}
                onChange={field.onChange}
                required={generationRules.data?.overwritePolicyRequired}
                error={fieldState.error?.message}
                options={[
                  { value: '', label: '—' },
                  ...policyCodes.map((value) => ({
                    value,
                    label:
                      policyDefinition?.options?.find(
                        (option) => option.code === value,
                      )?.names[language] || t(value),
                  })),
                ]}
              />
            )}
          />
          <Toolbar className={formLayout.actions}>
            <Button
              onClick={() => navigate(`/projects/${project.id}/processes`)}
            >
              {t('cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              pending={trial.isPending}
              disabled={!template || !generationRules.data}
              disabledReason={t(
                `common:disabledReasons.${!templates.length ? 'noTemplate' : !template ? 'template' : 'loading'}`,
              )}
            >
              {t('trial')}
            </Button>
            <Button
              disabled={
                !current ||
                !preview?.change.diffs.length ||
                trial.isPending ||
                apply.isPending ||
                Boolean(preview && expiredId === preview.change.id)
              }
              disabledReason={t(
                `common:disabledReasons.${trial.isPending || apply.isPending ? 'pending' : preview && expiredId === preview.change.id ? 'expired' : !current ? 'preview' : 'noDiff'}`,
              )}
              onClick={() => {
                setConfirmation(true)
                if (!operationKey) setOperationKey(crypto.randomUUID())
              }}
            >
              {t('apply')}
            </Button>
          </Toolbar>
          {generationRules.isError && (
            <ErrorState
              description={generationRules.error.message}
              onRetry={() => void generationRules.refetch()}
            />
          )}
        </form>
      </Card>
      {trial.isError && (
        <ErrorState
          description={trial.error.message}
          onRetry={() => {
            if (validate()) trial.mutate(request())
          }}
        />
      )}
      {preview && (
        <Card title={t('candidates')}>
          {diffs.some(
            (diff) => diff.after && !(diff.after as Process).typeCode,
          ) && <p role="status">{t('missingProcessType')}</p>}
          <DataTable
            tableId="generation-1"
            rows={diffs}
            rowKey={(diff) => diff.entityId}
            onRowClick={(diff) =>
              setSelected((diff.after ?? diff.before) as Process)
            }
            columns={[
              {
                key: 'operation',
                label: t('operation'),
                render: (diff) => (
                  <StatusBadge
                    status={
                      diff.before
                        ? diff.after
                          ? 'pending'
                          : 'deleted'
                        : 'success'
                    }
                    label={t(
                      diff.before ? (diff.after ? 'change' : 'remove') : 'add',
                    )}
                  />
                ),
              },
              {
                key: 'code',
                label: t('code'),
                render: (diff) => processLabels.get(diff.entityId)?.code,
              },
              {
                key: 'name',
                label: t('name'),
                render: (diff) => processLabels.get(diff.entityId)?.name,
              },
              {
                key: 'parent',
                label: t('parent'),
                render: (diff) =>
                  ((diff.after ?? diff.before) as Process).parentId ?? '—',
              },
              {
                key: 'before',
                label: t('before'),
                render: (diff) =>
                  diff.before
                    ? `${(diff.before as Process).effort ?? '—'} ${(diff.before as Process).unit}`
                    : '—',
              },
              {
                key: 'after',
                label: t('after'),
                render: (diff) =>
                  diff.after
                    ? `${(diff.after as Process).effort ?? '—'} ${(diff.after as Process).unit}`
                    : '—',
              },
              {
                key: 'dates',
                label: t('dates'),
                render: (diff) => {
                  const process = (diff.after ?? diff.before) as Process
                  return `${display.formatDate(process.startDate)} – ${display.formatDate(process.endDate)}`
                },
              },
            ]}
          />
          {(preview.change.exclusions.length > 0 ||
            (preview.change.conflicts?.length ?? 0) > 0) && (
            <section>
              <h3>{t('competitions')}</h3>
              <DataTable
                tableId="generation-2"
                rows={preview.change.exclusions}
                rowKey={(row) => row.entityId}
                columns={[
                  {
                    key: 'code',
                    label: t('code'),
                    kind: 'code',
                    render: (row) =>
                      processLabels.get(row.entityId)?.code ?? '—',
                  },
                  {
                    key: 'reason',
                    label: t('reason'),
                    render: (row) => t(row.reason),
                  },
                ]}
              />
              {preview.change.conflicts?.map((conflict) => (
                <p key={conflict}>{conflict}</p>
              ))}
            </section>
          )}
          {preview.change.generationDetails && (
            <GenerationDetails
              details={preview.change.generationDetails}
              processLabels={processLabels}
            />
          )}
          {preview.change.warnings.map((warning) => (
            <p key={warning} role="status">
              {warning}
            </p>
          ))}
        </Card>
      )}
      <Dialog
        title={t('applyTitle')}
        open={confirmation}
        onClose={() => {
          if (!apply.isPending) setConfirmation(false)
        }}
        dirty={Boolean(reason)}
        footer={
          <Button
            variant="primary"
            pending={apply.isPending}
            disabled={!current || !reason.trim()}
            disabledReason={t(
              `common:disabledReasons.${!current ? 'preview' : 'reason'}`,
            )}
            onClick={() => {
              if (
                preview &&
                new Date(preview.change.expiresAt).getTime() <= Date.now()
              ) {
                form.setError('templateId', { message: t('expired') })
                setConfirmation(false)
                return
              }
              apply.mutate()
            }}
          >
            {i18n.t('common:confirm')}
          </Button>
        }
      >
        <p>
          {t(
            preview?.change.approvalRequired === false
              ? 'applyImmediately'
              : 'approvalNeeded',
            { count: diffs.length },
          )}
        </p>
        <TextAreaField
          label={t('reason')}
          value={reason}
          onChange={setReason}
          required
        />
        {apply.isError && (
          <ErrorState
            description={apply.error.message}
            action={
              operationKey && (
                <Button
                  pending={receipt.isPending}
                  onClick={() => receipt.mutate()}
                >
                  {t('checkReceipt')}
                </Button>
              )
            }
          />
        )}
        {receipt.data && receipt.data.status !== 'accepted' && (
          <p role="status">{t(receipt.data.status)}</p>
        )}
        {receipt.isError && <ErrorState description={receipt.error.message} />}
      </Dialog>
      <Drawer
        title={t('provenance')}
        open={selected !== null}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <>
            {selectedDiff && (
              <DataTable
                tableId="generation-3"
                rows={(
                  [
                    'name',
                    'startDate',
                    'endDate',
                    'effort',
                    'unit',
                    'assigneeIds',
                    'resourceIds',
                    'source',
                  ] as const
                ).map((key) => ({
                  key,
                  before: selectedDiff.before
                    ? (selectedDiff.before as Process)[key]
                    : null,
                  after: selectedDiff.after
                    ? (selectedDiff.after as Process)[key]
                    : null,
                }))}
                rowKey={(row) => row.key}
                columns={[
                  {
                    key: 'key',
                    label: t('field'),
                    render: (row) => t(`processFields.${row.key}`),
                  },
                  {
                    key: 'before',
                    label: t('before'),
                    render: (row) =>
                      row.before == null
                        ? '—'
                        : row.key === 'startDate' || row.key === 'endDate'
                          ? display.formatDate(String(row.before))
                          : row.key === 'source'
                            ? t(`sources.${row.before}`)
                            : displayValue(row.before),
                  },
                  {
                    key: 'after',
                    label: t('after'),
                    render: (row) =>
                      row.after == null
                        ? '—'
                        : row.key === 'startDate' || row.key === 'endDate'
                          ? display.formatDate(String(row.after))
                          : row.key === 'source'
                            ? t(`sources.${row.after}`)
                            : displayValue(row.after),
                  },
                ]}
              />
            )}
            <DataTable
              tableId="generation-4"
              rows={
                preview?.change.provenance?.filter(
                  (entry) => entry.entityId === selected.id,
                ) ?? []
              }
              rowKey={(row) => `${row.entityId}:${row.field}`}
              columns={[
                { key: 'source', label: t('source') },
                {
                  key: 'field',
                  label: t('field'),
                  render: (row) => t(row.field, { defaultValue: row.field }),
                },
                {
                  key: 'input',
                  label: t('input'),
                  render: (row) =>
                    row.input === null ? '—' : String(row.input),
                },
                { key: 'formula', label: t('formula') },
                {
                  key: 'coefficients',
                  label: t('coefficient'),
                  render: (row) =>
                    Object.entries(row.coefficients)
                      .map(
                        ([key, value]) =>
                          `${key}: ${display.formatNumber(value)}`,
                      )
                      .join(', '),
                },
                {
                  key: 'result',
                  label: t('result'),
                  render: (row) =>
                    row.result === null ? '—' : String(row.result),
                },
              ]}
            />
            <DataTable
              tableId="generation-5"
              rows={Object.entries(selected.attributes).map(([key, value]) => ({
                key,
                value,
              }))}
              rowKey={(row) => row.key}
              columns={[
                {
                  key: 'key',
                  label: t('field'),
                  render: (row) =>
                    generationLabel(
                      row.key,
                      definitions.find(
                        (definition) => definition.id === row.key,
                      )?.names,
                    ) ?? t(row.key, { defaultValue: row.key }),
                },
                {
                  key: 'value',
                  label: t('result'),
                  render: (row) =>
                    row.value === null ? '—' : String(row.value),
                },
              ]}
            />
          </>
        )}
      </Drawer>
    </div>
  )
}

export default function GenerationPage() {
  const { id = '' } = useParams()
  const { t } = useTranslation('generation')
  const project = useEntity('projects', id)
  const templates = useCollection('masters', {
    conditions: [
      { field: 'kind', operator: 'eq', value: 'template' },
      { field: 'status', operator: 'eq', value: 'published' },
    ],
  })
  if (project.isError || templates.isError)
    return (
      <ErrorState
        onRetry={() => {
          void project.refetch()
          void templates.refetch()
        }}
      />
    )
  if (!project.data || !templates.data)
    return <p role="status">{t('loading')}</p>
  return (
    <GenerationForm
      key={id}
      project={project.data}
      templates={templates.data.items.filter(
        (template) =>
          template.status === 'published' && template.kind === 'template',
      )}
    />
  )
}
