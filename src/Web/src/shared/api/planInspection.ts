import { addDays, daysBetween, toUTCDate } from '../lib/dateOnly'
import type { LocalizedName, Master, Process } from './types'

export const inspectionRules = [
  ['checkDateOrder', '日付の逆転', 'Reversed dates', 'error'],
  ['checkCycle', '循環する依存', 'Dependency cycle', 'error'],
  [
    'checkPredecessor',
    '先行工程との日程の矛盾',
    'Predecessor conflict',
    'error',
  ],
  ['checkIsolated', '前後のつながりがない工程', 'Isolated process', 'warning'],
  ['checkParent', '親工程の期間外', 'Outside parent period', 'error'],
  [
    'checkPlanning',
    '担当者・資源・計画工数の未設定',
    'Missing assignments or planned effort',
    'warning',
  ],
  ['checkHolidays', '休日だけの日程', 'Non-working days only', 'warning'],
  [
    'checkActual',
    '完了時の実績日不足',
    'Missing actual dates on completion',
    'error',
  ],
] as const

export type InspectionRule = (typeof inspectionRules)[number][0]
type Detail =
  | 'planned'
  | 'actual'
  | 'assignees'
  | 'resources'
  | 'effort'
  | 'actualStart'
  | 'actualEnd'
export interface PlanFinding {
  processId: string
  code: string
  names: LocalizedName
  rule: InspectionRule
  severity: 'error' | 'warning'
  details: Detail[]
  relatedCodes: string[]
}
export interface PlanInspection {
  findings: PlanFinding[]
  total: number
  allowFinalizeWithErrors: boolean
}

// Both the preview and the final write apply the selected unit to the findings,
// while all predecessors and parents remain available for the checks themselves.
export function scopedInspection(
  report: PlanInspection,
  ids?: string[],
): PlanInspection {
  if (!ids) return report
  const selected = new Set(ids)
  return {
    ...report,
    total: selected.size,
    findings: report.findings.filter((row) => selected.has(row.processId)),
  }
}

export function inspectionErrors(report: PlanInspection) {
  return report.findings
    .filter((row) => row.severity === 'error')
    .map((row) => row.processId + ':' + row.rule)
    .sort()
}

const predecessors = (row: Process) => [
  ...new Set([
    ...row.dependencies,
    ...(row.dependencyLinks ?? []).map((link) => link.processId),
  ]),
]

// Iterative strongly connected components. A downstream process that depends
// on a cycle is not itself part of the cycle. Long chains do not use recursion.
function findCycles(
  graph: Map<string, string[]>,
  reverse: Map<string, string[]>,
) {
  const seen = new Set<string>()
  const finished: string[] = []
  for (const root of graph.keys()) {
    if (seen.has(root)) continue
    seen.add(root)
    const stack = [{ id: root, next: 0 }]
    while (stack.length) {
      const frame = stack[stack.length - 1]
      const child = graph.get(frame.id)![frame.next++]
      if (child === undefined) {
        finished.push(frame.id)
        stack.pop()
      } else if (!seen.has(child)) {
        seen.add(child)
        stack.push({ id: child, next: 0 })
      }
    }
  }
  const cycles = new Set<string>()
  seen.clear()
  for (const root of finished.reverse()) {
    if (seen.has(root)) continue
    const members = [root]
    seen.add(root)
    for (const id of members) {
      for (const target of reverse.get(id) ?? []) {
        if (seen.has(target)) continue
        seen.add(target)
        members.push(target)
      }
    }
    if (members.length > 1 || graph.get(root)!.includes(root)) {
      for (const member of members) cycles.add(member)
    }
  }
  return cycles
}

function violatesLink(row: Process, prior: Process) {
  const link = row.dependencyLinks?.find((item) => item.processId === prior.id)
  const type = link?.type ?? 'FS'
  const anchor =
    type === 'FS' || type === 'FF' ? prior.endDate : prior.startDate
  const date = type === 'FS' || type === 'SS' ? row.startDate : row.endDate
  return daysBetween(anchor, date) < (link?.lag ?? 0) + (type === 'FS' ? 1 : 0)
}

