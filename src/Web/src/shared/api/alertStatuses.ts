import type { Alert } from './types'

export const alertStatuses: readonly Alert['status'][] = [
  'open',
  'acknowledged',
  'on-hold',
  'in-progress',
  'resolved',
]
