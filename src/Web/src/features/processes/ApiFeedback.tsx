import { ApiError } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { ErrorState } from '../../shared/ui'

export function ApiFeedback({
  error,
  onRetry,
  preference = false,
}: {
  error: unknown
  onRetry?: () => void
  preference?: boolean
}) {
  const { t } = useTranslation('processDetail')
  if (!error) return null
  const problem = error instanceof ApiError ? error.problem : undefined
  const stale = problem?.status === 412 || problem?.status === 409
  const unknown = problem?.code === 'result-unknown'
  return (
    <ErrorState
      title={t(
        unknown
          ? 'unknown'
          : stale
            ? preference
              ? 'preferenceConflict'
              : 'conflict'
            : 'error',
      )}
      description={
        <>
          {t('saveFailed')}
          {problem && !stale && (
            <>
              <br />
              <code>
                {problem.code} · {problem.correlationId}
              </code>
              {problem.errors && (
                <ul>
                  {Object.entries(problem.errors).map(([field, errors]) => (
                    <li key={field}>
                      {field}: {errors.join(', ')}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      }
      onRetry={onRetry}
    />
  )
}
