import type { FieldDefinition } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  Card,
  CheckboxField,
  Field,
  SelectField,
  Toolbar,
} from '../../shared/ui'
import styles from './admin.module.css'
import { movesPublishedTarget } from './attributeTargets'

export function AttributeDefinitions({
  definitions,
  onChange,
  disabled,
  disabledReason,
  title,
  targetSelectable = false,
  publishedDefinitions = [],
  standardFieldErrorIndexes = [],
}: {
  definitions: FieldDefinition[]
  onChange: (value: FieldDefinition[]) => void
  disabled: boolean
  disabledReason?: string
  title?: string
  // Attribute masters choose whether each attribute belongs to projects or processes.
  targetSelectable?: boolean
  publishedDefinitions?: readonly FieldDefinition[]
  standardFieldErrorIndexes?: readonly number[]
}) {
  const { t } = useTranslation('admin')
  const unavailable = disabledReason ?? t('common:disabledReasons.permission')
  const update = (index: number, patch: Partial<FieldDefinition>) =>
    onChange(
      definitions.map((field, position) =>
        position === index ? { ...field, ...patch } : field,
      ),
    )
  const move = (index: number, offset: number) => {
    const next = [...definitions]
    ;[next[index], next[index + offset]] = [next[index + offset], next[index]]
    onChange(next)
  }
  return (
    <Card
      title={title ?? t('definitions')}
      actions={
        <Button
          disabled={disabled}
          disabledReason={unavailable}
          onClick={() =>
            onChange([
              ...definitions,
              {
                id: '',
                names: { ja: '', en: '' },
                type: 'text',
                required: false,
                editable: true,
                searchable: true,
                defaultValue: null,
              },
            ])
          }
        >
          {t('addField')}
        </Button>
      }
    >
      {definitions.map((definition, index) => (
        <fieldset key={index} disabled={disabled}>
          <legend>
            {definition.names.ja || t('fieldKey')} {index + 1}
          </legend>
          <Toolbar>
            <Button
              disabled={disabled || index === 0}
              disabledReason={
                disabled ? unavailable : t('common:disabledReasons.first')
              }
              onClick={() => move(index, -1)}
            >
              {t('moveUp')}
            </Button>
            <Button
              disabled={disabled || index === definitions.length - 1}
              disabledReason={
                disabled ? unavailable : t('common:disabledReasons.last')
              }
              onClick={() => move(index, 1)}
            >
              {t('moveDown')}
            </Button>
            <Button
              disabled={disabled}
              disabledReason={unavailable}
              variant="danger"
              onClick={() =>
                onChange(
                  definitions.filter((_, position) => position !== index),
                )
              }
            >
              {t('removeField')}
            </Button>
          </Toolbar>
          {targetSelectable && (
            <SelectField
              native
              label={t('attributeTarget')}
              value={definition.target ?? 'process'}
              options={(['process', 'project'] as const).map((value) => ({
                value,
                label: t(`attributeTargets.${value}`),
              }))}
              onChange={(target) =>
                update(index, {
                  target: target as NonNullable<FieldDefinition['target']>,
                  copyToProcess: target === 'project' ? true : undefined,
                })
              }
              aria-describedby={
                movesPublishedTarget(
                  definition,
                  definitions,
                  publishedDefinitions,
                )
                  ? `target-change-${index}`
                  : undefined
              }
              required
            />
          )}
          {targetSelectable &&
            movesPublishedTarget(
              definition,
              definitions,
              publishedDefinitions,
            ) && (
              <p
                id={`target-change-${index}`}
                role="alert"
                className={styles.hint}
              >
                {t('attributeTargetLocked')}
              </p>
            )}
          <Field
            label={t('fieldKey')}
            value={definition.id}
            onChange={(id) => update(index, { id })}
            required
            error={
              standardFieldErrorIndexes.includes(index)
                ? `${t('errorCodes.attribute-standard-field')}: ${t(
                    'attributeStandardFieldDetail',
                    {
                      attribute:
                        definition.names.ja || `${t('fieldKey')} ${index + 1}`,
                      id: definition.id,
                    },
                  )}`
                : undefined
            }
          />
          <Field
            label={t('nameJa')}
            value={definition.names.ja}
            onChange={(ja) =>
              update(index, { names: { ...definition.names, ja } })
            }
            required
          />
          <Field
            label={t('nameEn')}
            value={definition.names.en}
            onChange={(en) =>
              update(index, { names: { ...definition.names, en } })
            }
          />
          <SelectField
            native
            label={t('fieldType')}
            value={definition.type}
            options={['text', 'number', 'boolean', 'date', 'select'].map(
              (value) => ({
                value,
                label: t(
                  value === 'text'
                    ? 'string'
                    : value === 'select'
                      ? 'selectType'
                      : value,
                ),
              }),
            )}
            onChange={(type) =>
              update(index, {
                type: type as FieldDefinition['type'],
                defaultValue: null,
              })
            }
            required
          />
          <Field
            label={t('fieldPrecision')}
            type="number"
            step="1"
            value={definition.precision?.toString() ?? ''}
            onChange={(value) =>
              update(index, {
                precision: value === '' ? undefined : Number(value),
              })
            }
          />
          <Field
            label={t('maxLength')}
            type="number"
            step="1"
            value={definition.maxLength?.toString() ?? ''}
            onChange={(value) =>
              update(index, {
                maxLength: value === '' ? undefined : Number(value),
              })
            }
          />
          <Field
            label={t('fieldUnit')}
            value={definition.unit ?? ''}
            onChange={(unit) => update(index, { unit })}
          />
          <Field
            label={t('minimumValue')}
            type="number"
            step="any"
            value={definition.minimum?.toString() ?? ''}
            onChange={(value) =>
              update(index, {
                minimum: value === '' ? undefined : Number(value),
              })
            }
          />
          <Field
            label={t('maximumValue')}
            type="number"
            step="any"
            value={definition.maximum?.toString() ?? ''}
            onChange={(value) =>
              update(index, {
                maximum: value === '' ? undefined : Number(value),
              })
            }
          />
          {definition.type === 'boolean' || definition.type === 'select' ? (
            <SelectField
              native
              label={t('defaultValue')}
              value={
                definition.defaultValue == null
                  ? ''
                  : String(definition.defaultValue)
              }
              options={[
                { value: '', label: t('none') },
                ...(definition.type === 'boolean'
                  ? [
                      { value: 'true', label: t('true') },
                      { value: 'false', label: t('false') },
                    ]
                  : (definition.options ?? []).map((option) => ({
                      value: option.code,
                      label: option.names.ja,
                    }))),
              ]}
              onChange={(value) =>
                update(index, {
                  defaultValue:
                    value === ''
                      ? null
                      : definition.type === 'boolean'
                        ? value === 'true'
                        : value,
                })
              }
            />
          ) : (
            <Field
              label={t('defaultValue')}
              value={
                definition.defaultValue == null
                  ? ''
                  : String(definition.defaultValue)
              }
              type={
                definition.type === 'number'
                  ? 'number'
                  : definition.type === 'date'
                    ? 'date'
                    : 'text'
              }
              step={definition.type === 'number' ? 'any' : undefined}
              onChange={(value) =>
                update(index, { defaultValue: value === '' ? null : value })
              }
            />
          )}
          <Field
            label={t('validationExpression')}
            value={definition.validationExpression ?? ''}
            onChange={(validationExpression) =>
              update(index, { validationExpression })
            }
          />
          <Field
            label={t('referenceMaster')}
            value={definition.referenceMasterId ?? ''}
            onChange={(referenceMasterId) =>
              update(index, { referenceMasterId })
            }
          />
          <Field
            label={t('validFrom')}
            type="date"
            value={definition.validFrom ?? ''}
            onChange={(validFrom) =>
              update(index, { validFrom: validFrom || null })
            }
          />
          <Field
            label={t('validTo')}
            type="date"
            value={definition.validTo ?? ''}
            onChange={(validTo) => update(index, { validTo: validTo || null })}
          />
          <CheckboxField
            label={t('fieldRequired')}
            checked={definition.required}
            onChange={(required) => update(index, { required })}
          />
          <CheckboxField
            label={t('fieldEditable')}
            checked={definition.editable}
            onChange={(editable) => update(index, { editable })}
          />
          <CheckboxField
            label={t('fieldSearchable')}
            checked={definition.searchable}
            onChange={(searchable) => update(index, { searchable })}
          />
          {targetSelectable && definition.target === 'project' && (
            <div>
              <CheckboxField
                label={t('copyToProcess')}
                checked={definition.copyToProcess !== false}
                aria-describedby={`copy-to-process-${index}`}
                onChange={(copyToProcess) => update(index, { copyToProcess })}
              />
              <p id={`copy-to-process-${index}`} className={styles.hint}>
                {t('copyToProcessHint')}
              </p>
            </div>
          )}
          <SelectField
            native
            label={t('fieldActive')}
            value={
              definition.active === undefined ? '' : String(definition.active)
            }
            options={[
              { value: '', label: t('none') },
              { value: 'true', label: t('true') },
              { value: 'false', label: t('false') },
            ]}
            onChange={(value) =>
              update(index, {
                active: value === '' ? undefined : value === 'true',
              })
            }
          />
          <SelectField
            native
            label={t('excelImportable')}
            value={
              definition.excelImportable === undefined
                ? ''
                : String(definition.excelImportable)
            }
            options={[
              { value: '', label: t('none') },
              { value: 'true', label: t('true') },
              { value: 'false', label: t('false') },
            ]}
            onChange={(value) =>
              update(index, {
                excelImportable: value === '' ? undefined : value === 'true',
              })
            }
          />
          <SelectField
            native
            label={t('excelExportable')}
            value={
              definition.excelExportable === undefined
                ? ''
                : String(definition.excelExportable)
            }
            options={[
              { value: '', label: t('none') },
              { value: 'true', label: t('true') },
              { value: 'false', label: t('false') },
            ]}
            onChange={(value) =>
              update(index, {
                excelExportable: value === '' ? undefined : value === 'true',
              })
            }
          />
          {definition.type === 'select' && (
            <fieldset>
              <legend>{t('fieldOptions')}</legend>
              {(definition.options ?? []).map((option, optionIndex) => {
                const setOption = (patch: Partial<typeof option>) =>
                  update(index, {
                    options: definition.options?.map((item, position) =>
                      position === optionIndex ? { ...item, ...patch } : item,
                    ),
                  })
                return (
                  <div key={optionIndex}>
                    <Field
                      label={t('code')}
                      value={option.code}
                      onChange={(code) => setOption({ code })}
                      required
                    />
                    <Field
                      label={t('nameJa')}
                      value={option.names.ja}
                      onChange={(ja) =>
                        setOption({ names: { ...option.names, ja } })
                      }
                      required
                    />
                    <Field
                      label={t('nameEn')}
                      value={option.names.en}
                      onChange={(en) =>
                        setOption({ names: { ...option.names, en } })
                      }
                    />
                    <Button
                      variant="danger"
                      onClick={() =>
                        update(index, {
                          options: definition.options?.filter(
                            (_, position) => position !== optionIndex,
                          ),
                        })
                      }
                    >
                      {t('removeField')}
                    </Button>
                  </div>
                )
              })}
              <Button
                onClick={() =>
                  update(index, {
                    options: [
                      ...(definition.options ?? []),
                      { code: '', names: { ja: '', en: '' } },
                    ],
                  })
                }
              >
                {t('addField')}
              </Button>
            </fieldset>
          )}
        </fieldset>
      ))}
    </Card>
  )
}
