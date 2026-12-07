import { describe, expect, it } from 'vitest'
import type { Process, Project } from '../../shared/api'
import { filterCrossProcesses } from './model'

const projects = [
  { id: 'p1', status: 'active' },
  { id: 'p2', status: 'completed' },
] as Project[]
const processes = [
  {
    id: 'a',
    projectId: 'p1',
    typeId: 'WORK',
    startDate: '2026-01-01',
    endDate: '2026-01-10',
  },
  {
    id: 'b',
    projectId: 'p2',
    typeId: 'WORK',
    startDate: '2026-01-10',
    endDate: '2026-01-20',
  },
  {
    id: 'c',
    projectId: 'p1',
    typeId: 'OTHER',
    startDate: '2026-01-05',
    endDate: '2026-01-06',
  },
  {
    id: 'd',
    projectId: 'unknown',
    typeId: 'WORK',
    startDate: '2026-01-05',
    endDate: '2026-01-06',
  },
] as Process[]

describe('cross-project process filtering', () => {
  it('uses the edited typeCode rather than a stale typeId', () => {
    const changed = { ...processes[0], typeId: 'OTHER', typeCode: 'WORK' }
    expect(
      filterCrossProcesses([changed], projects, 'WORK', '', '', ''),
    ).toEqual([changed])
    expect(
      filterCrossProcesses([changed], projects, 'OTHER', '', '', ''),
    ).toEqual([])
  })

  it('requires a type and excludes other types and inaccessible projects', () => {
    expect(filterCrossProcesses(processes, projects, '', '', '', '')).toEqual(
      [],
    )
    expect(
      filterCrossProcesses(processes, projects, 'WORK', '', '', '').map(
        (p) => p.id,
      ),
    ).toEqual(['a', 'b'])
  })

  it('filters by project status and inclusive overlapping period', () => {
    expect(
      filterCrossProcesses(
        processes,
        projects,
        'WORK',
        'completed',
        '2026-01-10',
        '2026-01-10',
      ).map((p) => p.id),
    ).toEqual(['b'])
    expect(
      filterCrossProcesses(
        processes,
        projects,
        'WORK',
        '',
        '2026-01-11',
        '',
      ).map((p) => p.id),
    ).toEqual(['b'])
    expect(
      filterCrossProcesses(processes, projects, 'WORK', '', '', '2025-12-31'),
    ).toEqual([])
  })
})
