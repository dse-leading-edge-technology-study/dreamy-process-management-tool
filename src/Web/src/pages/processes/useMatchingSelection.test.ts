import { expect, it, vi } from 'vitest'
import type { Collection, Process } from '../../shared/api'
import { matchingIds } from './useMatchingSelection'

const page = (
  ids: string[],
  nextCursor: string | null,
  total = 3,
): Collection<Process> => ({
  items: ids.map((id) => ({ id }) as Process),
  total,
  calculatedAt: '2026-12-01',
  nextCursor,
})
const first = page(['a'], 'second')
const second = page(['b'], 'last')
const last = page(['c'], null)
it('collects all unique rows in the same cursor chain before changing selection', async () => {
  const load = vi
    .fn()
    .mockResolvedValueOnce([first, second])
    .mockResolvedValueOnce([first, second, last])
  expect(
    await matchingIds([first], load, new AbortController().signal),
  ).toEqual(['a', 'b', 'c'])
  expect(load).toHaveBeenCalledTimes(2)
})
it('does not report a partial, duplicate or stale page as all selected', async () => {
  for (const pages of [
    [first],
    [first, page(['b'], 'second')],
    [first, page(['b'], null)],
    [first, page(['a', 'b'], null)],
    [first, page(['a', 'b', 'c'], null, 4)],
  ])
    await expect(
      matchingIds([first], async () => pages, new AbortController().signal),
    ).rejects.toThrow()
})
it('abandons a selection when filters or checked rows change during loading', async () => {
  const controller = new AbortController()
  const load = vi.fn(async () => {
    controller.abort()
    return [first, second]
  })
  await expect(
    matchingIds([first], load, controller.signal),
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(load).toHaveBeenCalledTimes(1)
})
