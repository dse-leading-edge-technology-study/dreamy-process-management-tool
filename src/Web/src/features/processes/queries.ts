import { useQuery } from '@tanstack/react-query'
import { useApi, type ListFilters } from '../../shared/api'

export function useProcessOptions<
  K extends 'processes' | 'resources' | 'versions',
>(resource: K, filters: ListFilters = {}, enabled = true) {
  const api = useApi()
  return useQuery({
    queryKey: ['workspace', resource, 'options', filters],
    enabled,
    queryFn: async ({ signal }) => {
      let page = await api.list(resource, { ...filters, limit: 200 }, signal)
      const items = [...page.items]
      while (page.nextCursor) {
        page = await api.list(
          resource,
          { ...filters, limit: 200, cursor: page.nextCursor },
          signal,
        )
        items.push(...page.items)
      }
      return { ...page, items }
    },
  })
}

export function useProcessDetail(
  projectId: string,
  processId: string | undefined,
) {
  const api = useApi()
  return useQuery({
    queryKey: ['workspace', 'processes', processId, 'detail'],
    enabled: Boolean(processId),
    queryFn: async ({ signal }) => {
      const collection = await api.list(
        'processes',
        {
          projectId,
          includeDeleted: true,
          conditions: [{ field: 'id', operator: 'eq', value: processId! }],
        },
        signal,
      )
      const process = collection.items.find((row) => row.id === processId)
      if (!process) return api.get('processes', processId!, signal)
      return process
    },
  })
}
