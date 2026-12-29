import { SettingsHistory } from '../settings-history/SettingsHistory'
import { useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  ApiError,
  useApi,
  useSave,
  type AttributeValue,
  type Master,
  type MasterDefinition,
  type MasterTrial,
  invalidateFresh,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  Card,
  ConfirmDialog,
  Dialog,
  ErrorState,
  Field,
  SelectField,
  TextAreaField,
  Toolbar,
  DataTable,
} from '../../shared/ui'
import { AttributeDefinitions } from './AttributeDefinitions'
import { collidesWithStandardField } from '../../shared/api/attributes'
import { movesPublishedTarget } from './attributeTargets'
import { CalendarSettings } from './CalendarSettings'
import { calendarDays } from './calendarDays'
import {
  TemplateChildrenEditor,
  ResourceRelationsEditor,
} from './MasterRelations'
import { ConfiguredExceptionsEditor } from './ConfiguredExceptions'
import { resourceOptions } from '../../shared/lib/resourceHierarchy'
import { useMasterReferences } from './useMasterReferences'
import { isProcessIcon } from '../../shared/api/processIcons'
import { SchemaFields } from './SchemaFields'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  fieldInputs,
  fieldKey,
  fieldStrings,
  parseTypedValue,
  typedValues,
  withCurrentLabels,
  type ValueForm,
} from './schema'
import styles from './admin.module.css'

