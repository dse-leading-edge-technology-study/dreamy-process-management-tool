import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ApiError,
  useApi,
  useSave,
  type CreateInput,
  type Project,
  type ProjectMetadata,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { AttributeField } from '../../features/processes/AttributeField'
import { validateDefinition } from '../../features/processes/validateDefinition'
import {
  Button,
  Card,
  ConfirmDialog,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  SelectField,
  TextAreaField,
  Toolbar,
} from '../../shared/ui'
import { namespace } from './messages'

function ProjectForm({
  project,
  metadata,
  onClose,
}: {
  project?: Project
  metadata: ProjectMetadata
  onClose: () => void
}) {
  const { t, i18n } = useTranslation(namespace)
  const { t: common } = useTranslation('common')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const initial: CreateInput<'projects'> = {
    ...metadata.defaults,
    code: project?.code ?? metadata.defaults.code ?? '',
    name: project?.name ?? metadata.defaults.name ?? '',
    names: {
      ...(project?.names ?? metadata.defaults.names ?? { ja: '', en: '' }),
    },
    description: project?.description ?? metadata.defaults.description ?? '',
    customer: project?.customer ?? metadata.defaults.customer ?? '',
    ownerId: project?.ownerId ?? metadata.defaults.ownerId ?? '',
    department: project?.department ?? metadata.defaults.department ?? null,
    startDate: project?.startDate ?? metadata.defaults.startDate ?? '',
    endDate: project?.endDate ?? metadata.defaults.endDate ?? '',
    status:
      project?.status ?? metadata.defaults.status ?? ('' as Project['status']),
    progress: project?.progress ?? metadata.defaults.progress ?? Number.NaN,
    calendarId: project?.calendarId ?? metadata.defaults.calendarId ?? '',
    memberIds: project?.memberIds ?? metadata.defaults.memberIds ?? [],
    tags: project?.tags ?? metadata.defaults.tags ?? [],
    attributes: {
      ...(project ? {} : metadata.defaults.attributes),
      ...project?.attributes,
    },
    orderNumbers: [
      ...(project?.orderNumbers ?? metadata.defaults.orderNumbers ?? []),
    ],
    productionNumbers: [
      ...(project?.productionNumbers ??
        metadata.defaults.productionNumbers ??
        []),
    ],
  }
  const [draft, setDraft] = useState(initial)
  const [projectId, setProjectId] = useState(
    project?.id ?? metadata.defaults.id ?? '',
  )
  const [progress, setProgress] = useState(
    Number.isFinite(initial.progress) ? String(initial.progress) : '',
  )
  const [orderNumbers, setOrderNumbers] = useState(
    initial.orderNumbers?.join('\n') ?? '',
  )
  const [productionNumbers, setProductionNumbers] = useState(
    initial.productionNumbers?.join('\n') ?? '',
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirmClose, setConfirmClose] = useState(false)
  const save = useSave('projects')
  const dirty =
    JSON.stringify(draft) !== JSON.stringify(initial) ||
    projectId !== (project?.id ?? metadata.defaults.id ?? '') ||
    progress !==
      (Number.isFinite(initial.progress) ? String(initial.progress) : '') ||
    orderNumbers !== (initial.orderNumbers?.join('\n') ?? '') ||
    productionNumbers !== (initial.productionNumbers?.join('\n') ?? '')
  const definition = (id: string) =>
    metadata.fields.find((field) => field.id === id)
  const attributes = metadata.attributes ?? []
  const [invalidAttributes, setInvalidAttributes] = useState<
    Record<string, boolean>
  >({})
  const permitted = project ? metadata.canEdit : metadata.canCreate
  const disabled = (id: string) =>
    save.isPending || !permitted || definition(id)?.editable === false
  const change = <K extends keyof CreateInput<'projects'>>(
    key: K,
    value: CreateInput<'projects'>[K],
  ) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: '' }))
    save.reset()
  }
  const requestClose = () => {
    if (dirty) setConfirmClose(true)
    else onClose()
  }
  const submit = async () => {
    const nextErrors: Record<string, string> = {}
    const numbers = (value: string) =>
      value
        .split(/\r?\n/)
        .map((number) => number.trim())
        .filter(Boolean)
    const values = {
      ...draft,
      orderNumbers: numbers(orderNumbers),
      productionNumbers: numbers(productionNumbers),
    }
    for (const field of metadata.fields) {
      const value =
        field.id === 'progress'
          ? progress
          : field.id === 'id'
            ? projectId
            : values[field.id as keyof typeof values]
      if (
        field.required &&
        (value === '' ||
          value === null ||
          value === undefined ||
          (Array.isArray(value) && !value.length))
      )
        nextErrors[field.id] = t('required')
      if (
        typeof value === 'string' &&
        field.maxLength !== undefined &&
        value.length > field.maxLength
      )
        nextErrors[field.id] = t('tooLong', { count: field.maxLength })
    }
    const numericProgress = Number(progress)
    const progressDefinition = definition('progress')
    if (
      !progress.trim() ||
      !Number.isFinite(numericProgress) ||
      (progressDefinition?.minimum !== undefined &&
        numericProgress < progressDefinition.minimum) ||
      (progressDefinition?.maximum !== undefined &&
        numericProgress > progressDefinition.maximum)
    )
      nextErrors.progress = t('invalidNumber')
    if (draft.startDate && draft.endDate && draft.endDate < draft.startDate)
      nextErrors.endDate = t('reversedDates')
    for (const attribute of attributes) {
      const value = draft.attributes[attribute.id]
      const key = `attributes.${attribute.id}`
      if (
        attribute.required &&
        (value === null || value === undefined || value === '')
      )
        nextErrors[key] = t('required')
      else if (
        invalidAttributes[attribute.id] ||
        !validateDefinition(value, attribute)
      )
        nextErrors[key] = t('invalidField')
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length || !permitted) return
    try {
      const input = { ...values, progress: numericProgress }
      if (project)
        await save.mutateAsync({
          id: project.id,
          input: { ...input, version: project.version },
        })
      else
        await save.mutateAsync({
          input: {
            ...input,
            ...(projectId.trim() ? { id: projectId.trim() } : {}),
          },
        })
      onClose()
    } catch (error) {
      if (error instanceof ApiError && error.problem.errors)
        setErrors(
          Object.fromEntries(
            Object.keys(error.problem.errors).map((key) => [
              key,
              t('invalidField'),
            ]),
          ),
        )
    }
  }
  const textField = (
    key: 'code' | 'name' | 'customer' | 'department',
    label: string,
  ) => (
    <Field
      label={label}
      value={String(draft[key] ?? '')}
      onChange={(value) => {
        change(key, value)
        if (key === 'name')
          setDraft((current) => ({
            ...current,
            names: { ...current.names, [locale]: value },
          }))
      }}
      required={definition(key)?.required}
      disabled={disabled(key)}
      error={errors[key]}
      maxLength={definition(key)?.maxLength}
    />
  )
  return (
    <Dialog
      title={t(project ? 'editBasics' : 'addProject')}
      open
      onClose={requestClose}
      footer={
        <>
          <Button
            disabled={save.isPending}
            disabledReason={common('disabledReasons.pending')}
            onClick={requestClose}
          >
            {common('cancel')}
          </Button>
          <Button
            form="project-basics"
            type="submit"
            variant="primary"
            pending={save.isPending}
            disabled={!dirty || !permitted}
            disabledReason={common(
              `disabledReasons.${!permitted ? 'permission' : 'unchanged'}`,
            )}
          >
            {t('save')}
          </Button>
        </>
      }
    >
      <form
        id="project-basics"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <Toolbar>
          <Field
            label={t('projectId')}
            value={projectId}
            onChange={setProjectId}
            readOnly={Boolean(project) || definition('id')?.editable === false}
            disabled={save.isPending}
            error={errors.id}
          />
          {textField('code', t('code'))}
          {textField('name', t('name'))}
        </Toolbar>
        <TextAreaField
          label={t('description')}
          value={draft.description}
          onChange={(value) => change('description', value)}
          disabled={disabled('description')}
          error={errors.description}
        />
        <Toolbar>
          {textField('customer', t('customer'))}
          {textField('department', t('department'))}
          <SelectField
            native
            label={t('owner')}
            value={draft.ownerId}
            onChange={(value) => change('ownerId', value)}
            options={[
              { value: '', label: t('choose') },
              ...metadata.assignees.map((person) => ({
                value: person.id,
                label: person.name,
              })),
            ]}
            required={definition('ownerId')?.required}
            disabled={disabled('ownerId')}
            error={errors.ownerId}
          />
        </Toolbar>
        <Toolbar>
          <Field
            label={t('start')}
            type="date"
            value={draft.startDate}
            onChange={(value) => change('startDate', value)}
            required={definition('startDate')?.required}
            disabled={disabled('startDate')}
            error={errors.startDate}
          />
          <Field
            label={t('end')}
            type="date"
            value={draft.endDate}
            onChange={(value) => change('endDate', value)}
            required={definition('endDate')?.required}
            disabled={disabled('endDate')}
            error={errors.endDate}
          />
          <SelectField
            native
            label={t('status')}
            value={draft.status}
            onChange={(value) => change('status', value as Project['status'])}
            options={[
              { value: '', label: t('choose') },
              ...metadata.statuses.map((status) => ({
                value: status.code,
                label: status.names[locale] || status.names.ja,
              })),
            ]}
            disabled={disabled('status')}
            required={definition('status')?.required}
            error={errors.status}
          />
          <Field
            label={t('progress')}
            type="number"
            value={progress}
            onChange={setProgress}
            min={definition('progress')?.minimum}
            max={definition('progress')?.maximum}
            step="any"
            disabled={disabled('progress')}
            error={errors.progress}
          />
        </Toolbar>
        <SelectField
          native
          label={t('calendar')}
          value={draft.calendarId}
          onChange={(value) => change('calendarId', value)}
          options={[
            { value: '', label: t('choose') },
            ...metadata.calendars.map((calendar) => ({
              value: calendar.id,
              label: calendar.names[locale] || calendar.names.ja,
            })),
          ]}
          disabled={disabled('calendarId')}
          required={definition('calendarId')?.required}
          error={errors.calendarId}
        />
        <Toolbar>
          <TextAreaField
            label={t('orders')}
            value={orderNumbers}
            onChange={setOrderNumbers}
            disabled={disabled('orderNumbers')}
            error={errors.orderNumbers}
          />
          <TextAreaField
            label={t('productions')}
            value={productionNumbers}
            onChange={setProductionNumbers}
            disabled={disabled('productionNumbers')}
            error={errors.productionNumbers}
          />
        </Toolbar>
        {attributes.length > 0 && (
          <Card title={t('attributes')}>
            <Toolbar>
              {attributes.map((attribute) => (
                <AttributeField
                  key={attribute.id}
                  definition={attribute}
                  value={draft.attributes[attribute.id] ?? null}
                  onChange={(value) => {
                    change('attributes', {
                      ...draft.attributes,
                      [attribute.id]: value,
                    })
                    setErrors((current) => ({
                      ...current,
                      [`attributes.${attribute.id}`]: '',
                    }))
                  }}
                  onInvalidChange={(invalid) =>
                    setInvalidAttributes((current) => ({
                      ...current,
                      [attribute.id]: invalid,
                    }))
                  }
                  disabled={
                    save.isPending || !permitted || attribute.editable === false
                  }
                  error={errors[`attributes.${attribute.id}`]}
                />
              ))}
            </Toolbar>
          </Card>
        )}
        <Card title={t('translations')}>
          <Toolbar>
            {(['ja', 'en'] as const).map((language) => (
              <Field
                key={language}
                label={t(language === 'ja' ? 'nameJa' : 'nameEn')}
                value={draft.names[language]}
                onChange={(value) =>
                  change('names', { ...draft.names, [language]: value })
                }
                disabled={disabled('names')}
              />
            ))}
          </Toolbar>
        </Card>
        {save.isError && <ErrorState title={t('saveError')} />}
      </form>
      <ConfirmDialog
        title={common('discardTitle')}
        open={confirmClose}
        onClose={() => setConfirmClose(false)}
        onConfirm={onClose}
        confirmLabel={common('discard')}
        cancelLabel={common('keepEditing')}
        danger
      >
        {common('discardDescription')}
      </ConfirmDialog>
    </Dialog>
  )
}

export default function ProjectEditor({
  project,
  onClose,
}: {
  project?: Project
  onClose: () => void
}) {
  const api = useApi()
  const { t } = useTranslation(namespace)
  const metadata = useQuery({
    queryKey: ['workspace', 'project-metadata', project?.id],
    queryFn: () => api.getProjectMetadata(project?.id),
  })
  if (metadata.isPending)
    return (
      <Dialog title={t('editBasics')} open onClose={onClose}>
        <EmptyState title={t('loading')} />
      </Dialog>
    )
  if (metadata.isError)
    return (
      <Dialog title={t('editBasics')} open onClose={onClose}>
        <ErrorState onRetry={() => void metadata.refetch()} />
      </Dialog>
    )
  return (
    <ProjectForm project={project} metadata={metadata.data} onClose={onClose} />
  )
}
