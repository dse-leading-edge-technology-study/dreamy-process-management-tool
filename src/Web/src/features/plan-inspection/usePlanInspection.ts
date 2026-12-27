import { useQuery } from '@tanstack/react-query'
import { useApi } from '../../shared/api'

export function usePlanInspection(
  projectId?: string,
  sourceVersionId?: string,
) {
  const api = useApi()
  return useQuery({
    queryKey: ['workspace', 'plan-inspection', projectId, sourceVersionId],
    queryFn: ({ signal }) =>
      api.inspectPlan(projectId!, sourceVersionId, signal),
    enabled: Boolean(projectId),
    refetchOnMount: 'always',
    retry: false,
  })
}
