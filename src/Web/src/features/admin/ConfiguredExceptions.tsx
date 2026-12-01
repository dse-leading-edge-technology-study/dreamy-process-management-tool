import type { ConfiguredException, LocalizedName } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  Card,
  CheckboxField,
  Field,
  SelectField,
} from '../../shared/ui'
type Scope = { id: string; names: LocalizedName }
export function ConfiguredExceptionsEditor({
  exceptions,
  defaults,
  roles,
  projects,
  processTypes,
  disabled,
  disabledReason,
  onChange,
}: {
  exceptions: ConfiguredException[]
  defaults?: Pick<
    ConfiguredException,
    'operation' | 'enabled' | 'approvalRequired' | 'reasonRequired'
  >
  roles: { code: string; names: LocalizedName }[]
  projects: Scope[]
  processTypes: Scope[]
  disabled: boolean
  disabledReason?: string
  onChange: (rows: ConfiguredException[]) => void
}) {
  const { t, i18n } = useTranslation('admin')
  const unavailable = disabledReason ?? t('common:disabledReasons.permission')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const update = (index: number, patch: Partial<ConfiguredException>) =>
    onChange(
      exceptions.map((row, position) =>
        position === index ? { ...row, ...patch } : row,
      ),
    )
  const scope = (
    index: number,
    key: 'roleIds' | 'projectIds' | 'processTypeIds',
    items: Scope[],
  ) => (
    <fieldset>
      <legend>{t(`exceptionScopes.${key}`)}</legend>
      {items.map((item) => (
        <CheckboxField
          key={item.id}
          label={item.names[locale] || item.names.ja}
          checked={exceptions[index][key].includes(item.id)}
          onChange={(checked) =>
            update(index, {
              [key]: checked
                ? [...exceptions[index][key], item.id]
                : exceptions[index][key].filter((id) => id !== item.id),
            })
          }
        />
      ))}
    </fieldset>
  )
  return (
    <Card title={t('configuredExceptions')}>
      <fieldset disabled={disabled}>
        <legend>{t('configuredExceptions')}</legend>
        <Button
          disabled={disabled || !defaults}
          disabledReason={
            disabled ? unavailable : t('common:disabledReasons.loading')
          }
          onClick={() => {
            if (defaults)
              onChange([
                ...exceptions,
                {
                  ...defaults,
                  code: '',
                  names: { ja: '', en: '' },
                  roleIds: [],
                  projectIds: [],
                  processTypeIds: [],
                },
              ])
          }}
        >
          {t('addException')}
        </Button>
        {exceptions.map((row, index) => (
          <fieldset key={index}>
            <legend>{t('exceptionRow', { index: index + 1 })}</legend>
            <Field
              label={t('exceptionCode', { index: index + 1 })}
              required
              value={row.code}
              onChange={(code) => update(index, { code })}
            />
            <Field
              label={t('exceptionNameJa', { index: index + 1 })}
              required
              value={row.names.ja}
              onChange={(ja) => update(index, { names: { ...row.names, ja } })}
            />
            <Field
              label={t('exceptionNameEn', { index: index + 1 })}
              value={row.names.en ?? ''}
              onChange={(en) => update(index, { names: { ...row.names, en } })}
            />
            <SelectField
              native
              label={t('exceptionOperation', { index: index + 1 })}
              value={row.operation}
              options={[
                'actual-release',
                'fixed-release',
                'draft-promotion',
              ].map((value) => ({
                value,
                label: t(`exceptionOperations.${value}`),
              }))}
              onChange={(value) =>
                update(index, {
                  operation: value as ConfiguredException['operation'],
                })
              }
            />
            <CheckboxField
              label={t('exceptionEnabled', { index: index + 1 })}
              checked={row.enabled}
              onChange={(enabled) => update(index, { enabled })}
            />
            <CheckboxField
              label={t('exceptionApproval', { index: index + 1 })}
              checked={row.approvalRequired}
              onChange={(approvalRequired) =>
                update(index, { approvalRequired })
              }
            />
            <CheckboxField
              label={t('exceptionReason', { index: index + 1 })}
              checked={row.reasonRequired}
              onChange={(reasonRequired) => update(index, { reasonRequired })}
            />
            {scope(
              index,
              'roleIds',
              roles.map((role) => ({ id: role.code, names: role.names })),
            )}
            {scope(index, 'projectIds', projects)}
            {scope(index, 'processTypeIds', processTypes)}
            <Button
              variant="danger"
              disabled={disabled}
              disabledReason={unavailable}
              onClick={() =>
                onChange(exceptions.filter((_, position) => position !== index))
              }
            >
              {t('removeException', { index: index + 1 })}
            </Button>
          </fieldset>
        ))}
      </fieldset>
    </Card>
  )
}
