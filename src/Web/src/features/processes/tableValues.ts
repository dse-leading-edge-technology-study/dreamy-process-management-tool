import type { TFunction } from 'i18next'
import type {
  Locale,
  Process,
  ProcessMetadata,
  Resource,
} from '../../shared/api'
import type { useDisplayPreferences } from '../../shared/hooks'
import { processProgressText } from './progressText'

export function groupProcessRows(
  rows: Process[],
  groupBy: string,
  expandedIds: string[],
) {
  if (!groupBy || expandedIds.length) return
  const groups = new Map<string, Process[]>()
  for (const row of rows) {
    const group =
      groupBy === 'status'
        ? row.status
        : groupBy === 'typeCode'
          ? (row.typeCode ?? '')
          : row.assigneeIds.join(', ')
    const existing = groups.get(group)
    if (existing) existing.push(row)
    else groups.set(group, [row])
  }
  return groups
}

export interface ProcessTableDisplay {
  display: ReturnType<typeof useDisplayPreferences>
  t: TFunction
  locale: Locale
  metadata?: ProcessMetadata
  resources?: Resource[]
  pendingIds: ReadonlySet<string>
}

export function processColumnText(
  row: Process,
  key: string,
  { display, t, locale, metadata, resources, pendingIds }: ProcessTableDisplay,
): string {
  switch (key) {
    case 'code':
      return row.code
    case 'name':
      return row.name
    case 'status':
      return t(pendingIds.has(row.id) ? 'pending' : `statuses.${row.status}`)
    case 'progress':
      return processProgressText(row, display)
    case 'effort':
      return row.effort == null
        ? '—'
        : `${display.formatNumber(row.effort)} ${row.unit}`
    case 'startDate':
    case 'endDate':
    case 'dueDate':
    case 'actualStartDate':
    case 'actualEndDate':
      return row[key] ? display.formatDate(row[key]) : '—'
    case 'assignees':
      return (
        row.assigneeIds
          .map(
            (id) =>
              metadata?.assignees?.find((person) => person.id === id)?.names[
                locale
              ] ?? '—',
          )
          .join(', ') || '—'
      )
    case 'resource':
      return (
        row.resourceIds
          .map(
            (id) =>
              resources?.find((resource) => resource.id === id)?.names[
                locale
              ] ?? '—',
          )
          .join(', ') || '—'
      )
    case 'type':
      return (
        metadata?.processTypes.find((type) => type.id === row.typeCode)?.names[
          locale
        ] ?? '—'
      )
    case 'barColor':
      return row.barColor ?? String(row.attributes.barColor ?? '—')
    case 'plannedApportionedEffort':
      return row.plannedApportionedEffort == null
        ? '—'
        : `${display.formatNumber(row.plannedApportionedEffort)} ${row.unit}`
    case 'keyPlans':
      return (
        row.keyPlans
          ?.map(
            (plan) =>
              `${t(plan.source === 'generated' ? 'generatedKeyPlan' : 'manualKeyPlan')}: ${plan.names[locale] || plan.names.ja} (${display.formatDate(plan.startDate)} – ${display.formatDate(plan.endDate)})`,
          )
          .join(' · ') || '—'
      )
    default: {
      const id = key.replace('attributes.', '')
      const value = row.attributes[id]
      const definition = metadata?.attributes.find(
        (attribute) => attribute.id === id,
      )
      if (typeof value === 'boolean')
        return t(value ? 'booleanTrue' : 'booleanFalse')
      if (definition?.type === 'select' && typeof value === 'string') {
        const option = definition.options?.find(
          (option) => option.code === value,
        )
        return (
          option?.names[locale] ||
          option?.names.ja ||
          t('unavailableTarget', { ns: 'processDetail' })
        )
      }
      return value == null
        ? '—'
        : typeof value === 'number'
          ? display.formatNumber(value)
          : definition?.type === 'date' && typeof value === 'string'
            ? display.formatDate(value)
            : String(value)
    }
  }
}
