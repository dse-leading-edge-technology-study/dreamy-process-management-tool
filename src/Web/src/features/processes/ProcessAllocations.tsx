import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import {
  useApi,
  type AttributeValue,
  type Process,
  type ProcessMetadata,
  type ProcessResourceAllocation,
} from '../../shared/api'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  Card,
  CheckboxField,
  ConfirmDialog,
  DataTable,
  Dialog,
} from '../../shared/ui'
import { AttributeField } from './AttributeField'
import { ApiFeedback } from './ApiFeedback'
import { validateDefinition } from './validateDefinition'
import { validateDates } from './workspace'
import { useProcessOptions } from './queries'
import styles from './processes.module.css'

export function ProcessAllocations({
  process,
  metadata,
  readOnly,
  onChanged,
}: {
  process: Process
  metadata?: ProcessMetadata
  readOnly?: boolean
  onChanged: (process: Process) => void
}) {
  const { t, i18n } = useTranslation('processDetail')
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const display = useDisplayPreferences()
  const api = useApi()
  const resources = useProcessOptions('resources', {
    projectId: process.projectId,
  })
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<ProcessResourceAllocation>()
  const canEdit =
    !readOnly &&
    metadata?.allocations?.canEdit &&
    process.permissions?.canEdit !== false &&
    (process.permissions?.editableFields ?? metadata.editableFields).includes(
      'resourceAllocations',
    ) &&
    !process.deletedAt
  const mutation = useMutation({
    mutationFn: (resourceAllocations: ProcessResourceAllocation[]) =>
      api.update('processes', process.id, {
        version: process.version,
        resourceAllocations,
      }),
    onSuccess: (saved) => {
      onChanged(saved)
      setOpen(false)
    },
    retry: false,
  })
  const name = (id: string) => {
    const resource = resources.data?.items.find(
      (resource) => resource.id === id,
    )
    return (
      resource?.names[language] || resource?.names.ja || t('unavailableTarget')
    )
  }
  return (
    <Card title={t('resourceAllocations')}>
      <DataTable
        tableId="process-allocations"
        rows={process.resourceAllocations ?? []}
        rowKey={(row) => row.id}
        columns={[
          {
            key: 'resource',
            label: t('resources'),
            render: (row) => name(row.resourceId),
          },
          {
            key: 'role',
            label: t('allocationRole'),
            render: (row) => {
              const role = metadata?.allocations?.roles.find(
                (role) => role.code === row.role,
              )
              return role?.names[language] || role?.names.ja || t('none')
            },
          },
          ...(metadata?.allocations?.fields ?? [])
            .filter(
              (field) =>
                ![
                  'resourceId',
                  'role',
                  'assigneeIds',
                  'responsibleId',
                ].includes(field.id),
            )
            .map((field) => ({
              key: field.id,
              label: field.names[language] || field.names.ja,
              kind: field.type === 'number' ? ('number' as const) : undefined,
              render: (row: ProcessResourceAllocation) => {
                const values = allocationValues(row)
                const value = values[field.id]
                return value == null
                  ? '—'
                  : field.type === 'date' && typeof value === 'string'
                    ? display.formatDate(value)
                    : typeof value === 'number'
                      ? display.formatNumber(value)
                      : String(value)
              },
            })),
          {
            key: 'assignees',
            label: t('assignees'),
            render: (row) =>
              row.assigneeIds
                .map((id) => {
                  const person = metadata?.assignees?.find(
                    (person) => person.id === id,
                  )
                  return (
                    person?.names[language] ||
                    person?.names.ja ||
                    t('unavailableTarget')
                  )
                })
                .join(', ') || t('none'),
          },
          {
            key: 'owner',
            label: t('owner'),
            render: (row) => {
              const person = metadata?.assignees?.find(
                (person) => person.id === row.responsibleId,
              )
              return person?.names[language] || person?.names.ja || t('none')
            },
          },
          {
            key: 'actions',
            label: t('actions', { ns: 'processes' }),
            render: (row) => (
              <>
                <Button
                  disabled={!canEdit}
                  disabledReason={t('common:disabledReasons.permission')}
                  onClick={() => {
                    setEditing(row)
                    mutation.reset()
                    setOpen(true)
                  }}
                >
                  {t('editAllocation')}
                </Button>
                <Button
                  disabled={!canEdit || mutation.isPending}
                  disabledReason={t(
                    `common:disabledReasons.${mutation.isPending ? 'pending' : 'permission'}`,
                  )}
                  onClick={() =>
                    mutation.mutate(
                      (process.resourceAllocations ?? []).filter(
                        (allocation) => allocation.id !== row.id,
                      ),
                    )
                  }
                >
                  {t('removeAllocation')}
                </Button>
              </>
            ),
          },
        ]}
      />
      <Button
        disabled={!canEdit || resources.isPending}
        disabledReason={t(
          `common:disabledReasons.${resources.isPending ? 'loading' : 'permission'}`,
        )}
        onClick={() => {
          setEditing(undefined)
          mutation.reset()
          setOpen(true)
        }}
      >
        {t('resourceAllocations')}
      </Button>
      <ApiFeedback
        error={open ? undefined : (mutation.error ?? resources.error)}
      />
      {open && metadata && (
        <AllocationEditor
          metadata={metadata}
          allocation={editing}
          resources={
            resources.data?.items.map((resource) => ({
              code: resource.id,
              names: resource.names,
            })) ?? []
          }
          pending={mutation.isPending}
          error={mutation.error}
          onReload={() => void api.get('processes', process.id).then(onChanged)}
          onClose={() => setOpen(false)}
          onSave={(allocation) =>
            mutation.mutate([
              ...(process.resourceAllocations ?? []).filter(
                (row) => row.id !== allocation.id,
              ),
              allocation,
            ])
          }
        />
      )}
    </Card>
  )
}

