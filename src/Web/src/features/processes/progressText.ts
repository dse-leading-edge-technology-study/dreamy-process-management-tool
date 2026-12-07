import type { Preferences, Process } from '../../shared/api'

type ProgressDisplay = {
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string
  preferences?: Pick<Preferences, 'progressFractionDigits' | 'progressRounding'>
}

export function formatProgressNumber(
  value: number,
  display: ProgressDisplay,
): string {
  const digits = display.preferences?.progressFractionDigits ?? 1
  return display.formatNumber(value, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    roundingMode:
      display.preferences?.progressRounding === 'truncate'
        ? 'trunc'
        : 'halfExpand',
  })
}

export function processProgressText(
  process: Pick<Process, 'progress' | 'progressUnset'>,
  display: ProgressDisplay,
): string {
  return process.progressUnset
    ? '—'
    : `${formatProgressNumber(process.progress, display)}%`
}
