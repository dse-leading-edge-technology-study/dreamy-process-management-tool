import { describe, expect, it } from 'vitest'
import {
  summarizeGroup,
  initialWorkspace,
  workspaceReducer,
  shiftDate,
  hasHierarchy,
  getVisibleTree,
  getProcessDepths,
  validateDates,
  readSearchFilters,
  writeSearchFilters,
  resolveBarColor,
} from './workspace'

describe('process workspace state', () => {
  it('retains selection, applied search, period and scroll through every mode', () => {
    let state = initialWorkspace('list', '2026-11-01', '2026-12-01')
    state = workspaceReducer(state, { type: 'select', ids: ['process-1'] })
    state = workspaceReducer(state, {
      type: 'apply',
      filters: { search: 'engineering' },
    })
    state = workspaceReducer(state, {
      type: 'scroll',
      pane: 'list',
      left: 82,
      top: 340,
    })
    for (const mode of ['horizontal', 'vertical', 'gantt', 'list'] as const) {
      state = workspaceReducer(state, { type: 'mode', mode })
      expect(state.selectedIds).toEqual(['process-1'])
      expect(state.filters.search).toBe('engineering')
      expect(state.startDate).toBe('2026-11-01')
      expect(state.scroll.list).toEqual({ left: 82, top: 340 })
    }
  })

  it('round-trips applied filters without clobbering project, mode or period', () => {
    const original = new URLSearchParams(
      'projects=p1,p2&mode=vertical&from=2026-11-01&status=old',
    )
    const filters = {
      search: '作業 2-1 & 検査',
      status: 'in-progress',
      assigneeId: 'person-1',
      conjunction: 'or' as const,
      conditions: [{ field: 'progress', operator: 'gte' as const, value: 42 }],
    }
    const applied = writeSearchFilters(original, filters)
    expect(original.get('status')).toBe('old')
    expect(readSearchFilters(applied)).toEqual(filters)
    const cleared = writeSearchFilters(applied, {})
    for (const key of ['projects', 'mode', 'from'])
      expect(cleared.get(key)).toBe(original.get(key))
    for (const key of ['status', 'assigneeId', 'conditions', 'q'])
      expect(cleared.has(key)).toBe(false)
  })

  it('does not apply conditions while editing or closing a drawer', () => {
    const state = initialWorkspace('gantt', '2026-11-01', '2026-12-01')
    expect(
      workspaceReducer(state, { type: 'drawer', open: true }).filters,
    ).toEqual({})
    expect(
      workspaceReducer(state, { type: 'drawer', open: false }).filters,
    ).toEqual({})
  })

  it('keeps children hidden under collapsed ancestors and preserves hierarchy', () => {
    const rows = [
      { id: 'child', parentId: 'parent', projectId: 'p', order: 1 },
      { id: 'parent', parentId: null, projectId: 'p', order: 0 },
      { id: 'grandchild', parentId: 'child', projectId: 'p', order: 0 },
    ]
    expect(getVisibleTree(rows, []).map((row) => row.id)).toEqual(['parent'])
    expect(getVisibleTree(rows, ['parent']).map((row) => row.id)).toEqual([
      'parent',
      'child',
    ])
    expect(
      getVisibleTree(rows, ['parent', 'child']).map((row) => row.id),
    ).toEqual(['parent', 'child', 'grandchild'])
  })

  it('retains row overrides when changing modes, expanding a parent and loading another page', () => {
    const rows = [
      { id: 'a', parentId: null, projectId: 'p', order: 0 },
      { id: 'b', parentId: 'a', projectId: 'p', order: 1 },
      { id: 'c', parentId: 'b', projectId: 'p', order: 1 },
      { id: 'd', parentId: null, projectId: 'p', order: 1 },
      { id: 'e', parentId: 'd', projectId: 'p', order: 1 },
    ]
    let state = initialWorkspace('gantt', '', '')
    const shown = (count = rows.length) =>
      getVisibleTree(
        rows.slice(0, count),
        state.expandedIds,
        state.hierarchy,
      ).map((row) => row.id)
    const toggle = (id: string, depth: number) => {
      state = workspaceReducer(state, { type: 'toggleRow', id, depth })
    }
    toggle('a', 0)
    expect(shown(3)).toEqual(['a'])
    expect(shown()).toEqual(['a', 'd', 'e'])
    toggle('a', 0)
    expect(hasHierarchy(state)).toBe(false)
    state = workspaceReducer(state, {
      type: 'expand',
      ids: [],
      hierarchy: { levels: 2, collapsedIds: [] },
    })
    expect(shown()).toEqual(['a', 'b', 'd', 'e'])
    toggle('b', 1)
    toggle('a', 0)
    state = workspaceReducer(state, { type: 'mode', mode: 'list' })
    expect(shown()).toEqual(['a', 'd', 'e'])
    toggle('a', 0)
    expect(shown()).toEqual(['a', 'b', 'c', 'd', 'e'])
    toggle('b', 1)
    expect(shown()).toEqual(['a', 'b', 'd', 'e'])
    state = workspaceReducer(state, { type: 'expand', ids: ['a'] })
    toggle('a', 0)
    expect(shown()).toEqual(['a', 'd'])
    expect(hasHierarchy(state)).toBe(true)
  })

  it('uses date-only arithmetic across month and daylight saving boundaries', () => {
    expect(shiftDate('2026-03-29', 1)).toBe('2026-03-30')
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('rejects reversed dates without assigning a fabricated date to empty dates', () => {
    expect(validateDates('2026-12-01', '2026-11-01')).toBe(false)
    expect(validateDates('', '')).toBe(true)
    expect(validateDates('2026-11-01', '2026-12-01')).toBe(true)
  })

  it('restores typed URL conditions and rejects malformed condition values', () => {
    const params = new URLSearchParams({
      q: 'drawing',
      join: 'or',
      conditions: JSON.stringify([
        { field: 'progress', operator: 'gte', value: 50 },
        { field: 'attributes.flag', operator: 'eq', value: false },
        { field: 'name', operator: 'contains', value: { unsafe: true } },
      ]),
    })
    expect(readSearchFilters(params)).toEqual({
      search: 'drawing',
      conjunction: 'or',
      conditions: [
        { field: 'progress', operator: 'gte', value: 50 },
        { field: 'attributes.flag', operator: 'eq', value: false },
      ],
    })
  })

  it('prioritizes warnings over row, condition and type colors without losing row preference', () => {
    const colors = { row: 'row', condition: 'condition', type: 'type' }
    expect(resolveBarColor({ ...colors, warning: 'warning' })).toBe('warning')
    expect(resolveBarColor(colors)).toBe('row')
    expect(resolveBarColor({ ...colors, row: null })).toBe('condition')
    expect(resolveBarColor({ type: 'type' })).toBe('type')
  })
})

describe('process depths', () => {
  it('indents each generation of loaded rows one level deeper', () => {
    const depths = getProcessDepths([
      { id: 'grandchild', parentId: 'child' },
      { id: 'child', parentId: 'parent' },
      { id: 'parent', parentId: null },
      { id: 'sibling', parentId: 'parent' },
      { id: 'orphan', parentId: 'not-loaded' },
      { id: 'loop-a', parentId: 'loop-b' },
      { id: 'loop-b', parentId: 'loop-a' },
    ])
    expect(Object.fromEntries(depths)).toEqual({
      parent: 0,
      child: 1,
      sibling: 1,
      grandchild: 2,
      orphan: 0,
      'loop-a': 1,
      'loop-b': 0,
    })
  })
})

describe('group heading aggregates', () => {
  it('uses leaf rows only so parents and their children are not double counted', () => {
    const summary = summarizeGroup([
      { progress: 0, effort: 30, unit: 'h', aggregated: true },
      { progress: 0, effort: null, unit: 'h', aggregated: true },
      { progress: 100, effort: 10, unit: 'h' },
      { progress: 50, effort: 20, unit: 'h' },
      { progress: 0, effort: null, unit: 'd' },
    ])
    expect(summary.progress).toBe(50)
    expect([...summary.effort]).toEqual([
      ['h', 30],
      ['d', 0],
    ])
  })
  it('leaves progress unset when a group contains only parents', () => {
    expect(
      summarizeGroup([{ progress: 0, effort: 8, unit: 'h', aggregated: true }]),
    ).toEqual({ progress: null, effort: new Map() })
  })
})
