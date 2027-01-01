import {
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import { useMemo, useState } from 'react'
import type { AttributeValue } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { PageHeader } from '../../shared/ui'
import { ApiFeedback } from '../../features/processes/ApiFeedback'
import { ProcessDetail } from '../../features/processes/ProcessDetail'
import { useProcessDetail } from '../../features/processes/queries'
import { ProcessEditor } from '../../features/processes/ProcessEditor'

function CreateProcess({
  projectId,
  wbsId,
}: {
  projectId: string
  wbsId: string | null
}) {
  const list = `/projects/${encodeURIComponent(projectId)}/processes`
  const [destination, setDestination] = useState<string>()
  // Unmount the editor and release only its navigation guard before redirecting.
  // An explicit discard has already been confirmed by the editor.
  if (destination) return <Navigate to={destination} replace />
  return (
    <ProcessEditor
      projectId={projectId}
      onClose={() => setDestination(list)}
      onSaved={(process) =>
        setDestination(`${list}/${encodeURIComponent(process.id)}`)
      }
      {...(wbsId ? { wbsId } : {})}
    />
  )
}

export default function ProcessDetailPage() {
  const { id, processId } = useParams<{ id: string; processId: string }>()
  const [search] = useSearchParams()
  const location = useLocation()
  const draft = useMemo(() => readDraft(location.state), [location.state])
  const navigate = useNavigate()
  const { t, i18n } = useTranslation('processDetail')
  const creating = processId === 'new'
  const detail = useProcessDetail(id ?? '', creating ? undefined : processId)
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const name =
    detail.isSuccess && !creating
      ? detail.data.names[locale] || detail.data.name
      : undefined
  const close = () => navigate(`/projects/${id}/processes`)
  return (
    <>
      <PageHeader
        title={t(creating ? 'create' : 'title')}
        browserTitle={name ? `${t('title')} - ${name}` : undefined}
      />
      {creating ? (
        <CreateProcess projectId={id ?? ''} wbsId={search.get('wbsId')} />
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
            key={detail.data.id}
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
