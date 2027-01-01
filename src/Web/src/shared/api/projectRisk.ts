import { currentDelayDays } from '../lib/processDelay'
import type {
  Alert,
  DateOnly,
  Master,
  Process,
  ProjectRisk,
  Wbs,
} from './types'

export function projectListSettings(masters: Master[]) {
  const published = masters.filter(
    (row) => row.status === 'published' && !row.deletedAt,
  )
  const values = published.find((row) => row.kind === 'presentation')?.values
  return {
    linkedWbsDates:
      published.find((row) => row.kind === 'progress-policy')?.values
        .wbsProgress === 'same',
    riskDelayDays:
      typeof values?.riskDelayDays === 'number' ? values.riskDelayDays : 1,
    riskOpenAlerts: values?.riskOpenAlerts !== false,
    showCompletedProjects: values?.showCompletedProjects === true,
  }
}

/** Build the overview in one pass per collection, using only authorized rows. */
export function projectRisks(
  ids: Set<string>,
  processes: Process[],
  alerts: Alert[],
  wbs: Wbs[],
  today: DateOnly,
  settings: ReturnType<typeof projectListSettings>,
) {
  const risks = new Map<string, ProjectRisk>()
  for (const id of ids) {
    risks.set(id, {
      delayedCount: 0,
      maxDelayDays: 0,
      openAlertCount: 0,
      nextMilestone: null,
      atRisk: false,
    })
  }

  // Keep the earliest outstanding milestone, including an overdue handoff.
  function considerMilestone(
    risk: ProjectRisk,
    row: Wbs | Process,
    date = row.endDate,
  ) {
    if (row.status === 'completed' || !date) return
    if (!risk.nextMilestone || date < risk.nextMilestone.date) {
      risk.nextMilestone = {
        source: 'kind' in row ? 'wbs' : 'processes',
        id: row.id,
        names: row.names,
        date,
      }
    }
  }
  // Match the WBS projection without a process query for each milestone.
  const linked = settings.linkedWbsDates
    ? new Map(processes.map((row) => [row.id, row]))
    : undefined
  for (const row of wbs) {
    const risk = risks.get(row.projectId)
    if (!risk || row.deletedAt || row.kind !== 'milestone') continue
    let end: DateOnly | undefined
    if (linked) {
      for (const id of row.processIds) {
        const process = linked.get(id)
        if (
          process &&
          !process.deletedAt &&
          process.projectId === row.projectId &&
          (!end || process.endDate > end)
        )
          end = process.endDate
      }
    }
    considerMilestone(risk, row, end)
  }
  for (const row of processes) {
    const risk = risks.get(row.projectId)
    if (!risk || row.deletedAt) continue
    if (row.milestone) considerMilestone(risk, row)
    const days = currentDelayDays(row, today)
    if (days === null) continue
    risk.delayedCount++
    risk.maxDelayDays = Math.max(risk.maxDelayDays, days)
  }
  for (const row of alerts) {
    const risk = risks.get(row.projectId)
    if (risk && !row.deletedAt && row.status === 'open') risk.openAlertCount++
  }
  for (const risk of risks.values()) {
    risk.atRisk =
      risk.maxDelayDays >= settings.riskDelayDays ||
      (settings.riskOpenAlerts && risk.openAlertCount > 0)
  }
  return risks
}
