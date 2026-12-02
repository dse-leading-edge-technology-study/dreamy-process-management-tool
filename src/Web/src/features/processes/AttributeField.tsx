import type { AttributeValue, FieldDefinition } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { Field, SelectField } from '../../shared/ui'

export function AttributeField({
  definition,
  value,
  onChange,
  disabled,
  error,
  onInvalidChange,
}: {
  onInvalidChange?: (invalid: boolean) => void
  definition: FieldDefinition
  value: AttributeValue
  onChange: (value: AttributeValue) => void
  disabled?: boolean
  error?: string
}) {
  const { i18n, t } = useTranslation('processDetail')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const label = definition.names[locale] || definition.names.ja
  if (definition.type === 'boolean')
    return (
      <SelectField
        label={label}
        value={value == null ? '' : String(value)}
        onChange={(next) => onChange(next === '' ? null : next === 'true')}
        disabled={disabled}
        required={definition.required}
        error={error}
        options={[
          { value: '', label: t('none') },
          { value: 'true', label: t('booleanTrue', { ns: 'processes' }) },
          { value: 'false', label: t('booleanFalse', { ns: 'processes' }) },
        ]}
      />
    )
  if (definition.type === 'select')
    return (
      <SelectField
        label={label}
        value={String(value ?? '')}
        onChange={onChange}
        disabled={disabled}
        required={definition.required}
        error={error}
        options={[
          { value: '', label: t('none') },
          ...(definition.options ?? []).map((option) => ({
            value: option.code,
            label: option.names[locale] || option.names.ja,
          })),
        ]}
      />
    )
  return (
    <Field
      label={definition.unit ? `${label} (${definition.unit})` : label}
      value={String(value ?? '')}
      onChange={(next) =>
        onChange(
          next === ''
            ? null
            : definition.type === 'number'
              ? Number(next)
              : next,
        )
      }
      required={definition.required}
      disabled={disabled}
      error={error}
      onInvalidChange={onInvalidChange}
      type={
        definition.type === 'number'
          ? 'number'
          : definition.type === 'date'
            ? 'date'
            : 'text'
      }
      min={definition.minimum}
      max={definition.maximum}
      maxLength={definition.maxLength}
      step={definition.precision == null ? 'any' : 10 ** -definition.precision}
    />
  )
}
