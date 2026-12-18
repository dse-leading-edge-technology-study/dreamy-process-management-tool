import { describe, expect, it } from 'vitest'
import type { Master } from '../api'
import {
  buildResourceTree,
  resourceOptions,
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

    expect(tree.map((node) => node.resource.id)).toEqual(['company'])
    expect(tree[0].children.map((node) => node.resource.id)).toEqual(['group'])
    expect(
      tree[0].children[0].children.map((node) => node.resource.id),
    ).toEqual(['machine'])
  })

  it('keeps tree order and distinguishes duplicate paths without exposing missing parents', () => {
    const person = (id: string, parent: string) => ({
      ...resource(id, parent, 'user'),
      names: { ja: '佐藤', en: 'Sato' },
      code: 'STAFF-' + id,
    })
    const options = resourceOptions([
      person('1', 'B'),
      resource('A', null),
      person('2', 'A'),
      resource('B', null),
      person('3', 'B'),
      person('4', 'hidden'),
    ])
    expect(options.map((item) => item.code)).toEqual([
      'A',
      '2',
      'B',
      '1',
      '3',
      '4',
    ])
    expect(options.map((item) => item.names.ja)).toEqual([
      'A',
      'A › 佐藤',
      'B',
      'B › 佐藤 (STAFF-1)',
      'B › 佐藤 (STAFF-3)',
      '佐藤',
    ])
    expect(options[3].names.en).toBe('B › Sato (STAFF-1)')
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