export function MasterEditor({
  master,
  definition,
  onClose,
  initialValues,
}: {
  master: Master | null
  definition: MasterDefinition
  onClose: () => void
  initialValues?: Record<string, AttributeValue>
}) {
  const { t } = useTranslation('admin')
  const display = useDisplayPreferences()
  const api = useApi(),
    client = useQueryClient(),
    save = useSave('masters')
  const initial = master ? { ...master, ...master.draft } : null
  const [base, setBase] = useState(master)
  const editable = master
    ? definition.capabilities?.canEdit !== false
    : definition.capabilities?.canCreate !== false
  const publishable = definition.capabilities?.canPublish !== false
  const [code, setCode] = useState(initial?.code ?? '')
  const [names, setNames] = useState(initial?.names ?? { ja: '', en: '' })
  const [description, setDescription] = useState(initial?.description ?? '')
  const [definitions, setDefinitions] = useState(initial?.definitions ?? [])
  // A published master keeps its live definitions while edits go to the draft.
  const publishedDefinitions =
    master?.kind === 'attribute' &&
    (master.status === 'published' || master.draft)
      ? (master.definitions ?? [])
      : []
  const [inputDefinitions, setInputDefinitions] = useState(
    initial?.inputDefinitions ?? [],
  )
  const [calendar, setCalendar] = useState(() => calendarDays(initial))
  const { holidays, workingWeekdays } = calendar
  const isCalendar = definition.kind === 'calendar'
  const calendarFields = isCalendar ? calendar : { holidays, workingWeekdays }
  const [children, setChildren] = useState(initial?.children ?? [])
  const [resourceRelations, setResourceRelations] = useState(
    initial?.resourceRelations ?? [],
  )
  const [exceptions, setExceptions] = useState(initial?.exceptions ?? [])
  const references = useMasterReferences(definition.kind)
  const [dirty, setDirty] = useState(false),
    [notice, setNotice] = useState(''),
    [discard, setDiscard] = useState(false)
  const [error, setError] = useState<unknown>(null),
    [latest, setLatest] = useState<Master | null>(null)
  const [standardFieldErrorIndexes, setStandardFieldErrorIndexes] = useState<
    number[]
  >([])
  const [trialOpen, setTrialOpenState] = useState(false),
    [requestOpen, setRequestOpenState] = useState(false)
  const childDialogEpoch = useRef(0)
  const setTrialOpen = (open: boolean) => {
    childDialogEpoch.current += 1
    setTrialOpenState(open)
  }
  const setRequestOpen = (open: boolean) => {
    childDialogEpoch.current += 1
    setRequestOpenState(open)
  }
  const [trial, setTrial] = useState<MasterTrial | null>(null),
    [reason, setReason] = useState('')
  const trialResultValues = trial ? Object.values(trial.results) : []
  const numericTrialResults =
    trialResultValues.some((value) => typeof value === 'number') &&
    trialResultValues.every(
      (value) => value === null || typeof value === 'number',
    )
  const [parameters, setParameters] = useState(''),
    [expected, setExpected] = useState('')
  const storedFields = base?.draft?.schema?.length
    ? base.draft.schema
    : base?.schema?.length
      ? base.schema
      : definition.fields
  // Existing policy schemas predate the option for projects with processes.
  const deletionPolicy =
    definition.kind === 'version-policy' &&
    !storedFields.some((field) => field.id === 'projectDeletion')
      ? definition.fields.find((field) => field.id === 'projectDeletion')
      : undefined
  const savedFields = deletionPolicy
    ? [...storedFields, deletionPolicy]
    : storedFields
  const rawFields = withCurrentLabels(
    definition.kind === 'attribute'
      ? definition.fields.map(
          (field) =>
            savedFields.find((saved) => saved.id === field.id) ?? field,
        )
      : definition.kind === 'approval'
        ? [
            ...definition.fields,
            ...savedFields.filter(
              (field) =>
                !['approverIds', 'kind'].includes(field.id) &&
                !definition.fields.some((current) => current.id === field.id),
            ),
          ]
        : savedFields,
    definition.fields,
  )
  const currentResource = base
    ? references.resources.find((resource) => resource.id === base.id)
    : undefined
  const hierarchy = definition.resourceHierarchy
  const [scope, setScope] = useState(
    String(
      initial?.values.projectId === null
        ? ''
        : (initial?.values.projectId ??
            master?.resourceProjectId ??
            initialValues?.projectId ??
            ''),
    ),
  )
  const eligibleResourceParentIds = new Set(
    references.resources
      .filter(
        (resource) =>
          !base ||
          !currentResource ||
          hierarchy?.move === 'inherit' ||
          resource.projectId == null ||
          resource.projectId ===
            (hierarchy ? scope : currentResource.projectId),
      )
      .map((resource) => resource.id),
  )
  const forbiddenResourceIds = new Set<string>()
  if (base && definition.kind === 'resource') {
    forbiddenResourceIds.add(base.id)
    let changed = true
    while (changed) {
      changed = false
      for (const resource of references.masters) {
        const parentId =
          typeof resource.values.parentId === 'string'
            ? resource.values.parentId
            : null
        if (
          parentId &&
          forbiddenResourceIds.has(parentId) &&
          !forbiddenResourceIds.has(resource.id)
        ) {
          forbiddenResourceIds.add(resource.id)
          changed = true
        }
      }
    }
  }
  const fields = rawFields.map((field) => {
    // Old persisted master schemas still describe this picker as a text field.
    if (definition.kind === 'calendar' && field.id === 'resourceId')
      return (
        definition.fields.find((current) => current.id === field.id) ?? field
      )
    if (definition.kind === 'process-type' && field.id === 'icon')
      return definition.fields.find((item) => item.id === 'icon') ?? field
    if (
      definition.kind === 'resource' &&
      ['resourceType', 'calendarId'].includes(field.id)
    ) {
      const live =
        definition.fields.find((item) => item.id === field.id) ?? field
      const retired = hierarchy?.retired.find(
        (level) => level.code === initial?.values.resourceType,
      )
      return field.id === 'resourceType' && retired
        ? { ...live, options: [...(live.options ?? []), retired] }
        : live
    }
    return (field.id === 'roleCode' || field.id === 'roleId') &&
      definition.basicRoles?.length
      ? {
          ...field,
          type: 'select' as const,
          options: definition.basicRoles.map((role) => ({
            code: role.code,
            names: role.names,
          })),
        }
      : field.id === 'parentId' && definition.kind === 'resource'
        ? {
            ...field,
            type: 'select' as const,
            options: resourceOptions(
              references.masters.filter(
                (resource) =>
                  !forbiddenResourceIds.has(resource.id) &&
                  eligibleResourceParentIds.has(resource.id),
              ),
            ),
            defaultValue: null,
          }
        : field
  })
  const hidden =
    definition.kind === 'template'
      ? ['childDefinitions']
      : definition.kind === 'generation-structure'
        ? ['childSelection', 'sourceFields', 'targetFields']
        : definition.kind === 'resource'
          ? ['containedResourceIds', 'concurrentMemberships', 'userIds']
          : definition.kind === 'approval'
            ? ['exceptions']
            : []
  // Single-date resource notes predate the monthly calendar. Keep them editable
  // separately so users can distinguish them from rules that affect capacity.
  const recordFields = isCalendar
    ? fields.filter((field) =>
        [
          'date',
          'resourceId',
          'working',
          'startTime',
          'endTime',
          'breakMinutes',
          'capacity',
          'overtime',
          'downtime',
          'reason',
          'leave',
          'notes',
        ].includes(field.id),
      )
    : []
  const visibleFields = fields.filter(
    (field) => !hidden.includes(field.id) && !recordFields.includes(field),
  )
  const values = {
    ...definition.defaults,
    ...initial?.values,
    ...master?.draftValues,
    ...initialValues,
  }
  if (definition.kind === 'process-type' && !isProcessIcon(values.icon))
    values.icon = 'square'
  if (definition.kind === 'approval') {
    values.approverId ||= values.approverIds ?? null
    values.target =
      initial?.values.target || initial?.values.kind || values.target
  }
  const form = useForm<ValueForm>({
    defaultValues: { values: fieldStrings(values) },
  })
  const parentId = useWatch({
    control: form.control,
    name: `values.${fieldKey('parentId')}`,
  })
  const parent = references.resources.find((row) => row.id === parentId)
  const followsParent =
    !!parent &&
    !!currentResource &&
    hierarchy?.move === 'inherit' &&
    parentId !== currentResource.parentId
  const fixedScope = followsParent || !!parent?.projectId
  const projectId = fixedScope ? (parent?.projectId ?? '') : scope
  const trialForm = useForm<ValueForm>({
    defaultValues: {
      values: fieldStrings(
        Object.fromEntries(
          inputDefinitions.map((field) => [field.id, field.defaultValue]),
        ),
      ),
    },
  })
  const invalidate = () => invalidateFresh(client, { queryKey: ['workspace'] })
  // These master settings have no effort formula to simulate.
  const validationOnly =
    definition.kind === 'attribute' ||
    definition.kind === 'resource' ||
    isCalendar
  const runTrial = useMutation({
    mutationFn: async () => {
      if (!editable) throw new Error(t('unauthorized'))
      let input: Record<string, AttributeValue> = {
        ...base?.values,
        ...base?.draft?.values,
        ...base?.draftValues,
        ...typedValues(inputDefinitions, trialForm.getValues('values')),
      }
      if (parameters.trim()) {
        let parsed: unknown
        try {
          parsed = JSON.parse(parameters)
        } catch {
          throw new Error(t('json'))
        }
        if (
          !parsed ||
          Array.isArray(parsed) ||
          typeof parsed !== 'object' ||
          Object.values(parsed).some(
            (value) =>
              value !== null &&
              !['string', 'number', 'boolean'].includes(typeof value),
          )
        )
          throw new Error(t('json'))
        input = { ...input, ...(parsed as Record<string, AttributeValue>) }
      }
      if (expected !== '') input.expectedEffort = Number(expected)
      return api.trialMaster(base!.id, base!.version, input)
    },
    onSuccess: (result) => {
      setTrial(result)
      trialForm.reset(trialForm.getValues())
      setError(null)
    },
    onError: setError,
    retry: false,
  })
  const publish = useMutation({
    mutationFn: () => {
      if (!publishable) throw new Error(t('unauthorized'))
      return api.requestMasterPublication({
        masterId: base!.id,
        version: base!.version,
        trialId: trial!.id,
        reason,
        idempotencyKey: crypto.randomUUID(),
      })
    },
    onSuccess: async () => {
      await invalidate()
      setRequestOpen(false)
      setNotice(t('requested'))
      setError(null)
    },
    onError: setError,
    retry: false,
  })
  const busy = save.isPending || runTrial.isPending || publish.isPending
  const locked =
    busy || !editable || references.isPending || references.error !== null
  const lockedReason = t(
    `common:disabledReasons.${busy ? 'pending' : !editable ? 'permission' : references.error ? 'failed' : 'loading'}`,
  )
  const changed = () => {
    setDirty(true)
    setTrial(null)
    setNotice('')
    setError(null)
    setStandardFieldErrorIndexes([])
  }
  const submit = form.handleSubmit(async (values) => {
    setError(null)
    setStandardFieldErrorIndexes([])
    if (!editable) {
      setError(new Error(t('unauthorized')))
      return
    }
    if (!code.trim() || !names.ja.trim()) {
      setError(new Error(t('required')))
      return
    }
    if (
      [definitions, inputDefinitions].some(
        (fields) =>
          fields.some((field) => !field.id.trim() || !field.names.ja.trim()) ||
          new Set(
            fields.map((field) => `${field.target ?? 'process'}:${field.id}`),
          ).size !== fields.length,
      )
    ) {
      setError(new Error(t('required')))
      return
    }
    if (
      definitions.some((field) =>
        movesPublishedTarget(field, definitions, publishedDefinitions),
      )
    ) {
      setError(new Error(t('attributeTargetLocked')))
      return
    }
    const standardFieldCollisions =
      definition.kind === 'attribute'
        ? definitions.flatMap((field, index) =>
            collidesWithStandardField(field) ? [index] : [],
          )
        : []
    if (standardFieldCollisions.length > 0) {
      setStandardFieldErrorIndexes(standardFieldCollisions)
      setError(new Error(t('errorCodes.attribute-standard-field')))
      return
    }
    try {
      if (
        children.some(
          (row) =>
            !row.templateId ||
            (row.quantity !== null && !Number.isFinite(row.quantity)),
        ) ||
        resourceRelations.some((row) => !row.targetResourceId) ||
        exceptions.some((row) => !row.code.trim() || !row.names.ja.trim()) ||
        new Set(exceptions.map((row) => row.code)).size !== exceptions.length
      )
        throw new Error(t('required'))
      if (
        holidays.some(
          (date) =>
            parseTypedValue(date, { type: 'date', required: true }).error,
        )
      )
        throw new Error(t('date'))
      const normalize = (items: typeof definitions) =>
        items.map((field) => {
          if (
            field.precision !== undefined &&
            (!Number.isInteger(field.precision) || field.precision < 0)
          )
            throw new Error(t('integer'))
          const value = parseTypedValue(
            field.defaultValue == null ? '' : String(field.defaultValue),
            { ...field, required: false },
          )
          if (value.value === undefined) throw new Error(t(value.error))
          return { ...field, defaultValue: value.value }
        })
      const input = {
        name: names.ja,
        names,
        description,
        code,
        kind: definition.kind,
        status: 'draft' as const,
        values: {
          ...base?.values,
          ...base?.draft?.values,
          ...base?.draftValues,
          ...typedValues(fields, values.values),
          ...(definition.kind === 'approval' && {
            approverIds: null,
            kind: null,
          }),
          ...(hierarchy && { projectId: projectId || null }),
        },
        schema: fields.map((field) => {
          const dynamic =
            (field.id === 'parentId' && definition.kind === 'resource') ||
            (definition.kind === 'approval' &&
              ['approverId', 'delegateId'].includes(field.id)) ||
            (definition.kind === 'calendar' && field.id === 'resourceId')
          if (!dynamic) return field
          const storedField = { ...field }
          delete storedField.options
          return storedField
        }),
        definitions: normalize(definitions),
        inputDefinitions: normalize(inputDefinitions),
        ...calendarFields,
        unit: base?.unit ?? null,
        children,
        resourceRelations,
        exceptions,
      }
      const saved = base
        ? await save.mutateAsync({
            id: base.id,
            input: { ...input, version: base.version },
          })
        : await save.mutateAsync({ input })
      setBase(saved)
      setDirty(false)
      form.reset({ values: fieldStrings(saved.draftValues ?? saved.values) })
      setTrial(null)
      setNotice(t('saved'))
    } catch (failure) {
      setError(failure)
    }
  })
  const conflict =
    error instanceof ApiError && [409, 412].includes(error.problem.status)
  const standardFieldErrorDetails = standardFieldErrorIndexes.flatMap(
    (index) => {
      const field = definitions[index]
      return field
        ? [
            t('attributeStandardFieldDetail', {
              attribute:
                field.names[display.language] ||
                field.names.ja ||
                `${t('fieldKey')} ${index + 1}`,
              id: field.id,
            }),
          ]
        : []
    },
  )
  const errorDescription =
    hierarchy && error instanceof ApiError
      ? t(
          error.problem.code === 'in-use'
            ? 'hierarchy.blocked'
            : error.problem.status === 422
              ? 'hierarchy.invalid'
              : 'error',
        )
      : error instanceof ApiError
        ? [
            `${t(`errorCodes.${error.problem.code}`, { defaultValue: error.problem.title })}${error.problem.detail ? `: ${error.problem.detail}` : ''}`,
            ...Object.entries(error.problem.errors ?? {}).map(
              ([path, messages]) => `${path}: ${messages.join(', ')}`,
            ),
            `(${error.problem.correlationId})`,
          ].join(' · ')
        : error instanceof Error
          ? [error.message, ...standardFieldErrorDetails].join(' · ')
          : undefined
  const trialValidationDetails = trial
    ? Object.entries(trial.errors).map(([key, messages]) =>
        hierarchy
          ? t(
              messages.includes('in-use')
                ? 'hierarchy.blocked'
                : 'hierarchy.invalid',
            )
          : `${key}: ${messages.join(', ')}`,
      )
    : []
  const trialValidationAlert =
    trialValidationDetails.length > 0 ? (
      <ErrorState
        title={t('trialInvalid')}
        description={trialValidationDetails.join(' · ')}
      />
    ) : null
  const reloadLatest = () => {
    if (!base) return
    const requestEpoch = childDialogEpoch.current
    void api
      .get('masters', base.id)
      .then((value) => {
        setLatest(value)
        if (childDialogEpoch.current === requestEpoch) {
          setTrialOpen(false)
          setRequestOpen(false)
        }
      })
      .catch(setError)
  }
  const errorAlert = () =>
    error !== null ? (
      <ErrorState
        title={conflict ? t('conflict') : t('error')}
        description={errorDescription}
      />
    ) : null
  const renderFooterErrors = () =>
    error !== null || trialValidationAlert ? (
      <div
        className={styles.footerErrorArea}
        role="region"
        aria-label={t('error')}
        tabIndex={0}
      >
        {errorAlert()}
        {trialValidationAlert}
      </div>
    ) : null
  const currentValues = () => ({
    code,
    names,
    description,
    values: fieldInputs(fields, form.getValues('values')),
    ...calendarFields,
    definitions,
    children,
    resourceRelations,
    exceptions,
  })
  return (
    <Dialog
      open
      title={master ? t('edit') : t('create')}
      onClose={onClose}
      dirty={dirty || form.formState.isDirty || trialForm.formState.isDirty}
      pending={busy}
      footer={
        <div className={styles.footerContent}>
          {renderFooterErrors()}
          <Toolbar>
            <Button
              disabled={busy}
              disabledReason={t('common:disabledReasons.pending')}
              onClick={() =>
                dirty || form.formState.isDirty || trialForm.formState.isDirty
                  ? setDiscard(true)
                  : onClose()
              }
            >
              {t('close')}
            </Button>
            {conflict && base && (
              <Button onClick={reloadLatest}>{t('reload')}</Button>
            )}
            <Button
              disabled={locked || !base || dirty || form.formState.isDirty}
              disabledReason={
                locked ? lockedReason : t('common:disabledReasons.saveFirst')
              }
              onClick={() => {
                setTrialOpen(true)
                setError(null)
                setStandardFieldErrorIndexes([])
              }}
              data-control="admin.M12"
            >
              {t('trial')}
            </Button>
            <Button
              disabled={
                busy ||
                !publishable ||
                !trial ||
                dirty ||
                form.formState.isDirty ||
                trialForm.formState.isDirty ||
                Object.keys(trial.errors).length > 0
              }
              disabledReason={t(
                `common:disabledReasons.${busy ? 'pending' : 'publishTrial'}`,
              )}
              onClick={() => {
                setError(null)
                setStandardFieldErrorIndexes([])
                setRequestOpen(true)
              }}
              data-control="admin.M13"
            >
              {t('request')}
            </Button>
            <Button
              variant="primary"
              pending={save.isPending}
              disabled={locked}
              disabledReason={lockedReason}
              onClick={() => void submit()}
              data-control="admin.M11"
            >
              {t('draft')}
            </Button>
          </Toolbar>
        </div>
      }
    >
      <div className={styles.form}>
        {base && (
          <div>
            <SettingsHistory target={{ kind: base.kind, id: base.id }} />
          </div>
        )}
        {hierarchy && editable && (
          <p className={styles.hint}>{t('hierarchy.publication')}</p>
        )}
        {notice && <p role="status">{notice}</p>}
        {references.isPending && <p role="status">{t('loading')}</p>}
        {references.error !== null && (
          <ErrorState onRetry={references.refetch} />
        )}
        {latest && (
          <Card title={t('latest')}>
            <pre>{JSON.stringify(latest, null, 2)}</pre>
            <h3>{t('base')}</h3>
            <pre>{JSON.stringify(base, null, 2)}</pre>
            <h3>{t('mine')}</h3>
            <pre>{JSON.stringify(currentValues(), null, 2)}</pre>
            <Button
              onClick={() => {
                setBase(latest)
                setLatest(null)
                setError(null)
                setTrial(null)
                changed()
              }}
            >
              {t('rebase')}
            </Button>
          </Card>
        )}
        {isCalendar && (
          <CalendarSettings
            calendar={calendar}
            people={references.resources.filter(
              (row) =>
                row.kind === 'user' &&
                row.calendarId === base?.id &&
                !row.deletedAt,
            )}
            disabled={locked}
            disabledReason={lockedReason}
            onChange={(value) => {
              setCalendar(value)
              changed()
            }}
          />
        )}
        <fieldset
          disabled={locked}
          className={styles.editorFields}
          aria-label={t('settings')}
        >
          <div className={styles.grid}>
            <Field
              label={t('code')}
              value={code}
              required
              disabled={busy}
              onChange={(value) => {
                setCode(value)
                changed()
              }}
            />
            <Field
              label={t('nameJa')}
              value={names.ja}
              required
              disabled={busy}
              data-control="admin.I02"
              onChange={(ja) => {
                setNames({ ...names, ja })
                changed()
              }}
            />
            <Field
              label={t('nameEn')}
              value={names.en}
              disabled={busy}
              onChange={(en) => {
                setNames({ ...names, en })
                changed()
              }}
            />
            <TextAreaField
              label={t('description')}
              value={description}
              disabled={busy}
              onChange={(value) => {
                setDescription(value)
                changed()
              }}
            />
          </div>
          <Card title={t('settings')}>
            {definition.kind === 'approval' && (
              <p className={styles.hint}>{t('delegationHint')}</p>
            )}
            <div className={styles.grid}>
              {hierarchy && (
                <SelectField
                  label={t('hierarchy.scope')}
                  native
                  value={projectId}
                  disabled={locked || fixedScope}
                  onChange={(value) => {
                    setScope(value)
                    changed()
                  }}
                  options={[
                    { value: '', label: t('hierarchy.shared') },
                    ...references.projects.map((project) => ({
                      value: project.id,
                      label:
                        project.names[display.language] || project.names.ja,
                    })),
                  ]}
                />
              )}
              <SchemaFields
                fields={visibleFields}
                processType={definition.kind === 'process-type'}
                resourceParent={definition.kind === 'resource'}
                control={form.control}
                disabled={busy}
              />
            </div>
          </Card>
          {recordFields.length > 0 && (
            <details>
              <summary>{t('days.records')}</summary>
              <p className={styles.hint}>{t('days.recordsHint')}</p>
              <div className={styles.grid}>
                <SchemaFields
                  fields={recordFields}
                  control={form.control}
                  disabled={locked}
                />
              </div>
            </details>
          )}
          {(definition.kind === 'process-type' ||
            definition.kind === 'attribute') && (
            <AttributeDefinitions
              definitions={definitions}
              targetSelectable={definition.kind === 'attribute'}
              publishedDefinitions={publishedDefinitions}
              standardFieldErrorIndexes={standardFieldErrorIndexes}
              disabled={locked}
              disabledReason={lockedReason}
              onChange={(value) => {
                setDefinitions(value)
                changed()
              }}
            />
          )}
          {definition.kind === 'template' && (
            <AttributeDefinitions
              title={t('inputDefinitions')}
              definitions={inputDefinitions}
              disabled={locked}
              disabledReason={lockedReason}
              onChange={(value) => {
                setInputDefinitions(value)
                changed()
              }}
            />
          )}
          {(definition.kind === 'template' ||
            definition.kind === 'generation-structure') && (
            <TemplateChildrenEditor
              children={children}
              templates={references.masters.filter(
                (item) => item.id !== base?.id,
              )}
              sourceFields={[...inputDefinitions, ...definitions, ...fields]}
              disabled={locked}
              disabledReason={lockedReason}
              onChange={(value) => {
                setChildren(value)
                changed()
              }}
            />
          )}
          {definition.kind === 'resource' && (
            <ResourceRelationsEditor
              relations={resourceRelations}
              resources={references.resources}
              users={definition.users ?? []}
              disabled={locked}
              disabledReason={lockedReason}
              onChange={(value) => {
                setResourceRelations(value)
                changed()
              }}
            />
          )}
          {definition.kind === 'approval' && (
            <ConfiguredExceptionsEditor
              exceptions={exceptions}
              defaults={definition.exceptionDefaults}
              roles={definition.basicRoles ?? []}
              projects={references.projects}
              processTypes={references.masters}
              disabled={locked}
              disabledReason={lockedReason}
              onChange={(value) => {
                setExceptions(value)
                changed()
              }}
            />
          )}
          {(definition.kind === 'role' ||
            definition.kind === 'master-permissions') &&
            definition.basicRoles && (
              <Card title={t('initialPermissions')}>
                <DataTable
                  tableId="master-editor-1"
                  rows={definition.basicRoles}
                  rowKey={(role) => role.code}
                  columns={[
                    {
                      key: 'names',
                      label: t('name'),
                      render: (role) =>
                        role.names[display.language] || role.names.ja,
                    },
                    {
                      key: 'initialPermissions',
                      label: t('initialPermissions'),
                      render: (role) =>
                        role.initialPermissions
                          .map((permission) =>
                            t(`permissionLabels.${permission}`, {
                              defaultValue: permission,
                            }),
                          )
                          .join(', '),
                    },
                  ]}
                />
              </Card>
            )}
          {definition.kind === 'mapping' && (
            <Link to="/admin/integrations">{t('mapping')}</Link>
          )}
        </fieldset>
      </div>
      <Dialog
        open={trialOpen}
        title={t('trial')}
        onClose={() => setTrialOpen(false)}
        footer={
          <div className={styles.footerContent}>
            {renderFooterErrors()}
            <Toolbar>
              <Button
                disabled={runTrial.isPending}
                disabledReason={t('common:disabledReasons.pending')}
                onClick={() => setTrialOpen(false)}
              >
                {t('close')}
              </Button>
              {conflict && base && (
                <Button onClick={reloadLatest}>{t('reload')}</Button>
              )}
              <Button
                pending={runTrial.isPending}
                variant="primary"
                onClick={() =>
                  void trialForm.handleSubmit(() => runTrial.mutate())()
                }
              >
                {t('runTrial')}
              </Button>
            </Toolbar>
          </div>
        }
      >
        {validationOnly && (
          <p>
            {t(
              hierarchy
                ? 'hierarchy.trial'
                : isCalendar
                  ? 'days.trial'
                  : 'trialValidationOnly',
            )}
          </p>
        )}
        {!validationOnly && inputDefinitions.length > 0 && (
          <div className={styles.grid}>
            <SchemaFields
              fields={inputDefinitions}
              control={trialForm.control}
              disabled={runTrial.isPending}
            />
          </div>
        )}
        {!validationOnly && (
          <>
            <TextAreaField
              label={t('parameters')}
              value={parameters}
              onChange={(value) => {
                setParameters(value)
                setTrial(null)
              }}
              disabled={runTrial.isPending}
            />
            <Field
              label={t('expected')}
              value={expected}
              type="number"
              step="any"
              onChange={(value) => {
                setExpected(value)
                setTrial(null)
              }}
              disabled={runTrial.isPending}
            />
          </>
        )}
        {trial && (
          <>
            {!validationOnly && (
              <DataTable
                tableId="master-editor-2"
                rows={Object.entries(trial.results).map(([key, value]) => ({
                  key,
                  value,
                  expected: expected === '' ? null : Number(expected),
                  difference:
                    expected !== '' && typeof value === 'number'
                      ? value - Number(expected)
                      : null,
                }))}
                rowKey={(row) => row.key}
                columns={[
                  { key: 'key', label: t('name') },
                  {
                    key: 'value',
                    label: t('result'),
                    kind: numericTrialResults ? 'number' : undefined,
                    render: (row) =>
                      typeof row.value === 'number'
                        ? display.formatNumber(row.value)
                        : row.value,
                  },
                  {
                    key: 'expected',
                    label: t('expected'),
                    kind: 'number',
                    render: (row) =>
                      row.expected === null
                        ? '—'
                        : display.formatNumber(row.expected),
                  },
                  {
                    key: 'difference',
                    label: t('difference'),
                    kind: 'number',
                    render: (row) =>
                      row.difference === null
                        ? '—'
                        : display.formatNumber(row.difference),
                  },
                ]}
              />
            )}
            {Object.keys(trial.errors).length === 0 && (
              <div role="status">
                <p>{t('noErrors')}</p>
                {definition.kind === 'resource' &&
                  trial.values.capacity == null && (
                    <p>{t('hierarchy.capacityUnset')}</p>
                  )}
              </div>
            )}
          </>
        )}
      </Dialog>
      <Dialog
        open={requestOpen}
        title={t('request')}
        onClose={() => setRequestOpen(false)}
        footer={
          <div className={styles.footerContent}>
            {renderFooterErrors()}
            <Toolbar>
              <Button
                disabled={publish.isPending}
                disabledReason={t('common:disabledReasons.pending')}
                onClick={() => setRequestOpen(false)}
              >
                {t('cancel')}
              </Button>
              {conflict && base && (
                <Button onClick={reloadLatest}>{t('reload')}</Button>
              )}
              <Button
                pending={publish.isPending}
                disabled={!reason.trim()}
                disabledReason={t('common:disabledReasons.reason')}
                variant="primary"
                onClick={() => publish.mutate()}
              >
                {t('submitRequest')}
              </Button>
            </Toolbar>
          </div>
        }
      >
        <TextAreaField
          label={t('reason')}
          value={reason}
          onChange={setReason}
          required
          disabled={publish.isPending}
        />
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
