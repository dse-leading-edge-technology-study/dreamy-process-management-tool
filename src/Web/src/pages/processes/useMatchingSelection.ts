import { useLayoutEffect, useRef, useState } from 'react'
import { hashKey } from '@tanstack/react-query'
import type { Collection, ListFilters, Process } from '../../shared/api'

type Page = Collection<Process>

// Load through the existing infinite query so the checkboxes and the change
// preview are based on the same rows. Never apply an incomplete result.
export async function matchingIds(
  initial: Page[],
  next: () => Promise<Page[]>,
  signal: AbortSignal,
) {
  let pages = initial
  const total = pages[0].total
  const seen = new Set<string>()
  while (pages.at(-1)?.nextCursor) {
    const cursor = pages.at(-1)!.nextCursor!
    if (seen.has(cursor)) throw new Error('repeated-cursor')
    seen.add(cursor)
    const previous = pages.length
    pages = await next()
    signal.throwIfAborted()
    if (pages.length <= previous || pages.at(-1)?.total !== total)
      throw new Error('results-changed')
  }
  const ids = new Set(pages.flatMap((page) => page.items.map((row) => row.id)))
  if (ids.size !== total || pages.some((page) => page.total !== total))
    throw new Error('results-changed')
  return [...ids]
}

export function useMatchingSelection(
  filters: ListFilters,
  selectedIds: string[],
) {
  const scope = hashKey([filters, selectedIds])
  const active = useRef<AbortController | null>(null)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string>()
  useLayoutEffect(() => () => active.current?.abort(), [scope])
  async function selectAll(
    pages: Page[],
    next: () => Promise<Page[]>,
    select: (ids: string[]) => void,
  ) {
    if (!pages.length || pending) return
    const request = new AbortController()
    active.current = request
    setPending(true)
    setFailure(undefined)
    try {
      const ids = await matchingIds(pages, next, request.signal)
      if (!request.signal.aborted) select(ids)
    } catch {
      if (!request.signal.aborted) setFailure(scope)
    } finally {
      active.current = null
      setPending(false)
    }
  }
  return { selectAll, pending, failed: failure === scope }
}
