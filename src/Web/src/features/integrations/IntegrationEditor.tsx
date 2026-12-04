import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ApiError,
  useApi,
  useSave,
  type AttributeValue,
  type Integration,
  type IntegrationDefinition,
  invalidateFresh,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Dialog,
  ErrorState,
  Field,
  SelectField,
  TextAreaField,
  Toolbar,
} from '../../shared/ui'
import { SchemaFields } from '../admin/SchemaFields'
import {
  fieldInputs,
  fieldStrings,
  typedValues,
  type ValueForm,
} from '../admin/schema'
import { IntegrationHistory } from './IntegrationHistory'
import styles from './integrations.module.css'

export function IntegrationEditor({
  integration,
  definition,
  onClose,
}: {
  integration: Integration | null
  definition: IntegrationDefinition
  onClose: () => void
}) {
  const { t, i18n } = useTranslation('integrations')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const api = useApi(),
    client = useQueryClient(),
    save = useSave('integrations')
  const [base, setBase] = useState(integration),
    [code, setCode] = useState(integration?.code ?? '')
  const [names, setNames] = useState(integration?.names ?? { ja: '', en: '' })
  const [description, setDescription] = useState(integration?.description ?? '')
  const [method, setMethod] = useState(
    integration?.method ?? String(definition.defaults.method ?? ''),
  )
  const [frequency, setFrequency] = useState(
    integration?.frequency ?? String(definition.defaults.frequency ?? ''),
  )
  const [status, setStatus] = useState<Integration['status']>(
    integration?.status ?? 'draft',
  )
  const [mappingVersion, setMappingVersion] = useState(
    integration?.mappingVersion?.toString() ??
      String(definition.defaults.mappingVersion ?? ''),
  )
  const [columns, setColumns] = useState<
    NonNullable<Integration['mappingColumns']>
  >(
    integration?.mappingColumns ??
      Object.entries(integration?.mapping ?? {}).map(([source, target]) => ({
        source,
        target,
        type: 'text',
        defaultValue: null,
      })),
  )
  const [secret, setSecret] = useState(''),
    [dirty, setDirty] = useState(false),
    [discard, setDiscard] = useState(false)
  const [error, setError] = useState<unknown>(null),
    [notice, setNotice] = useState(''),
    [latest, setLatest] = useState<Integration | null>(null)
  const [trialOpen, setTrialOpen] = useState(false),
    [testData, setTestData] = useState('')
  const [connectionOpen, setConnectionOpen] = useState(false)
  const [trialResult, setTrialResult] = useState<Awaited<
    ReturnType<typeof api.testMapping>
  > | null>(null)
  const [connectionResult, setConnectionResult] = useState<Awaited<
    ReturnType<typeof api.testConnection>
  > | null>(null)
  const initial = {
    ...definition.defaults,
    ...integration?.configuration,
    ...(integration
      ? {
          endpoint: integration.endpoint,
          timeoutSeconds:
            integration.timeoutSeconds ?? definition.defaults.timeoutSeconds,
          retryCount: integration.retryCount ?? definition.defaults.retryCount,
        }
      : {}),
  }
  const form = useForm<ValueForm>({
    defaultValues: { values: fieldStrings(initial) },
  })
  const invalidate = () => invalidateFresh(client, { queryKey: ['workspace'] })
  const mappingTrial = useMutation({
    mutationFn: async () => {
      let input: unknown
      try {
        input = JSON.parse(testData)
      } catch {
        throw new Error(t('jsonError'))
      }
      if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input) ||
        Object.values(input).some(
          (value) =>
            value !== null &&
            !['string', 'number', 'boolean'].includes(typeof value),
        )
      )
        throw new Error(t('jsonError'))
      return api.testMapping(
        base!.id,
        base!.version,
        input as Record<string, AttributeValue>,
      )
    },
    onSuccess: (result) => {
      setTrialResult(result)
      setError(null)
    },
    onError: setError,
    retry: false,
  })
  const connectionTest = useMutation({
    mutationFn: () => api.testConnection(base!.id, base!.version),
    onSuccess: (result) => {
      setConnectionResult(result)
      setConnectionOpen(true)
      setError(null)
    },
    onError: setError,
    retry: false,
  })
  const run = useMutation({
    mutationFn: () => api.runIntegration(base!.id, base!.version, false),
    onSuccess: async () => {
      await invalidate()
      setBase(await api.get('integrations', base!.id))
      setError(null)
    },
    onError: setError,
    retry: false,
  })
  const [secretPending, setSecretPending] = useState(false)
  const busy =
    save.isPending ||
    mappingTrial.isPending ||
    connectionTest.isPending ||
    run.isPending ||
    secretPending
  const changed = () => {
    setDirty(true)
    setNotice('')
    setTrialResult(null)
    setConnectionResult(null)
  }
  const unsaved = dirty || form.formState.isDirty
  const configKeys = Object.values(definition.methodFields ?? {}).flat()
  const visibleFields = definition.fields.filter(
    (field) =>
      !configKeys.includes(field.id) ||
      definition.methodFields?.[method]?.includes(field.id),
  )
  const submit = form.handleSubmit(async (values) => {
    setError(null)
    if (
      !code.trim() ||
      !names.ja.trim() ||
      !method ||
      !frequency ||
      !mappingVersion.trim() ||
      !Number.isInteger(Number(mappingVersion))
    ) {
      setError(new Error(t('requiredError')))
      return
    }
    if (
      columns.some(
        (column) => !column.source.trim() || !column.target.trim(),
      ) ||
      new Set(columns.map((column) => column.source)).size !== columns.length
    ) {
      setError(new Error(t('requiredError')))
      return
    }
    try {
      const configuration = {
        ...base?.configuration,
        ...typedValues(definition.fields, values.values),
      }
      const input = {
        name: names.ja,
        names,
        description,
        code,
        method: method as Integration['method'],
        frequency: frequency as Integration['frequency'],
        status,
        mappingVersion: Number(mappingVersion),
        mappingColumns: columns,
        mapping: Object.fromEntries(
          columns.map((column) => [column.source, column.target]),
        ),
        endpoint: String(configuration.endpoint ?? ''),
        timeoutSeconds:
          configuration.timeoutSeconds == null
            ? undefined
            : Number(configuration.timeoutSeconds),
        retryCount:
          configuration.retryCount == null
            ? undefined
            : Number(configuration.retryCount),
        configuration,
        hasSecret: base?.hasSecret ?? false,
        lastRunAt: base?.lastRunAt ?? null,
      }
      let saved = base
        ? await save.mutateAsync({
            id: base.id,
            input: { ...input, version: base.version },
          })
        : await save.mutateAsync({ input })
      setBase(saved)
      if (secret) {
        setSecretPending(true)
        try {
          saved = await api.saveIntegrationSecret(
            saved.id,
            saved.version,
            secret,
          )
          setSecret('')
          setBase(saved)
        } finally {
          setSecretPending(false)
        }
      }
      form.reset({ values: fieldStrings(configuration) })
      setDirty(false)
      setNotice(t('saved'))
      await invalidate()
    } catch (failure) {
      setError(failure)
    }
  })
  const conflict = error instanceof ApiError && error.problem.status === 409
  const updateColumn = (
    index: number,
    patch: Partial<NonNullable<Integration['mappingColumns']>[number]>,
  ) => {
    setColumns(
      columns.map((column, position) =>
        index === position ? { ...column, ...patch } : column,
      ),
    )
    changed()
  }
  return (
    <Dialog
      open
      title={integration ? t('edit') : t('create')}
      onClose={onClose}
      dirty={unsaved}
      footer={
        <Toolbar>
          <Button
            disabled={busy}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={() => (unsaved ? setDiscard(true) : onClose())}
          >
            {t('close')}
          </Button>
          <Button
            disabled={busy || !base || unsaved}
            disabledReason={t(
              `common:disabledReasons.${busy ? 'pending' : 'saveFirst'}`,
            )}
            onClick={() => {
              setTrialOpen(true)
              setError(null)
            }}
            data-control="integrations.T01"
          >
            {t('trial')}
          </Button>
          <Button
            pending={connectionTest.isPending}
            disabled={busy || !base || unsaved}
            disabledReason={t(
              `common:disabledReasons.${busy ? 'pending' : 'saveFirst'}`,
            )}
            onClick={() => connectionTest.mutate()}
          >
            {t('testConnection')}
          </Button>
          <Button
            pending={run.isPending}
            disabled={busy || !base || unsaved}
            disabledReason={t(
              `common:disabledReasons.${busy ? 'pending' : 'saveFirst'}`,
            )}
            onClick={() => run.mutate()}
            data-control="integrations.T03"
          >
            {t('run')}
          </Button>
          <Button
            pending={save.isPending || secretPending}
            variant="primary"
            disabled={busy}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={() => void submit()}
            data-control="integrations.T02"
          >
            {t('save')}
          </Button>
        </Toolbar>
      }
    >
      <div className={styles.form}>
        {error !== null && (
          <ErrorState
            title={conflict ? t('conflict') : t('error')}
            description={
              error instanceof ApiError
                ? error.problem.correlationId
                : error instanceof Error
                  ? error.message
                  : undefined
            }
            action={
              conflict &&
              base && (
                <Button
                  onClick={() =>
                    void api
                      .get('integrations', base!.id)
                      .then(setLatest)
                      .catch(setError)
                  }
                >
                  {t('reload')}
                </Button>
              )
            }
          />
        )}
        {notice && <p role="status">{notice}</p>}
        {latest && (
          <Card title={t('latest')}>
            <pre>{JSON.stringify(latest, null, 2)}</pre>
            <h3>{t('base')}</h3>
            <pre>{JSON.stringify(base, null, 2)}</pre>
            <h3>{t('mine')}</h3>
            <pre>
              {JSON.stringify(
                {
                  code,
                  names,
                  configuration: fieldInputs(
                    definition.fields,
                    form.getValues('values'),
                  ),
                  columns,
                },
                null,
                2,
              )}
            </pre>
            <Button
              onClick={() => {
                setBase(latest)
                setLatest(null)
                setError(null)
                changed()
              }}
            >
              {t('rebase')}
            </Button>
          </Card>
        )}
        <div className={styles.grid}>
          <Field
            label={t('code')}
            value={code}
            onChange={(value) => {
              setCode(value)
              changed()
            }}
            required
            disabled={busy}
          />
          <Field
            label={t('nameJa')}
            value={names.ja}
            onChange={(ja) => {
              setNames({ ...names, ja })
              changed()
            }}
            required
            disabled={busy}
            data-control="integrations.I01"
          />
          <Field
            label={t('nameEn')}
            value={names.en}
            onChange={(en) => {
              setNames({ ...names, en })
              changed()
            }}
            disabled={busy}
          />
          <TextAreaField
            label={t('description')}
            value={description}
            onChange={(value) => {
              setDescription(value)
              changed()
            }}
            disabled={busy}
          />
          <SelectField
            native
            label={t('method')}
            value={method}
            required
            disabled={busy}
            options={definition.methods.map((option) => ({
              value: option.code,
              label: option.names[locale] || option.names.ja,
            }))}
            onChange={(value) => {
              setMethod(value)
              changed()
            }}
            data-control="integrations.I02"
          />
          <SelectField
            native
            label={t('frequency')}
            value={frequency}
            required
            disabled={busy}
            options={['manual', 'daily', 'event'].map((value) => ({
              value,
              label: t(value),
            }))}
            onChange={(value) => {
              setFrequency(value)
              changed()
            }}
            data-control="integrations.I03"
          />
          <SelectField
            native
            label={t('status')}
            value={status}
            disabled={busy}
            options={['draft', 'active', 'paused'].map((value) => ({
              value,
              label: t(value),
            }))}
            onChange={(value) => {
              setStatus(value as Integration['status'])
              changed()
            }}
          />
          <Field
            label={t('mappingVersion')}
            value={mappingVersion}
            type="number"
            step="1"
            required
            disabled={busy}
            onChange={(value) => {
              setMappingVersion(value)
              changed()
            }}
            data-control="integrations.I04"
          />
        </div>
        <Card title={t('connection')}>
          <div className={styles.grid}>
            <SchemaFields
              controlScope="integrations"
              fields={visibleFields}
              control={form.control}
              disabled={busy}
            />
            <Field
              label={t('secret')}
              type="password"
              autoComplete="new-password"
              value={secret}
              disabled={busy}
              onChange={(value) => {
                setSecret(value)
                changed()
              }}
              aria-describedby="secret-help"
            />
            <div>
              <p>{t(base?.hasSecret ? 'hasSecret' : 'noSecret')}</p>
              <p id="secret-help">{t('secretUnchanged')}</p>
            </div>
          </div>
        </Card>
        <Card
          title={t('mapping')}
          actions={
            <Button
              disabled={busy}
              disabledReason={t('common:disabledReasons.pending')}
              onClick={() => {
                setColumns([
                  ...columns,
                  { source: '', target: '', type: 'text', defaultValue: null },
                ])
                changed()
              }}
            >
              {t('addMapping')}
            </Button>
          }
        >
          {columns.map((column, index) => (
            <fieldset key={index} disabled={busy} className={styles.mapping}>
              <legend>
                {t('mapping')} {index + 1}
              </legend>
              <div className={styles.grid}>
                <Field
                  label={t('source')}
                  value={column.source}
                  onChange={(source) => updateColumn(index, { source })}
                  required
                />
                <Field
                  label={t('target')}
                  value={column.target}
                  onChange={(target) => updateColumn(index, { target })}
                  required
                />
                <SelectField
                  native
                  label={t('type')}
                  value={column.type}
                  options={['text', 'number', 'date', 'boolean'].map(
                    (value) => ({ value, label: t(value) }),
                  )}
                  onChange={(type) =>
                    updateColumn(index, {
                      type: type as typeof column.type,
                      defaultValue: null,
                    })
                  }
                />
                {column.type === 'boolean' ? (
                  <SelectField
                    native
                    label={t('defaultValue')}
                    value={
                      column.defaultValue == null
                        ? ''
                        : String(column.defaultValue)
                    }
                    options={[
                      { value: '', label: t('none') },
                      { value: 'true', label: t('true') },
                      { value: 'false', label: t('false') },
                    ]}
                    onChange={(value) =>
                      updateColumn(index, {
                        defaultValue: value === '' ? null : value === 'true',
                      })
                    }
                  />
                ) : (
                  <Field
                    label={t('defaultValue')}
                    value={
                      column.defaultValue == null
                        ? ''
                        : String(column.defaultValue)
                    }
                    type={
                      column.type === 'number'
                        ? 'number'
                        : column.type === 'date'
                          ? 'date'
                          : 'text'
                    }
                    step={column.type === 'number' ? 'any' : undefined}
                    onChange={(value) =>
                      updateColumn(index, {
                        defaultValue:
                          value === ''
                            ? null
                            : column.type === 'number'
                              ? Number(value)
                              : value,
                      })
                    }
                  />
                )}
                <TextAreaField
                  label={t('transform')}
                  value={column.expression ?? ''}
                  onChange={(expression) => updateColumn(index, { expression })}
                />
                <Field
                  label={t('referenceMaster')}
                  value={column.referenceMasterId ?? ''}
                  onChange={(referenceMasterId) =>
                    updateColumn(index, { referenceMasterId })
                  }
                />
              </div>
              <Button
                variant="danger"
                disabled={busy}
                disabledReason={t('common:disabledReasons.pending')}
                onClick={() => {
                  setColumns(
                    columns.filter((_, position) => position !== index),
                  )
                  changed()
                }}
              >
                {t('removeMapping')}
              </Button>
            </fieldset>
          ))}
        </Card>
        {base && <IntegrationHistory integrationId={base.id} />}
      </div>
      <Dialog
        open={trialOpen}
        title={t('mappingResult')}
        onClose={() => setTrialOpen(false)}
        footer={
          <Toolbar>
            <Button
              disabled={mappingTrial.isPending}
              disabledReason={t('common:disabledReasons.pending')}
              onClick={() => setTrialOpen(false)}
            >
              {t('close')}
            </Button>
            <Button
              pending={mappingTrial.isPending}
              variant="primary"
              onClick={() => mappingTrial.mutate()}
            >
              {t('runTrial')}
            </Button>
          </Toolbar>
        }
      >
        <TextAreaField
          label={t('testData')}
          value={testData}
          disabled={mappingTrial.isPending}
          onChange={(value) => {
            setTestData(value)
            setTrialResult(null)
          }}
        />
        {error !== null && (
          <ErrorState
            title={t('error')}
            description={error instanceof Error ? error.message : undefined}
          />
        )}
        {trialResult && (
          <>
            <DataTable
              tableId="integration-editor"
              rows={Object.entries(trialResult.values).map(([key, value]) => ({
                key,
                value,
              }))}
              rowKey={(row) => row.key}
              columns={[
                { key: 'key', label: t('target') },
                { key: 'value', label: t('output') },
              ]}
            />
            {Object.keys(trialResult.errors).length > 0 ? (
              <ErrorState
                title={t('errors')}
                description={Object.entries(trialResult.errors).map(
                  ([key, messages]) => (
                    <p key={key}>
                      {key}: {messages.join(', ')}
                    </p>
                  ),
                )}
              />
            ) : (
              <p role="status">{t('noErrors')}</p>
            )}
          </>
        )}
      </Dialog>
      <Dialog
        open={connectionOpen}
        title={t('connectionResult')}
        onClose={() => setConnectionOpen(false)}
      >
        {connectionResult &&
          (connectionResult.success ? (
            <p role="status">{t('noErrors')}</p>
          ) : (
            <ErrorState
              title={t('errors')}
              description={connectionResult.errors.join(', ')}
            />
          ))}
      </Dialog>
      <ConfirmDialog
        open={discard}
        title={t('discardTitle')}
        onClose={() => setDiscard(false)}
        onConfirm={onClose}
        danger
      >
        {t('discardBody')}
      </ConfirmDialog>
    </Dialog>
  )
}
