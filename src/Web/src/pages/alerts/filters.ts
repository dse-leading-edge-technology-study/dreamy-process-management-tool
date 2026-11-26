import type { ListFilters, SearchCondition } from '../../shared/api'

export function alertFilters(
  params: URLSearchParams,
  cursor?: string,
): ListFilters {
  const conditions: SearchCondition[] = []
  for (const [parameter, field, operator] of [
    ['type', 'type', 'eq'],
    ['notificationStatus', 'notificationStatus', 'eq'],
    ['condition', 'condition', 'contains'],
    ['subject', 'subject', 'contains'],
    ['processId', 'processId', 'eq'],
    ['recipient', 'recipientIds', 'contains'],
  ] as const) {
    const value = params.get(parameter)?.trim()
    if (value) conditions.push({ field, operator, value })
  }
  if (params.get('from'))
    conditions.push({
      field: 'occurredAt',
      operator: 'gte',
      value: `${params.get('from')}T00:00:00Z`,
    })
  if (params.get('to'))
    conditions.push({
      field: 'occurredAt',
      operator: 'lte',
      value: `${params.get('to')}T23:59:59.999Z`,
    })
  return {
    search: params.get('q') ?? '',
    status: params.get('status') || undefined,
    conditions,
    sort: 'updatedAt',
    direction: 'desc',
    cursor,
    limit: 100,
  }
}
