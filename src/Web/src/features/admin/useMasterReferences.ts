import { useQuery } from '@tanstack/react-query'
import {
  useApi,
  type ListFilters,
  type MasterKind,
  type ResourceMap,
  type ResourceName,
} from '../../shared/api'
export function useMasterReferences(kind: MasterKind) {
  const api = useApi()
  const collect = async <K extends ResourceName>(
    resource: K,
    conditions?: ListFilters['conditions'],
    signal?: AbortSignal,
  ) => {
    const items: ResourceMap[K][] = []
    let cursor: string | undefined
    do {
      const result = await api.list(resource, { cursor, conditions }, signal)
      items.push(...result.items)
      cursor = result.nextCursor ?? undefined
    } while (cursor)
    return items
  }
  const masters = useQuery({
    queryKey: ['workspace', 'admin-references', 'masters', kind],
    queryFn: ({ signal }) =>
      collect(
        'masters',
        [
          {
            field: 'kind',
            operator: 'eq',
            value:
              kind === 'approval'
                ? 'process-type'
                : kind === 'resource'
                  ? 'resource'
                  : 'template',
          },
        ],
        signal,
      ),
    enabled:
      kind === 'template' ||
      kind === 'generation-structure' ||
      kind === 'resource' ||
      kind === 'approval',
  })
  const resources = useQuery({
    queryKey: ['workspace', 'admin-references', 'resources'],
    queryFn: ({ signal }) => collect('resources', undefined, signal),
    enabled: kind === 'resource' || kind === 'calendar',
  })
  const projects = useQuery({
    queryKey: ['workspace', 'admin-references', 'projects'],
    queryFn: ({ signal }) => collect('projects', undefined, signal),
    enabled: kind === 'approval' || kind === 'resource',
  })
  const queries = [masters, resources, projects].filter(
    (query) => query.isEnabled,
  )
  return {
    masters: masters.data ?? [],
    resources: resources.data ?? [],
    projects: projects.data ?? [],
    isPending: queries.some((query) => query.isPending),
    error: queries.find((query) => query.isError)?.error ?? null,
    refetch: () => {
      queries.forEach((query) => {
        void query.refetch()
      })
    },
  }
}
