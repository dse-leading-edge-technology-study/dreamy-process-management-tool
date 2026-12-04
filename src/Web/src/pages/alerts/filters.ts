import type { ListFilters, SearchCondition } from '../../shared/api'

function zoneOffset(instant: number, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(instant))
      .map((part) => [part.type, part.value]),
  )
  return (
    Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    ) - instant
  )
}

// Start of the given calendar day in the user's time zone, as epoch ms.
function startOfZonedDay(date: string, timeZone: string, days = 0) {
  const [year, month, day] = date.split('-').map(Number)
  const local = Date.UTC(year, month - 1, day + days)
  const first = local - zoneOffset(local, timeZone)
  return local - zoneOffset(first, timeZone)
}

export function alertFilters(
  params: URLSearchParams,
  cursor?: string,
  timeZone = 'Asia/Tokyo',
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
  const from = params.get('from')
  const to = params.get('to')
  if (from)
    conditions.push({
      field: 'occurredAt',
      operator: 'gte',
      value: new Date(startOfZonedDay(from, timeZone)).toISOString(),
    })
  if (to)
    conditions.push({
      field: 'occurredAt',
      operator: 'lte',
      value: new Date(startOfZonedDay(to, timeZone, 1) - 1).toISOString(),
    })
  return {
    projectId: params.get('projectId') || undefined,
    search: params.get('q') ?? '',
    status: params.get('status') || undefined,
    conditions,
    sort: 'updatedAt',
    direction: 'desc',
    cursor,
    limit: 100,
  }
}
