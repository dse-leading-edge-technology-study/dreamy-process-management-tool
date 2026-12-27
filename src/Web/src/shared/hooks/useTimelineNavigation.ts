import { useState } from 'react'
import type { Preferences } from '../api/types'
import { dateOnly, type DateOnly } from '../lib/dateOnly'

type Range = { startDate: string; endDate: string }
type Item = {
  id: string
  status: string
  startDate: string | null
  endDate: string | null
  kind?: string
}
type Anchor = { date: DateOnly; align: 'start' | 'center'; rowId?: string }
export type TimelineNavigation = {
  today: DateOnly
  target?: Anchor
  onPositioned: () => void
  remember?: (first: DateOnly) => void
}

export function openingPosition(
  project: Range,
  rows: readonly Item[],
  today: DateOnly,
  preference: Preferences['ganttOpening'],
  previous?: DateOnly,
  period: Range = project,
  hasNextPage = false,
): Anchor | null {
  if (
    preference === 'previous' &&
    previous &&
    previous >= period.startDate &&
    previous <= period.endDate
  )
    return { date: previous, align: 'start' }
  if (preference === 'start') return { date: project.startDate, align: 'start' }
  if (today >= project.startDate && today <= project.endDate)
    return { date: today, align: 'center' }
  // A partial task has no bar. WBS milestones are points at the end date.
  let first: Anchor | undefined
  for (const row of rows) {
    const date =
      row.kind === 'milestone'
        ? row.endDate || row.startDate
        : row.startDate && row.endDate
          ? row.startDate
          : null
    if (
      !date ||
      date > period.endDate ||
      (row.endDate || date) < period.startDate
    )
      continue
    const anchor: Anchor = {
      date: date < period.startDate ? period.startDate : date,
      align: 'center',
      rowId: row.id,
    }
    if (row.status !== 'completed') return anchor
    first ??= anchor
  }
  // A completed page does not mean that the whole project is done.
  if (hasNextPage) return null
  return first ?? { date: project.startDate, align: 'start' }
}

// Only the opening preference is a global user setting. Keep the actual
// date in this browser tab, separately for each account, project and view.
function lastDate(key: string | undefined) {
  if (!key) return
  try {
    const saved = sessionStorage.getItem(key)
    if (saved) return dateOnly(saved)
  } catch {
    // Storage can be disabled, or a saved position may predate this format.
  }
}
export function useTimelineNavigation({
  screen,
  projectId,
  userId,
  project,
  rows,
  today,
  preference,
  period,
  ready,
  skipOpening = false,
  hasNextPage = false,
}: {
  screen: 'wbs' | 'processes'
  projectId: string
  userId?: string
  project?: Range
  rows: readonly Item[]
  today: DateOnly
  preference: Preferences['ganttOpening']
  period?: Range
  ready: boolean
  skipOpening?: boolean
  hasNextPage?: boolean
}) {
  const scope = JSON.stringify([screen, userId, projectId])
  const storageKey =
    preference === 'previous' && userId && projectId
      ? 'timeline-date:' + scope
      : undefined
  const [placed, setPlaced] = useState<string>()
  const [requested, setRequested] = useState<string>()
  const jump = requested === scope
  const target =
    !ready || !project
      ? undefined
      : jump
        ? { date: today, align: 'center' as const }
        : placed === scope || skipOpening
          ? undefined
          : openingPosition(
              project,
              rows,
              today,
              preference,
              lastDate(storageKey),
              period,
              hasNextPage,
            )
  const navigation: TimelineNavigation = {
    today,
    target: target ?? undefined,
    onPositioned: () => {
      setPlaced(scope)
      setRequested(undefined)
    },
    remember: storageKey
      ? (date) => {
          try {
            sessionStorage.setItem(storageKey, date)
          } catch {
            // Optional tab memory must not block scrolling or editing.
          }
        }
      : undefined,
  }
  return {
    navigation,
    showToday: () => setRequested(scope),
    needsMoreRows: target === null,
  }
}
