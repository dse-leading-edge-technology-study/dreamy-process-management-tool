import { describe, expect, it, vi } from 'vitest'
import type { WorkspaceApi } from '../../shared/api'
import { collectAll } from './collectAll'
describe('authorized paginated file inputs', () => {
  it('drains every cursor while preserving filters and first-page output time', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce({
        items: [{ id: '001' }],
        total: 2,
        nextCursor: 'next',
        calculatedAt: 'first',
      })
      .mockResolvedValueOnce({
        items: [{ id: '002' }],
        total: 2,
        nextCursor: null,
        calculatedAt: 'second',
      })
    const result = await collectAll(
      { list } as unknown as WorkspaceApi,
      'processes',
      { projectId: 'p', search: 'test' },
    )
    expect(result.items.map((row) => row.id)).toEqual(['001', '002'])
    expect(result.calculatedAt).toBe('first')
    expect(list).toHaveBeenLastCalledWith(
      'processes',
      { projectId: 'p', search: 'test', limit: 1000, cursor: 'next' },
      undefined,
    )
  })
})
