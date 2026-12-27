import { Controller, type Control } from 'react-hook-form'
import type { FieldDefinition } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  ComboBoxField,
  Field,
  SelectField,
  TextAreaField,
} from '../../shared/ui'
import { ProcessIconField } from '../processes/ProcessIcon'
import { fieldKey, parseTypedValue, type ValueForm } from './schema'
export function SchemaFields({
  fields,
  control,
  disabled = false,
  controlScope = 'admin',
  processType = false,
  resourceParent = false,
}: {
  fields: readonly FieldDefinition[]
  control: Control<ValueForm>
  disabled?: boolean
  controlScope?: 'admin' | 'integrations'
  processType?: boolean
  resourceParent?: boolean
}) {
  const { t, i18n } = useTranslation('admin')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  return fields
    .filter((definition) => definition.active !== false)
    .map((definition) => (
      <div
        key={definition.id}
        data-control={
          controlScope === 'integrations'
            ? `integrations.${['timeoutSeconds', 'retryCount', 'retryMinutes'].includes(definition.id) ? 'I06' : 'I05'}`
            : (
                {
                  maxDepth: 'admin.I03',
                  dateMode: 'admin.I04',
                  dayMode: 'admin.I05',
                  holidayAdjustment: 'admin.I05',
                  parentSchedule: 'admin.I06',
                  department: 'admin.I06',
                } as Record<string, string>
              )[definition.id]
        }
      >
        <Controller
          key={definition.id}
          name={`values.${fieldKey(definition.id)}`}
          control={control}
          rules={{
            validate: (value) => {
              const parsed = parseTypedValue(value ?? '', definition)
              return parsed.error ? t(parsed.error) : true
            },
          }}
          render={({ field, fieldState }) => {
            const label =
              (definition.names[locale] || definition.names.ja) +
              (definition.unit ? ` (${definition.unit})` : '')
            const props = {
              label,
              name: field.name,
              value: field.value ?? '',
              onChange: field.onChange,
              required: definition.required,
              disabled: disabled || !definition.editable,
              error: fieldState.error?.message,
            }
            if (processType && definition.id === 'icon')
              return <ProcessIconField {...props} />
            if (definition.type === 'select' || definition.type === 'boolean') {
              const options =
                definition.type === 'boolean'
                  ? [
                      { value: 'true', label: t('true') },
                      { value: 'false', label: t('false') },
                    ]
                  : (definition.options ?? []).map((option) => ({
                      value: option.code,
                      label: [
                        'resourceType',
                        'parentId',
                        'calendarId',
                        'target',
                        'resourceId',
                        'approverId',
                        'delegateId',
                      ].includes(definition.id)
                        ? option.names[locale] || option.names.ja
                        : t(`options.${option.code}`, {
                            defaultValue:
                              option.names[locale] || option.names.ja,
                          }),
                    }))
              if (
                (resourceParent && definition.id === 'parentId') ||
                ['resourceId', 'approverId', 'delegateId'].includes(
                  definition.id,
                )
              ) {
                return (
                  <ComboBoxField
                    {...props}
                    options={options}
                    emptyLabel={t('none')}
                  />
                )
              }
              return (
                <SelectField
                  {...props}
                  options={[{ value: '', label: t('none') }, ...options]}
                  native
                />
              )
            }
            if (
              definition.type === 'text' &&
              /expression|condition|definition|rules|json/i.test(definition.id)
            ) {
              return <TextAreaField {...props} />
            }
            return (
              <Field
                {...props}
                type={
                  definition.type === 'number'
                    ? 'number'
                    : definition.type === 'date'
                      ? 'date'
                      : 'text'
                }
                step={definition.type === 'number' ? 'any' : undefined}
                min={definition.minimum}
                max={definition.maximum}
                maxLength={definition.maxLength}
                onBlur={field.onBlur}
              />
            )
          }}
        />
      </div>
    ))
}
