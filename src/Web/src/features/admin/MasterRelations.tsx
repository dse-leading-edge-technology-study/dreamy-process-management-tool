import type {
  FieldDefinition,
  Master,
  MasterResourceRelation,
  TemplateChild,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { Button, Card, Field, SelectField, Toolbar } from '../../shared/ui'
type NamedField = Pick<FieldDefinition, 'id' | 'names'>
type NamedResource = {
  id: string
  name: string
  names: { ja: string; en?: string }
}

export function TemplateChildrenEditor({
  children,
  templates,
  sourceFields,
  disabled,
  disabledReason,
  onChange,
}: {
  children: TemplateChild[]
  templates: Master[]
  sourceFields: NamedField[]
  disabled: boolean
  disabledReason?: string
  onChange: (rows: TemplateChild[]) => void
}) {
  const { t, i18n } = useTranslation('admin')
  const unavailable = disabledReason ?? t('common:disabledReasons.permission')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const fields = (items: NamedField[]) =>
    items.map((field) => ({
      value: field.id,
      label: field.names[locale] || field.names.ja,
    }))
  const update = (id: string, patch: Partial<TemplateChild>) =>
    onChange(
      children.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    )
  const move = (index: number, offset: number) => {
    const next = [...children]
    ;[next[index], next[index + offset]] = [next[index + offset], next[index]]
    onChange(next)
  }
  return (
    <Card title={t('childRelationships')}>
      <fieldset disabled={disabled}>
        <legend>{t('childRelationships')}</legend>
        <Button
          disabled={disabled}
          disabledReason={unavailable}
          onClick={() =>
            onChange([
              ...children,
              {
                id: crypto.randomUUID(),
                templateId: '',
                relationship: 'child',
                sourceField: null,
                targetField: null,
                quantity: null,
              },
            ])
          }
        >
          {t('addChild')}
        </Button>
        {children.map((row, index) => {
          const child = templates.find(
            (template) => template.id === row.templateId,
          )
          const targetFields = [
            ...(child?.inputDefinitions ?? []),
            ...(child?.schema ?? []),
            ...(child?.definitions ?? []),
          ]
          const targets = targetFields.filter(
            (field, position) =>
              targetFields.findIndex((item) => item.id === field.id) ===
              position,
          )
          return (
            <fieldset key={row.id}>
              <legend>{t('relationshipRow', { index: index + 1 })}</legend>
              <SelectField
                native
                required
                label={t('childTemplate', { index: index + 1 })}
                value={row.templateId}
                options={[
                  { value: '', label: t('none') },
                  ...templates.map((template) => ({
                    value: template.id,
                    label: template.names[locale] || template.names.ja,
                  })),
                ]}
                onChange={(value) =>
                  update(row.id, { templateId: value, targetField: null })
                }
              />
              <SelectField
                native
                label={t('relationshipType', { index: index + 1 })}
                value={row.relationship}
                options={['child', 'reference'].map((value) => ({
                  value,
                  label: t(`relationshipTypes.${value}`),
                }))}
                onChange={(value) =>
                  update(row.id, {
                    relationship: value as TemplateChild['relationship'],
                  })
                }
              />
              <SelectField
                native
                label={t('sourceField', { index: index + 1 })}
                value={row.sourceField ?? ''}
                options={[
                  { value: '', label: t('none') },
                  ...fields(sourceFields),
                ]}
                onChange={(value) =>
                  update(row.id, { sourceField: value || null })
                }
              />
              <SelectField
                native
                label={t('targetField', { index: index + 1 })}
                value={row.targetField ?? ''}
                options={[{ value: '', label: t('none') }, ...fields(targets)]}
                onChange={(value) =>
                  update(row.id, { targetField: value || null })
                }
              />
              <Field
                type="number"
                step="any"
                label={t('childQuantity', { index: index + 1 })}
                value={row.quantity === null ? '' : String(row.quantity)}
                onChange={(value) =>
                  update(row.id, {
                    quantity: value === '' ? null : Number(value),
                  })
                }
              />
              <Toolbar>
                <Button
                  disabled={disabled || index === 0}
                  disabledReason={
                    disabled ? unavailable : t('common:disabledReasons.first')
                  }
                  onClick={() => move(index, -1)}
                >
                  {t('moveRelationshipUp', { index: index + 1 })}
                </Button>
                <Button
                  disabled={disabled || index === children.length - 1}
                  disabledReason={
                    disabled ? unavailable : t('common:disabledReasons.last')
                  }
                  onClick={() => move(index, 1)}
                >
                  {t('moveRelationshipDown', { index: index + 1 })}
                </Button>
                <Button
                  variant="danger"
                  disabled={disabled}
                  disabledReason={unavailable}
                  onClick={() =>
                    onChange(children.filter((item) => item.id !== row.id))
                  }
                >
                  {t('removeRelationship', { index: index + 1 })}
                </Button>
              </Toolbar>
            </fieldset>
          )
        })}
      </fieldset>
    </Card>
  )
}

export function ResourceRelationsEditor({
  relations,
  resources,
  users,
  disabled,
  disabledReason,
  onChange,
}: {
  relations: MasterResourceRelation[]
  resources: NamedResource[]
  users: { id: string; name: string }[]
  disabled: boolean
  disabledReason?: string
  onChange: (rows: MasterResourceRelation[]) => void
}) {
  const { t, i18n } = useTranslation('admin')
  const unavailable = disabledReason ?? t('common:disabledReasons.permission')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const update = (id: string, patch: Partial<MasterResourceRelation>) =>
    onChange(
      relations.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    )
  return (
    <Card title={t('resourceRelationships')}>
      <fieldset disabled={disabled}>
        <legend>{t('resourceRelationships')}</legend>
        <Button
          disabled={disabled}
          disabledReason={unavailable}
          onClick={() =>
            onChange([
              ...relations,
              {
                id: crypto.randomUUID(),
                kind: 'contains',
                targetResourceId: '',
                userId: null,
              },
            ])
          }
        >
          {t('addResourceRelationship')}
        </Button>
        {relations.map((row, index) => (
          <fieldset key={row.id}>
            <legend>{t('relationshipRow', { index: index + 1 })}</legend>
            <SelectField
              native
              required
              label={t('relationResource', { index: index + 1 })}
              value={row.targetResourceId}
              options={[
                { value: '', label: t('none') },
                ...resources.map((resource) => ({
                  value: resource.id,
                  label:
                    resource.names[locale] ||
                    resource.names.ja ||
                    resource.name,
                })),
              ]}
              onChange={(value) => update(row.id, { targetResourceId: value })}
            />
            <SelectField
              native
              label={t('membershipType', { index: index + 1 })}
              value={row.kind}
              options={['contains', 'member', 'concurrent'].map((value) => ({
                value,
                label: t(`membershipTypes.${value}`),
              }))}
              onChange={(value) =>
                update(row.id, {
                  kind: value as MasterResourceRelation['kind'],
                })
              }
            />
            <SelectField
              native
              label={t('memberUser', { index: index + 1 })}
              value={row.userId ?? ''}
              options={[
                { value: '', label: t('none') },
                ...users.map((user) => ({ value: user.id, label: user.name })),
              ]}
              onChange={(value) => update(row.id, { userId: value || null })}
            />
            <Button
              variant="danger"
              disabled={disabled}
              disabledReason={unavailable}
              onClick={() =>
                onChange(relations.filter((item) => item.id !== row.id))
              }
            >
              {t('removeResourceRelationship', { index: index + 1 })}
            </Button>
          </fieldset>
        ))}
      </fieldset>
    </Card>
  )
}
