import { describe, expect, it } from 'vitest'
import { alertFilters } from './filters'

describe('alert filtering', () => {
  it('keeps condition resolution distinct from send failure and applies all searchable fields', () => {
    const filters = alertFilters(
      new URLSearchParams({
        q: '工程',
        type: 'delay',
        status: 'resolved',
        notificationStatus: 'failed',
        condition: 'deadline',
        subject: '検査',
        processId: '001',
        recipient: 'user-01',
        from: '2026-11-01',
        to: '2026-11-26',
      }),
    )
    expect(filters.search).toBe('工程')
    expect(filters.status).toBe('resolved')
    expect(filters.conditions).toEqual(
      expect.arrayContaining([
        { field: 'type', operator: 'eq', value: 'delay' },
        { field: 'notificationStatus', operator: 'eq', value: 'failed' },
        { field: 'condition', operator: 'contains', value: 'deadline' },
        { field: 'subject', operator: 'contains', value: '検査' },
        { field: 'processId', operator: 'eq', value: '001' },
        { field: 'recipientIds', operator: 'contains', value: 'user-01' },
        { field: 'occurredAt', operator: 'gte', value: '2026-11-01T00:00:00Z' },
        {
          field: 'occurredAt',
          operator: 'lte',
          value: '2026-11-26T23:59:59.999Z',
        },
      ]),
    )
  })
  it('does not add empty filters and supports a stable page cursor', () => {
    expect(alertFilters(new URLSearchParams(), 'next')).toMatchObject({
      cursor: 'next',
      conditions: [],
      sort: 'updatedAt',
      direction: 'desc',
    })
  })
})
