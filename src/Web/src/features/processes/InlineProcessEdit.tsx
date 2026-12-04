import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi, invalidateFresh } from '../../shared/api'
import type {
  AttributeValue,
  Process,
  ProcessMetadata,
  UpdateInput,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { Button, ConfirmDialog, Field, SelectField } from '../../shared/ui'
import { AttributeField } from './AttributeField'
import { ApiFeedback } from './ApiFeedback'
import styles from './processes.module.css'

export function InlineProcessEdit({
  process,
  metadata,
  initialField,
  onClose,
  onDirtyChange,
}: {
  process: Process
  metadata: ProcessMetadata
  initialField?: string
  onClose: () => void
  onDirtyChange?: (dirty: boolean) => void
}) {
  const { t, i18n } = useTranslation('processes')
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const api = useApi(),
    client = useQueryClient()
  const [base, setBase] = useState(process)
  const [reloading, setReloading] = useState(false)
  const [reloadError, setReloadError] = useState<unknown>()
  const [confirmCancel, setConfirmCancel] = useState(false)
  const permitted =
    process.permissions?.editableFields ?? metadata.editableFields
  const fields = ['name', 'progress', 'effort', 'barColor'].filter((field) =>
    permitted.includes(field),
  )
  const attributes = permitted.includes('attributes')
    ? metadata.attributes.filter((attribute) => attribute.editable)
    : []
  const options = [
    ...fields.map((field) => ({ value: field, label: t(field) })),
    ...attributes.map((attribute) => ({
      value: `attributes.${attribute.id}`,
      label: attribute.names[language] || attribute.names.ja,
    })),
  ]
  const [field, setField] = useState(initialField ?? options[0]?.value ?? '')
  function current(key: string): AttributeValue {
    switch (key) {
      case 'name':
        return process.name
      case 'progress':
        return process.progress
      case 'effort':
        return process.effort
      case 'barColor':
        return process.barColor ?? process.attributes.barColor ?? null
      default:
        return process.attributes[key.replace('attributes.', '')] ?? null
    }
  }
  const [value, setValue] = useState<AttributeValue>(() =>
    current(initialField ?? options[0]?.value ?? ''),
  )
  const [validation, setValidation] = useState('')
  const dirty = value !== current(field)
  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])
  const mutation = useMutation({
    mutationFn: () => {
      const input: UpdateInput<'processes'> = { version: base.version }
      switch (field) {
        case 'name':
          input.name = String(value).trim()
          break
        case 'progress':
          input.progress = Number(value)
          break
        case 'effort':
          input.effort = value == null || value === '' ? null : Number(value)
          break
        case 'barColor':
          input.barColor = value == null || value === '' ? null : String(value)
          break
        default:
          input.attributes = {
            ...base.attributes,
            [field.replace('attributes.', '')]: value,
          }
      }
      return api.update('processes', process.id, input)
    },
    onSuccess: async () => {
      await invalidateFresh(client, { queryKey: ['workspace'] })
      onClose()
    },
    retry: false,
  })
  const definition = attributes.find(
    (attribute) => `attributes.${attribute.id}` === field,
  )
  return (
    <div className={styles.inline}>
      <SelectField
        label={t('inline')}
        value={field}
        onChange={(field) => {
          setField(field)
          setValue(current(field))
          setValidation('')
        }}
        options={options}
      />
      {definition ? (
        <AttributeField
          definition={definition}
          value={value}
          onChange={setValue}
        />
      ) : (
        <Field
          label={t(field)}
          value={String(value ?? '')}
          type={
            field === 'barColor'
              ? 'color'
              : field === 'progress' || field === 'effort'
                ? 'number'
                : 'text'
          }
          onChange={setValue}
          error={validation}
        />
      )}
      <Button
        disabled={mutation.isPending}
        disabledReason={t('common:disabledReasons.pending')}
        onClick={() => {
          if (dirty) setConfirmCancel(true)
          else onClose()
        }}
      >
        {t('cancel')}
      </Button>
      {field === 'barColor' && (
        <Button
          disabled={mutation.isPending}
          disabledReason={t('common:disabledReasons.pending')}
          onClick={() => setValue(null)}
        >
          {t('defaultColor')}
        </Button>
      )}
      <Button
        variant="primary"
        pending={mutation.isPending}
        onClick={() => {
          if (field === 'name' && !String(value ?? '').trim()) {
            setValidation(t('required'))
            return
          }
          if (
            (field === 'progress' || field === 'effort') &&
            value !== '' &&
            value != null &&
            !Number.isFinite(Number(value))
          ) {
            setValidation(t('invalidNumber'))
            return
          }
          mutation.mutate()
        }}
      >
        {t('save')}
      </Button>
      <ApiFeedback error={mutation.error ?? reloadError} />
      {mutation.error && (
        <Button
          pending={reloading}
          onClick={async () => {
            setReloading(true)
            try {
              const latest = await api.get('processes', process.id)
              setBase(latest)
              mutation.reset()
              setReloadError(undefined)
            } catch (error) {
              setReloadError(error)
            } finally {
              setReloading(false)
            }
          }}
        >
          {t('reload')}
        </Button>
      )}
      {base.version !== process.version && (
        <p role="status">
          {t('current', { ns: 'processDetail' })}: {base.name} · {base.version}
        </p>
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
    </div>
  )
}
