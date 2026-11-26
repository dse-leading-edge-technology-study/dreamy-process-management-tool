import { describe, expect, it } from 'vitest'
import type { Activity } from '../../shared/api/types'
import { activityDestination, filterActivities } from './model'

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
    ['resources', '/projects/p/capacity?selected=x'],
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