function onlyHolidays(row: Process, calendar: Master) {
  if (row.startDate > row.endDate) return false
  const holidays = new Set(calendar.holidays)
  const first = toUTCDate(row.startDate).getUTCDay()
  for (const weekday of calendar.workingWeekdays) {
    let day = addDays(row.startDate, (weekday - first + 7) % 7)
    while (day <= row.endDate && holidays.has(day)) day = addDays(day, 7)
    if (day <= row.endDate) return false
  }
  return !calendar.calendarDetails?.workingDates.some(
    (date) =>
      row.startDate <= date && date <= row.endDate && !holidays.has(date),
  )
}

export function inspectPlan(
  processes: readonly Process[],
  masters: readonly Master[],
): PlanInspection {
  const published = masters.filter(
    (master) => !master.deletedAt && master.status === 'published',
  )
  const values =
    published.find((master) => master.kind === 'version-policy')?.values ?? {}
  const calendars = new Map(
    published
      .filter((master) => master.kind === 'calendar')
      .map((master) => [master.id, master]),
  )
  const rows = processes.filter((row) => !row.deletedAt)
  const byId = new Map(rows.map((row) => [row.id, row]))
  const graph = new Map<string, string[]>()
  const reverse = new Map<string, string[]>()
  for (const row of rows) {
    const prior = predecessors(row).filter((id) => byId.has(id))
    graph.set(row.id, prior)
    for (const id of prior) {
      const targets = reverse.get(id) ?? []
      targets.push(row.id)
      reverse.set(id, targets)
    }
  }
  const cycles = findCycles(graph, reverse)
  const findings: PlanFinding[] = []
  const levels = new Map(
    inspectionRules.map(([key, , , initial]) => {
      const level = values[key]
      return [
        key,
        level === 'error' || level === 'warning' || level === 'off'
          ? level
          : initial,
      ] as const
    }),
  )
  for (const row of rows) {
    function report(
      rule: InspectionRule,
      details: Detail[] = [],
      relatedCodes: string[] = [],
    ) {
      const severity = levels.get(rule)
      if (!severity || severity === 'off') return
      findings.push({
        processId: row.id,
        code: row.code,
        names: { ja: row.names.ja || row.name, en: row.names.en || row.name },
        rule,
        severity,
        details,
        relatedCodes,
      })
    }
    const reversed: Detail[] = []
    if (row.startDate > row.endDate) reversed.push('planned')
    if (
      row.actualStartDate &&
      row.actualEndDate &&
      row.actualStartDate > row.actualEndDate
    )
      reversed.push('actual')
    if (reversed.length) report('checkDateOrder', reversed)
    if (cycles.has(row.id)) report('checkCycle')
    const prior = graph.get(row.id)!
    const conflicts = prior
      .map((id) => byId.get(id)!)
      .filter((other) => other.id !== row.id && violatesLink(row, other))
    if (conflicts.length)
      report(
        'checkPredecessor',
        [],
        conflicts.map((other) => other.code),
      )
    if (!prior.length && !reverse.has(row.id)) report('checkIsolated')
    const parent = row.parentId && byId.get(row.parentId)
    if (
      parent &&
      (row.startDate < parent.startDate || row.endDate > parent.endDate)
    )
      report('checkParent', [], [parent.code])
    const missing: Detail[] = []
    if (!row.assigneeIds.length) missing.push('assignees')
    if (!row.resourceIds.length && !row.resourceAllocations?.length)
      missing.push('resources')
    if (row.effort == null) missing.push('effort')
    if (missing.length) report('checkPlanning', missing)
    const calendar = calendars.get(row.calendarId)
    if (calendar && onlyHolidays(row, calendar)) report('checkHolidays')
    if (row.status === 'completed') {
      const dates: Detail[] = []
      if (!row.actualStartDate) dates.push('actualStart')
      if (!row.actualEndDate) dates.push('actualEnd')
      if (dates.length) report('checkActual', dates)
    }
  }
  return {
    total: rows.length,
    findings,
    allowFinalizeWithErrors: values.allowFinalizeWithErrors !== false,
  }
}
