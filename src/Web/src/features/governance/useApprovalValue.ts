import { useQueries } from '@tanstack/react-query'
import { useApi, type Change, type User } from '../../shared/api'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import { collectAll } from '../jobs/collectAll'
import type { ApprovalRow } from './approvalRows'
import { formatValue } from './format'

type Lookup =
  'resources' | 'masters' | 'processes' | 'projects' | 'wbs' | 'versions'
function lookup(
  field: string,
  resource: ApprovalRow['resource'],
): Lookup | undefined {
  switch (field) {
    case 'userId':
    case 'userIds':
    case 'memberIds':
    case 'assigneeIds':
    case 'responsibleId':
    case 'ownerId':
    case 'delegateId':
    case 'approverId':
    case 'approverIds':
    case 'targetResourceId':
    case 'resourceId':
    case 'resourceIds':
      return 'resources'
    case 'templateId':
    case 'calendarId':
    case 'typeId':
    case 'processTypeIds':
      return 'masters'
    case 'projectId':
    case 'projectIds':
      return 'projects'
    case 'wbsId':
      return 'wbs'
    case 'versionId':
    case 'targetVersionId':
      return 'versions'
    case 'parentId':
      return resource === 'resources' || resource === 'masters'
        ? 'resources'
        : resource === 'wbs'
          ? 'wbs'
          : 'processes'
    case 'dependencies':
    case 'processId':
    case 'targetProcessId':
    case 'processIds':
      return 'processes'
  }
}

function visit(
  value: unknown,
  key: string,
  fn: (key: string, value: string) => void,
) {
  if (Array.isArray(value)) value.forEach((item) => visit(item, key, fn))
  else if (value && typeof value === 'object')
    for (const [field, item] of Object.entries(value)) visit(item, field, fn)
  else if (typeof value === 'string' && value) fn(key, value)
}

// Fetch only references actually present in the comparison. A missing or
// inaccessible record must never turn into a raw identifier in an approval.
export function useApprovalValue(
  proposal: Change,
  rows: ApprovalRow[],
  user: User | null | undefined,
) {
  const { t } = useTranslation('approvals')
  const display = useDisplayPreferences()
  const api = useApi()
  const locale = display.language === 'en' ? 'en' : 'ja'
  const names = new Map<string, string>()
  if (user) names.set('resources:' + user.id, user.name)
  for (const row of rows)
    if (row.entityName)
      names.set(row.resource + ':' + row.entityId, row.entityName)
  const keys = new Map<Lookup, Set<string>>()
  const resolving = proposal.kind === 'generation' || proposal.kind === 'master'
  if (resolving)
    for (const row of rows) {
      visit(
        [row.before, row.after],
        row.field.split('.').at(-1)!,
        (key, id) => {
          const group = lookup(key, row.resource)
          if (!group || names.has(group + ':' + id)) return
          const ids = keys.get(group) ?? new Set<string>()
          ids.add(id)
          keys.set(group, ids)
        },
      )
    }
  const queries = useQueries({
    queries: Array.from(keys, ([resource, ids]) => {
      const values = [...ids].sort()
      return {
        queryKey: ['workspace', resource, 'approval-references', values],
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          collectAll(
            api,
            resource,
            {
              conjunction: 'or',
              conditions: values.map((value) => ({
                field: 'id',
                operator: 'eq',
                value,
              })),
            },
            signal,
          ),
      }
    }),
  })
  const pending = new Set<Lookup>()
  Array.from(keys.keys()).forEach((resource, index) => {
    const query = queries[index]
    if (query.isPending) pending.add(resource)
    for (const row of query.data?.items ?? []) {
      const name = row.names[locale] || row.names.ja || row.name
      names.set(resource + ':' + row.id, name)
    }
  })
  function value(row: ApprovalRow, key: string, entry: unknown): string {
    if (entry == null || entry === '') return t('unset')
    if (row.field === 'calendarDetails.importHolidays')
      return t(entry ? 'admin:days.include' : 'admin:days.skip')
    if (typeof entry === 'boolean') return t(entry ? 'yes' : 'no')
    if (Array.isArray(entry))
      return (
        entry
          .map((item) => value(row, key, item))
          .join(locale === 'ja' ? '、' : ', ') || t('unset')
      )
    if (typeof entry === 'object') {
      const fields = Object.entries(entry)
      const localized = fields.find(([key]) => key === locale)?.[1]
      if (
        typeof localized === 'string' &&
        fields.every(([key]) => key === 'ja' || key === 'en')
      )
        return localized
      return (
        fields
          .filter(
            ([field, part]) => field !== 'id' && part != null && part !== '',
          )
          .map(
            ([field, part]) =>
              t('fields.' + field, { defaultValue: t('field') }) +
              ' ' +
              value(row, field, part),
          )
          .join(' / ') || t('unset')
      )
    }
    if (typeof entry === 'string') {
      if (key === 'status')
        return t('statusValues.' + entry, { defaultValue: entry })
      if (key === 'source')
        return t('sources.' + entry, { defaultValue: entry })
      const group = resolving && lookup(key, row.resource)
      if (group)
        return (
          names.get(group + ':' + entry) ??
          (pending.has(group) ? t('loading') : t('unnamed'))
        )
      if (resolving && /Ids?$/.test(key)) return t('unnamed')
    }
    return formatValue(entry, t('unset'), locale, display.preferences)
  }
  return (row: ApprovalRow, side: 'before' | 'after') => {
    const entry = row[side]
    const unit = side === 'before' ? row.beforeUnit : row.afterUnit
    const formatted = value(row, row.field.split('.').at(-1)!, entry)
    return unit && typeof entry === 'number'
      ? formatted + ' ' + unit
      : formatted
  }
}
