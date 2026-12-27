import type { Alert, Process, ProjectSummary } from '../api/types'
import type { DateOnly } from './dateOnly'
import { processDelayDays } from './processDelay'

// The summary represents the current schedule. Keep operator actions and
// notification history intact in the alert centre, even after a date moves.
export function currentSummaryAlerts(
  alerts: readonly Alert[],
  processes: readonly Process[],
  today: DateOnly,
  resolution: ProjectSummary['delayResolution'] = 'auto-resolve',
): Alert[] {
  const overdue = new Map(
    processes
      .filter(
        (row) =>
          !row.deletedAt &&
          row.status !== 'completed' &&
          processDelayDays(row, today) !== null,
      )
      .map((row) => [row.id, row]),
  )
  const seen = new Set<string>()
  const result: Alert[] = []
  for (const alert of alerts) {
    if (alert.deletedAt || alert.status === 'resolved') continue
    if (alert.type === 'delay' && alert.processId) {
      if (seen.has(alert.processId)) continue
      if (!overdue.delete(alert.processId) && resolution !== 'manual-resolve')
        continue
      seen.add(alert.processId)
    }
    result.push(alert)
  }
  for (const row of overdue.values()) {
    const names = {
      ja: (row.names.ja || row.name) + 'の納期超過',
      en: (row.names.en || row.name) + ' is overdue',
    }
    result.push({
      id: 'summary-delay-' + row.id,
      version: row.version,
      updatedAt: row.updatedAt,
      deletedAt: null,
      projectId: row.projectId,
      processId: row.id,
      type: 'delay',
      severity: 'warning',
      status: 'open',
      message: names.ja,
      names,
      notificationStatus: 'pending',
    })
  }
  return result
}
