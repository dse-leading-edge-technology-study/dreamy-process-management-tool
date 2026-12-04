import type { Process } from '../../shared/api'

/**
 * Formats process progress for display. Progress that the progress policy
 * leaves unset is shown as "—" so it is never confused with 0%.
 */
export function processProgressText(
  process: Pick<Process, 'progress' | 'progressUnset'>,
  display: { formatNumber: (value: number) => string },
): string {
  return process.progressUnset
    ? '—'
    : `${display.formatNumber(process.progress)}%`
}
