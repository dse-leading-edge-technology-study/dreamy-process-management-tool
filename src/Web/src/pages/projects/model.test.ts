import { describe, expect, it } from 'vitest'
import type { FieldDefinition, Project } from '../../shared/api/types'
import { filterProjects, retainAuthorizedSelection } from './model'

const projects = [
  {
    id: 'a',
    code: 'PJ-01',
    name: 'Alpha',
    names: { ja: 'アルファ', en: 'Alpha' },
    status: 'active',
  },
  {
    id: 'b',
    code: 'PJ-02',
    name: 'Beta',
    names: { ja: 'ベータ', en: 'Beta' },
    status: 'ordered',
  },
] as Project[]

describe('project search and selection', () => {
  it('matches localized names and code with combined status filters', () => {
    expect(
      filterProjects(projects, '  alpha ', 'active').map((item) => item.id),
    ).toEqual(['a'])
    expect(filterProjects(projects, 'PJ-02', 'active')).toEqual([])
    expect(
      filterProjects(projects, 'ベータ', '').map((item) => item.id),
    ).toEqual(['b'])
  })
  it('retains hidden selected rows but removes revoked project ids', () => {
    expect(retainAuthorizedSelection(['b', 'a', 'revoked'], projects)).toEqual([
      'b',
      'a',
    ])
    expect(retainAuthorizedSelection(['b', 'a'], projects.slice(1))).toEqual([
      'b',
    ])
  })
})

describe('project attribute filters', () => {
  const definitions: FieldDefinition[] = [
    {
      id: 'model',
      names: { ja: '機種', en: 'Model' },
      type: 'text',
      required: false,
      editable: true,
      searchable: true,
      defaultValue: null,
    },
    {
      id: 'units',
      names: { ja: '台数', en: 'Units' },
      type: 'number',
      required: false,
      editable: true,
      searchable: true,
      defaultValue: null,
    },
  ]
  const rows = [
    { ...projects[0], attributes: { model: 'ＭＸ-200', units: 3 } },
    { ...projects[1], attributes: { model: 'LX-100', units: 30 } },
  ] as Project[]
  it('combines normalized text and exact number conditions', () => {
    const ids = (conditions: Record<string, string>) =>
      filterProjects(rows, '', '', conditions, definitions).map(
        (item) => item.id,
      )
    expect(ids({ model: 'mx' })).toEqual(['a'])
    expect(ids({ units: '3' })).toEqual(['a'])
    expect(ids({ model: 'x', units: '30' })).toEqual(['b'])
    expect(ids({})).toEqual(['a', 'b'])
  })
})
