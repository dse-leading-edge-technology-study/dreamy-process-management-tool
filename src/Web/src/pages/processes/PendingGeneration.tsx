import { Link, useLocation } from 'react-router-dom'
import { useCollectionPages } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { Button } from '../../shared/ui'

export function PendingGeneration({ projectId }: { projectId: string }) {
  const { t } = useTranslation('processes')
  const location = useLocation()
  // Previews and completed requests can fill the first page of the draft
  // picker. Only ask for pending generation requests in this project here.
  const requests = useCollectionPages('changes', {
    projectId,
    status: 'pending',
    conditions: [{ field: 'kind', operator: 'eq', value: 'generation' }],
    sort: 'updatedAt',
    direction: 'desc',
  })
  if (requests.isError)
    return (
      <Button variant="ghost" onClick={() => void requests.refetch()}>
        {t('retryGenerationStatus')}
      </Button>
    )
  if (requests.isPending) return <span role="status">{t('loading')}</span>
  const pending = requests.data
  // Navigation identifies the just-submitted request, never its current status.
  const request =
    pending.find((item) => item.id === location.state?.generationId) ??
    pending[0]
  if (!request) return null
  const filters = new URLSearchParams({
    project: projectId,
    type: 'generation',
    status: 'pending',
  })
  const detail = new URLSearchParams(filters)
  detail.set('proposal', request.id)
  return (
    <>
      <Link to={`/approvals?${detail}`}>
        {t('pendingGeneration', {
          count: request.diffs.filter((diff) => diff.resource === 'processes')
            .length,
        })}
      </Link>
      {pending.length > 1 && (
        <>
          {' '}
          ·{' '}
          <Link to={`/approvals?${filters}`}>
            {t('generationRequests', { count: pending.length })}
          </Link>
        </>
      )}
      {' · '}
    </>
  )
}
