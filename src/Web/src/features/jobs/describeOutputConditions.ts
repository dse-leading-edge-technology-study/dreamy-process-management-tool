import type { TFunction } from 'i18next'
import type { ListFilters } from '../../shared/api'

export interface OutputConditionContext {
  projectNames: readonly string[]
  format: string
  scope?: 'template' | 'columns'
  columns?: readonly string[]
  t: TFunction
  formatDate: (value: string) => string
}
export function describeOutputConditions(
  filters: ListFilters | undefined,
  context: OutputConditionContext,
) {
  const { t, formatDate } = context
  const entries: { key: string; label: string; value: string }[] = []
  const add = (key: string, value: string | undefined) => {
    if (value) entries.push({ key, label: t(key), value })
  }
  add(
    'project',
    context.projectNames.length
      ? context.projectNames.join(', ')
      : t('unrecorded'),
  )
  add(
    'format',
    t(`formats.${context.format}`, { defaultValue: context.format }),
  )
  if (context.scope)
    add(
      'exportMode',
      t(context.scope === 'columns' ? 'selectedColumns' : 'templateColumns'),
    )
  if (context.scope === 'columns' && context.columns?.length)
    add(
      'columns',
      context.columns
        .map((field) => t(`fields.${field}`, { defaultValue: field }))
        .join(', '),
    )
  add('search', filters?.search)
  if (filters?.status)
    add(
      'status',
      t(`processStates.${filters.status}`, { defaultValue: filters.status }),
    )
  if (filters?.startDate) add('start', formatDate(filters.startDate))
  if (filters?.endDate) add('end', formatDate(filters.endDate))
  if (filters?.includeDeleted) add('includeDeleted', t('yes'))
  for (const [index, condition] of (filters?.conditions ?? []).entries()) {
    if (
      [
        'projectId',
        'projectIds',
        'cursor',
        'limit',
        'direction',
        'sort',
      ].includes(condition.field)
    )
      continue
    const value =
      condition.value === null
        ? t('unset')
        : typeof condition.value === 'boolean'
          ? t(condition.value ? 'yes' : 'no')
          : String(condition.value)
    entries.push({
      key: `condition-${index}`,
      label: t(`fields.${condition.field}`, { defaultValue: condition.field }),
      value: `${t(`operators.${condition.operator}`)}${condition.operator === 'empty' || condition.operator === 'notEmpty' ? '' : ` ${value}`}`,
    })
  }
  return entries
}