function allocationValues(
  allocation?: ProcessResourceAllocation,
): Record<string, AttributeValue> {
  return allocation
    ? {
        resourceId: allocation.resourceId,
        role: allocation.role,
        requiredPersons: allocation.requiredPersons,
        requiredMachines: allocation.requiredMachines,
        plannedEffort: allocation.plannedEffort,
        allocationRate: allocation.allocationRate,
        effectiveStartDate: allocation.effectiveStartDate,
        effectiveEndDate: allocation.effectiveEndDate,
        unit: allocation.unit,
        responsibleId: allocation.responsibleId,
      }
    : {}
}
function AllocationEditor({
  metadata,
  allocation,
  resources,
  pending,
  error,
  onReload,
  onClose,
  onSave,
}: {
  metadata: ProcessMetadata
  allocation?: ProcessResourceAllocation
  resources: { code: string; names: { ja: string; en: string } }[]
  pending: boolean
  error: unknown
  onReload: () => void
  onClose: () => void
  onSave: (allocation: ProcessResourceAllocation) => void
}) {
  const { t, i18n } = useTranslation('processDetail')
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const current = allocationValues(allocation)
  const definitions = (metadata.allocations?.fields ?? [])
    .filter((field) => field.active !== false && field.id !== 'assigneeIds')
    .map((field) => ({
      ...field,
      options:
        field.id === 'resourceId'
          ? resources
          : field.id === 'role'
            ? metadata.allocations?.roles.map((role) => ({
                code: role.code,
                names: role.names,
              }))
            : field.id === 'responsibleId'
              ? metadata.assignees?.map((person) => ({
                  code: person.id,
                  names: person.names,
                }))
              : field.options,
    }))
  const {
    control,
    handleSubmit,
    setError,
    formState: { isDirty },
  } = useForm<Record<string, AttributeValue>>({
    defaultValues: Object.fromEntries(
      definitions.map((field) => [
        field.id,
        field.id in current ? current[field.id] : field.defaultValue,
      ]),
    ),
  })
  const [assignees, setAssignees] = useState(allocation?.assigneeIds ?? [])
  const [allocationId] = useState(() => allocation?.id ?? crypto.randomUUID())
  const [assigneeError, setAssigneeError] = useState('')
  const assigneeDefinition = metadata.allocations?.fields.find(
    (field) => field.id === 'assigneeIds',
  )
  const [discard, setDiscard] = useState(false)
  const dirty =
    isDirty ||
    JSON.stringify(assignees) !== JSON.stringify(allocation?.assigneeIds ?? [])
  const close = () => (dirty ? setDiscard(true) : onClose())
  const save = handleSubmit((values) => {
    if (
      pending ||
      typeof values.resourceId !== 'string' ||
      (values.role !== 'main' && values.role !== 'sub')
    )
      return
    if (assigneeDefinition?.required && assignees.length === 0) {
      setAssigneeError(t('required'))
      return
    }
    if (
      typeof values.effectiveStartDate === 'string' &&
      typeof values.effectiveEndDate === 'string' &&
      values.effectiveStartDate &&
      values.effectiveEndDate &&
      !validateDates(values.effectiveStartDate, values.effectiveEndDate)
    ) {
      setError('effectiveEndDate', {
        type: 'validate',
        message: t('invalidDate', { ns: 'processes' }),
      })
      return
    }
    const number = (id: string) => {
      const value = values[id]
      return typeof value === 'number' ? value : null
    }
    const text = (id: string) => {
      const value = values[id]
      return typeof value === 'string' && value ? value : null
    }
    onSave({
      id: allocationId,
      resourceId: values.resourceId,
      role: values.role,
      requiredPersons: number('requiredPersons'),
      requiredMachines: number('requiredMachines'),
      plannedEffort: number('plannedEffort'),
      allocationRate: number('allocationRate'),
      effectiveStartDate: text('effectiveStartDate'),
      effectiveEndDate: text('effectiveEndDate'),
      unit: text('unit'),
      responsibleId: text('responsibleId'),
      assigneeIds: assignees,
    })
  })
  return (
    <Dialog
      open
      title={t(allocation ? 'editAllocation' : 'resourceAllocations')}
      onClose={close}
      dirty={dirty}
      footer={
        <>
          <Button onClick={close}>{t('cancel')}</Button>
          <Button
            variant="primary"
            pending={pending}
            onClick={() => void save()}
          >
            {t('save')}
          </Button>
        </>
      }
    >
      <form onSubmit={save} className={styles.form} noValidate>
        {definitions.map((definition) => (
          <Controller
            key={definition.id}
            name={definition.id}
            control={control}
            rules={{
              validate: (value) =>
                validateDefinition(value, definition) || t('invalidAttribute'),
            }}
            render={({ field, fieldState }) => (
              <AttributeField
                definition={definition}
                value={field.value ?? null}
                onChange={field.onChange}
                disabled={!definition.editable}
                error={fieldState.error?.message}
              />
            )}
          />
        ))}
        {assigneeDefinition && (
          <fieldset disabled={!assigneeDefinition.editable}>
            <legend>
              {assigneeDefinition.names[language] ||
                assigneeDefinition.names.ja}
            </legend>
            {metadata.assignees?.map((person) => (
              <CheckboxField
                key={person.id}
                label={person.names[language] || person.names.ja}
                checked={assignees.includes(person.id)}
                onChange={(checked) => {
                  setAssigneeError('')
                  setAssignees((current) =>
                    checked
                      ? [...current, person.id]
                      : current.filter((id) => id !== person.id),
                  )
                }}
              />
            ))}
          </fieldset>
        )}
        {assigneeError && <p role="alert">{assigneeError}</p>}
        <ApiFeedback error={error} />
        {error != null && (
          <Button onClick={onReload}>{t('reloadVersion')}</Button>
        )}
      </form>
      <ConfirmDialog
        open={discard}
        title={t('discardTitle', { ns: 'common' })}
        onClose={() => setDiscard(false)}
        onConfirm={onClose}
      >
        {t('discardDescription', { ns: 'common' })}
      </ConfirmDialog>
    </Dialog>
  )
}
