import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import { useMemo } from 'react'
import type { AttributeValue } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { PageHeader } from '../../shared/ui'
import { ApiFeedback } from '../../features/processes/ApiFeedback'
import { ProcessDetail } from '../../features/processes/ProcessDetail'
import { useProcessDetail } from '../../features/processes/queries'
import { ProcessEditor } from '../../features/processes/ProcessEditor'

export default function ProcessDetailPage() {
  const { id, processId } = useParams<{ id: string; processId: string }>()
  const [search] = useSearchParams()
  const location = useLocation()
  const draft = useMemo(() => readDraft(location.state), [location.state])
  const navigate = useNavigate()
  const { t } = useTranslation('processDetail')
  const creating = processId === 'new'
  const detail = useProcessDetail(id ?? '', creating ? undefined : processId)
  const close = () => navigate(`/projects/${id}/processes`)
  return (
    <>
      <PageHeader title={t(creating ? 'create' : 'title')} />
      {creating ? (
        <ProcessEditor
          projectId={id ?? ''}
          onClose={close}
          onSaved={(process) =>
            navigate(`/projects/${id}/processes/${process.id}`)
          }
          {...(search.get('wbsId') ? { wbsId: search.get('wbsId')! } : {})}
        />
      ) : detail.isPending ? (
        <p role="status">{t('loading')}</p>
      ) : detail.error ? (
        <ApiFeedback
          error={detail.error}
          onRetry={() => void detail.refetch()}
        />
      ) : (
        detail.data && (
          <ProcessDetail
            process={detail.data}
            onClose={close}
            startEditing={search.get('edit') === '1'}
            draft={draft}
            onChanged={() => void detail.refetch()}
          />
        )
      )}
    </>
  )
}
function readDraft(state: unknown): Record<string, AttributeValue> | undefined {
  if (
    !state ||
    typeof state !== 'object' ||
    !('draft' in state) ||
    !state.draft ||
    typeof state.draft !== 'object'
  )
    return undefined
  const draft: Record<string, AttributeValue> = {}
  Object.entries(state.draft).forEach(([key, value]) => {
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    )
      draft[key] = value
  })
  return draft
}
