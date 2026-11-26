import type {
  Collection,
  ListFilters,
  ResourceMap,
  ResourceName,
  WorkspaceApi,
} from '../../shared/api'

export async function collectAll<K extends ResourceName>(
  api: WorkspaceApi,
  resource: K,
  filters: ListFilters = {},
  signal?: AbortSignal,
): Promise<Collection<ResourceMap[K]>> {
  const items: ResourceMap[K][] = []
  let cursor: string | null = null
  let calculatedAt = ''
  let total: number
  do {
    signal?.throwIfAborted()
    const page: Collection<ResourceMap[K]> = await api.list(
      resource,
      {
        ...filters,
        limit: filters.limit ?? 1000,
        ...(cursor ? { cursor } : {}),
      },
      signal,
    )
    calculatedAt ||= page.calculatedAt
    total = page.total
    items.push(...page.items)
    cursor = page.nextCursor
  } while (cursor)
  return { items, total, nextCursor: null, calculatedAt }
}
