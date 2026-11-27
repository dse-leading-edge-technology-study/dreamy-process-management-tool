import { describe, expect, it } from 'vitest'
import type { Project } from '../../shared/api/types'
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
