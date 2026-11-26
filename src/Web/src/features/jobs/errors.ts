import type { TFunction } from 'i18next'
import { ApiError } from '../../shared/api'

export function errorMessage(error: unknown, t: TFunction): string {
  if (error instanceof ApiError)
    return `${t(`errors.${error.problem.code}`, { defaultValue: t('error') })} (${error.problem.correlationId})`
  return t('error')
}
