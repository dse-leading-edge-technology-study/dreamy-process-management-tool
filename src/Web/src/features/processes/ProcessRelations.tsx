import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import {
  useApi,
  type Process,
  type ProcessMetadata,
  type ProcessRelationKind,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Dialog,
  SelectField,
} from '../../shared/ui'
import { ApiFeedback } from './ApiFeedback'
import { useProcessOptions } from './queries'
import styles from './processes.module.css'

export function ProcessRelations({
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
  const api = useApi()
  const candidates = useProcessOptions('processes')
  const [open, setOpen] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [relationId, setRelationId] = useState(() => crypto.randomUUID())
  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { isDirty },
  } = useForm<{
    kind: ProcessRelationKind | ''
    targetProcessId: string
    targetVersionId: string
  }>({
    defaultValues: { kind: '', targetProcessId: '', targetVersionId: '' },
  })
  const targetProcessId = useWatch({ control, name: 'targetProcessId' })
  const targetProjectId = candidates.data?.items.find(
    (candidate) => candidate.id === targetProcessId,
  )?.projectId
  const versions = useProcessOptions('versions')
  const canEdit =
    !readOnly &&
    metadata?.relations?.canEdit &&
    process.permissions?.canEdit !== false &&
    (process.permissions?.editableFields ?? metadata.editableFields).includes(
      'relationships',
    ) &&
    !process.deletedAt
  const mutation = useMutation({
    mutationFn: (relationships: NonNullable<Process['relationships']>) =>
      api.update('processes', process.id, {
        version: process.version,
        relationships,
      }),
    onSuccess: (saved) => {
      onChanged(saved)
      setOpen(false)
      reset()
    },
    retry: false,
  })
  const save = handleSubmit((form) => {
    if (!form.kind || mutation.isPending) return
    mutation.mutate([
      ...(process.relationships ?? []).filter((row) => row.id !== relationId),
      {
        id: relationId,
        kind: form.kind,
        targetProcessId: form.targetProcessId,
        targetVersionId: form.targetVersionId || null,
      },
    ])
  })
  const close = () => (isDirty ? setDiscard(true) : setOpen(false))
  return (
    <Card title={t('relationships')}>
      <DataTable
        tableId="process-relations"
        rows={process.relationships ?? []}
        rowKey={(row) => row.id}
        columns={[
          {
            key: 'kind',
            label: t('relationshipType'),
            render: (row) => {
              const kind = metadata?.relations?.kinds.find(
                (kind) => kind.code === row.kind,
              )
              return (
                kind?.names[language] || kind?.names.ja || t('relationships')
              )
            },
          },
          {
            key: 'target',
            label: t('targetProcess'),
            render: (row) =>
              candidates.data?.items.find(
                (candidate) => candidate.id === row.targetProcessId,
              )?.name ?? t('unavailableTarget'),
          },
          {
            key: 'version',
            label: t('baselineVersion'),
            render: (row) => {
              const version = versions.data?.items.find(
                (version) => version.id === row.targetVersionId,
              )
              return version?.names[language] || version?.names.ja || t('none')
            },
          },
          {
            key: 'actions',
            label: t('actions', { ns: 'processes' }),
            render: (row) => (
              <Button
                disabled={!canEdit || mutation.isPending}
                disabledReason={t(
                  `common:disabledReasons.${mutation.isPending ? 'pending' : 'permission'}`,
                )}
                onClick={() =>
                  mutation.mutate(
                    (process.relationships ?? []).filter(
                      (relation) => relation.id !== row.id,
                    ),
                  )
                }
              >
                {t('removeRelationship')}
              </Button>
            ),
          },
        ]}
      />
      <Button
        disabled={!canEdit || candidates.isPending}
        disabledReason={t(
          `common:disabledReasons.${candidates.isPending ? 'loading' : 'permission'}`,
        )}
        onClick={() => {
          mutation.reset()
          setRelationId(crypto.randomUUID())
          setOpen(true)
        }}
      >
        {t('addRelationship')}
      </Button>
      <ApiFeedback
        error={
          open
            ? undefined
            : (mutation.error ?? candidates.error ?? versions.error)
        }
      />
      <Dialog
        open={open}
        title={t('addRelationship')}
        onClose={close}
        dirty={isDirty}
        footer={
          <>
            <Button onClick={close}>{t('cancel')}</Button>
            <Button
              variant="primary"
              pending={mutation.isPending}
              onClick={() => void save()}
            >
              {t('save')}
            </Button>
          </>
        }
      >
        <form className={styles.form} onSubmit={save} noValidate>
          <Controller
            name="kind"
            control={control}
            rules={{ required: t('required') }}
            render={({ field, fieldState }) => (
              <SelectField
                label={t('relationshipType')}
                required
                value={field.value}
                onChange={field.onChange}
                error={fieldState.error?.message}
                options={(metadata?.relations?.kinds ?? []).map((kind) => ({
                  value: kind.code,
                  label: kind.names[language] || kind.names.ja,
                }))}
              />
            )}
          />
          <Controller
            name="targetProcessId"
            control={control}
            rules={{ required: t('required') }}
            render={({ field, fieldState }) => (
              <SelectField
                label={t('targetProcess')}
                required
                value={field.value}
                onChange={(value) => {
                  field.onChange(value)
                  setValue('targetVersionId', '', { shouldDirty: true })
                }}
                error={fieldState.error?.message}
                options={(candidates.data?.items ?? [])
                  .filter(
                    (candidate) =>
                      candidate.id !== process.id && !candidate.deletedAt,
                  )
                  .map((candidate) => ({
                    value: candidate.id,
                    label: `${candidate.code} ${candidate.name}`,
                  }))}
              />
            )}
          />
          <Controller
            name="targetVersionId"
            control={control}
            render={({ field }) => (
              <SelectField
                label={t('baselineVersion')}
                disabled={!targetProjectId || versions.isPending}
                value={field.value}
                onChange={field.onChange}
                options={[
                  { value: '', label: t('none') },
                  ...(versions.data?.items ?? [])
                    .filter(
                      (version) =>
                        version.baseline &&
                        version.projectId === targetProjectId,
                    )
                    .map((version) => ({
                      value: version.id,
                      label: version.names[language] || version.names.ja,
                    })),
                ]}
              />
            )}
          />
          <ApiFeedback error={mutation.error} />
          {mutation.isError && (
            <Button
              onClick={() =>
                void api.get('processes', process.id).then(onChanged)
              }
            >
              {t('reloadVersion')}
            </Button>
          )}
        </form>
      </Dialog>
      <ConfirmDialog
        open={discard}
        title={t('discardTitle', { ns: 'common' })}
        onClose={() => setDiscard(false)}
        onConfirm={() => {
          setDiscard(false)
          setOpen(false)
          reset()
        }}
      >
        {t('discardDescription', { ns: 'common' })}
      </ConfirmDialog>
    </Card>
  )
}
