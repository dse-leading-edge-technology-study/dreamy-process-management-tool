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
        projectId: 'project-2',
      }),
    )
    expect(filters.projectId).toBe('project-2')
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
        {
          field: 'occurredAt',
          operator: 'gte',
          value: '2026-10-31T15:00:00.000Z',
        },
        {
          field: 'occurredAt',
          operator: 'lte',
          value: '2026-11-26T14:59:59.999Z',
        },
      ]),
    )
  })
  it('uses the user time zone for date bounds in the stored timestamp format', () => {
    const { conditions } = alertFilters(
      new URLSearchParams({ from: '2026-11-22', to: '2026-11-22' }),
      undefined,
      'America/New_York',
    )
    expect(conditions).toEqual([
      {
        field: 'occurredAt',
        operator: 'gte',
        value: '2026-11-22T05:00:00.000Z',
      },
      {
        field: 'occurredAt',
        operator: 'lte',
        value: '2026-11-23T04:59:59.999Z',
      },
    ])
    expect('2026-11-22T05:00:00.000Z' >= String(conditions?.[0].value)).toBe(
      true,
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
