import { describe, expect, it } from 'vitest'
import type { Activity, Process } from '../../shared/api/types'
import {
  activityDestination,
  filterActivities,
  filterMyProcesses,
  processWarnings,
  toDateOnly,
} from './model'

const activities = [
  {
    id: '1',
    userId: 'me',
    projectId: 'p',
    resource: 'processes',
    entityId: 'x',
    kind: 'draft',
  },
  {
    id: '2',
    userId: 'me',
    projectId: 'p',
    resource: 'projects',
    entityId: 'p',
    kind: 'edited',
  },
  {
    id: '3',
    userId: 'other',
    projectId: 'p',
    resource: 'projects',
    entityId: 'p',
    kind: 'viewed',
  },
  {
    id: '4',
    userId: 'me',
    projectId: 'revoked',
    resource: 'projects',
    entityId: 'revoked',
    kind: 'draft',
  },
] as Activity[]

describe('personal activity tabs', () => {
  it('separates drafts from saved edits and hides unauthorized and other-user history', () => {
    expect(
      filterActivities(activities, 'draft', 'me', ['p']).map((item) => item.id),
    ).toEqual(['1'])
    expect(
      filterActivities(activities, 'edited', 'me', ['p']).map(
        (item) => item.id,
      ),
    ).toEqual(['2'])
    expect(filterActivities(activities, 'viewed', 'me', ['p'])).toEqual([])
  })
  it('opens drafts in edit mode and project history in its summary', () => {
    expect(activityDestination(activities[0])).toEqual(
      '/projects/p/processes/x?edit=1&draft=1',
    )
    expect(activityDestination(activities[1])).toEqual('/projects/p')
  })
  it.each([
    ['wbs', '/projects/p/wbs?selected=x&edit=1&draft=1'],
    ['versions', '/projects/p/versions?selected=x'],
    ['resources', '/capacity?projectId=p&selected=x'],
    ['alerts', '/alerts?projectId=p&selected=x'],
    ['changes', '/approvals?selected=x'],
    ['jobs', '/jobs?selected=x'],
    ['integrations', '/admin/integrations?selected=x'],
    ['masters', '/admin?selected=x'],
    ['activities', '/my-work?selected=x'],
  ] as const)(
    'opens %s history at its entity destination',
    (resource, expected) => {
      expect(activityDestination({ ...activities[0], resource })).toBe(expected)
    },
  )
})

describe('my processes', () => {
  const process = (
    id: string,
    startDate: string,
    endDate: string,
    extra: Partial<Process> = {},
  ) =>
    ({
      id,
      code: id,
      projectId: 'p',
      assigneeIds: ['me'],
      status: 'in-progress',
      startDate,
      endDate,
      ...extra,
    }) as Process
  const rows = [
    process('late', '2026-11-20', '2026-12-01'),
    process('today', '2026-12-02', '2026-12-02'),
    process('week', '2026-12-04', '2026-12-05'),
    process('next', '2026-12-08', '2026-12-09'),
    process('done', '2026-11-01', '2026-11-02', { status: 'completed' }),
    process('other', '2026-12-02', '2026-12-02', { assigneeIds: ['you'] }),
    process('hidden', '2026-12-02', '2026-12-02', { projectId: 'q' }),
  ]
  const ids = (filter: Parameters<typeof filterMyProcesses>[3]) =>
    filterMyProcesses(rows, 'me', ['p'], filter, '2026-12-02').map(
      (item) => item.id,
    )
  it('sorts own open processes by due date and applies the filters', () => {
    expect(ids('all')).toEqual(['late', 'today', 'week', 'next'])
    expect(ids('today')).toEqual(['today'])
    expect(ids('week')).toEqual(['late', 'today', 'week'])
    expect(ids('overdue')).toEqual(['late'])
  })
  it('warns about overdue and blocked processes only while open', () => {
    expect(processWarnings(rows[0], '2026-12-02')).toEqual(['overdue'])
    expect(
      processWarnings(
        process('b', '', '2026-12-02', { status: 'blocked' }),
        '2026-12-02',
      ),
    ).toEqual(['blocked'])
    expect(processWarnings(rows[4], '2026-12-02')).toEqual([])
  })
  it('computes the calendar day in the preferred time zone', () => {
    const instant = new Date('2026-12-01T16:00:00Z')
    expect(toDateOnly(instant, 'Asia/Tokyo')).toBe('2026-12-02')
    expect(toDateOnly(instant, 'America/Los_Angeles')).toBe('2026-12-01')
  })
})
