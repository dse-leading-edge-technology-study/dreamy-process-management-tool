import { useQuery } from '@tanstack/react-query'
import { useApi } from '../../shared/api'

export function usePlanDrafts(projectId: string) {
  const api = useApi()
  return useQuery({
    queryKey: ['workspace', 'plan-drafts', projectId],
    enabled: Boolean(projectId),
    queryFn: () => api.listPlanDrafts(projectId),
  })
}
export function usePlanDraftPolicy(projectId: string) {
  const api = useApi()
  return useQuery({
    queryKey: ['workspace', 'plan-draft-policy', projectId],
    enabled: Boolean(projectId),
    queryFn: () => api.getPlanDraftPolicy(projectId),
  })
}
