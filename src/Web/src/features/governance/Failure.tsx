import { ApiError } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { ErrorState } from '../../shared/ui'

export function Failure({
  error,
  onReload,
}: {
  error: unknown
  onReload: () => void
}) {
  const { t } = useTranslation('approvals')
  const problem = error instanceof ApiError ? error.problem : undefined
  const key =
    problem?.status === 409 || problem?.status === 412
      ? 'conflict'
      : problem?.status === 403 || problem?.status === 401
        ? 'forbidden'
        : problem?.code.includes('unknown')
          ? 'unknown'
          : 'error'
  return (
    <ErrorState
      title={t(key)}
      description={
        problem && (
          <>
            {problem.detail}
            <br />
            {t('correlation')}: {problem.correlationId}
          </>
        )
      }
      onRetry={onReload}
    />
  )
}
