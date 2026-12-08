import { describe, expect, it } from 'vitest'
import type { Master } from '../../shared/api'
import {
  buildResourceTree,
  wouldCreateResourceCycle,
} from './resourceHierarchy'

function resource(
  id: string,
  parentId: string | null,
  resourceType = 'group',
): Master {
  return {
    id,
    version: 1,
    updatedAt: '2026-12-07T00:00:00Z',
    name: id,
    names: { ja: id, en: id },
    description: '',
    code: id,
    kind: 'resource',
    status: 'published',
    values: { parentId, resourceType },
    holidays: [],
    workingWeekdays: [],
    unit: null,
  }
}

describe('resource hierarchy', () => {
  it('builds an ordered tree and keeps roots at the top level', () => {
    const tree = buildResourceTree([
      resource('company', null, 'organization'),
      resource('group', 'company'),
      resource('machine', 'group', 'machine'),
    ])

    expect(tree.map((node) => node.master.id)).toEqual(['company'])
    expect(tree[0].children.map((node) => node.master.id)).toEqual(['group'])
    expect(tree[0].children[0].children.map((node) => node.master.id)).toEqual([
      'machine',
    ])
  })

  it('detects direct and descendant cycles before moving a resource', () => {
    const rows = [
      resource('company', null, 'organization'),
      resource('group', 'company'),
      resource('person', 'group', 'user'),
    ]

    expect(wouldCreateResourceCycle(rows, 'group', 'person')).toBe(true)
    expect(wouldCreateResourceCycle(rows, 'person', 'company')).toBe(false)
  })
})
