import type { Process, Wbs } from './types'

export function aggregateProgress(
  rows: { progress: number | null; effort: number | null }[],
  policy: NonNullable<Wbs['progressAggregation']>,
  manual: number | null,
): number | null {
  if (!rows.length || rows.every((row) => row.progress === null)) return null
  if (
    policy.missingWeight === 'unset' &&
    rows.some((row) => row.progress === null || row.effort === null)
  )
    return null
  const included =
    policy.missingWeight === 'exclude'
      ? rows.filter((row) => row.progress !== null && row.effort !== null)
      : rows
  const total = included.reduce((sum, row) => sum + (row.effort ?? 0), 0)
  let value: number | null = null
  if (total > 0)
    value =
      included.reduce(
        (sum, row) => sum + (row.progress ?? 0) * (row.effort ?? 0),
        0,
      ) / total
  else if (policy.zeroWeight === 'manual') value = manual
  else if (policy.zeroWeight === 'simple-average' && included.length)
    value =
      included.reduce((sum, row) => sum + (row.progress ?? 0), 0) /
      included.length
  if (value === null || policy.rounding.precision === null) return value
  const scale = 10 ** policy.rounding.precision
  if (
    !Number.isInteger(policy.rounding.precision) ||
    policy.rounding.precision < 0 ||
    !Number.isFinite(scale)
  )
    throw new Error('invalid-progress-policy')
  return Math[policy.rounding.mode](value * scale) / scale
}

type RollupRow = Pick<
  Process,
  'id' | 'parentId' | 'progress' | 'status' | 'effort' | 'deletedAt'
>
export interface ProcessRollup {
  progress: number
  status: Process['status']
  effort: number | null
}

/**
 * Aggregates parent process progress and status from their children.
 * Children that are parents themselves contribute their aggregated values and
 * the sum of their leaf efforts, so parent efforts are never double counted.
 */
export function rollupProcesses(
  rows: RollupRow[],
  policy: NonNullable<Wbs['progressAggregation']>,
): Map<string, ProcessRollup> {
  const live = rows.filter((row) => !row.deletedAt)
  const children = new Map<string, RollupRow[]>()
  for (const row of live)
    if (row.parentId && row.parentId !== row.id)
      children.set(row.parentId, [...(children.get(row.parentId) ?? []), row])
  const result = new Map<string, ProcessRollup>()
  const visiting = new Set<string>()
  const visit = (row: RollupRow): ProcessRollup => {
    const cached = result.get(row.id)
    if (cached) return cached
    const kids = children.get(row.id) ?? []
    if (!kids.length || visiting.has(row.id))
      return { progress: row.progress, status: row.status, effort: row.effort }
    visiting.add(row.id)
    const values = kids.map(visit)
    visiting.delete(row.id)
    const efforts = values.flatMap((value) =>
      value.effort === null ? [] : [value.effort],
    )
    const progress =
      aggregateProgress(values, policy, row.progress) ??
      values.reduce((sum, value) => sum + value.progress, 0) / values.length
    const statuses = values.map((value) => value.status)
    const open = statuses.filter((status) => status !== 'completed')
    const rollup: ProcessRollup = {
      progress,
      status: !open.length
        ? 'completed'
        : statuses.every((status) => status === 'not-started')
          ? 'not-started'
          : open.every((status) => status === 'blocked')
            ? 'blocked'
            : 'in-progress',
      effort: efforts.length
        ? efforts.reduce((sum, effort) => sum + effort, 0)
        : null,
    }
    result.set(row.id, rollup)
    return rollup
  }
  for (const row of live) visit(row)
  return result
}

/**
 * Sums planned and remaining effort over leaf processes only. Leaves without
 * effort are either excluded and counted (`exclude`) or treated as 0 (`zero`).
 */
export function summarizeLeafEffort(
  rows: Pick<
    Process,
    'id' | 'parentId' | 'progress' | 'effort' | 'deletedAt'
  >[],
  missingEffort: 'exclude' | 'zero',
): { planned: number | null; remaining: number | null; missing: number } {
  const live = rows.filter((row) => !row.deletedAt)
  const parents = new Set(live.map((row) => row.parentId))
  const leaves = live.filter((row) => !parents.has(row.id))
  const known = leaves.filter((row) => row.effort !== null)
  const missing = leaves.length - known.length
  if (missingEffort === 'exclude' && missing && !known.length)
    return { planned: null, remaining: null, missing }
  return {
    planned: known.reduce((sum, row) => sum + row.effort!, 0),
    remaining: known.reduce(
      (sum, row) => sum + row.effort! * (1 - row.progress / 100),
      0,
    ),
    missing: missingEffort === 'exclude' ? missing : 0,
  }
}

export function allocateEffort(
  parent: number,
  weights: number[],
  unit: number | null,
  residualTarget: 'first' | 'last',
): { effort: number; residual: number }[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  if (
    !Number.isFinite(parent) ||
    parent < 0 ||
    !weights.length ||
    total <= 0 ||
    weights.some((weight) => !Number.isFinite(weight) || weight < 0) ||
    (unit !== null && (!Number.isFinite(unit) || unit <= 0))
  )
    throw new Error('invalid-allocation')
  const decimals = (value: number) => {
    const [coefficient, exponent] = String(value).toLowerCase().split('e')
    return Math.max(
      0,
      (coefficient.split('.')[1]?.length ?? 0) - Number(exponent ?? 0),
    )
  }
  const precision = Math.max(
    decimals(parent),
    unit === null ? 0 : decimals(unit),
  )
  if (precision > 100) throw new Error('invalid-allocation')
  const clean = (value: number) =>
    unit === null ? value : Number(value.toFixed(precision))
  const rows = weights.map((weight) => ({
    effort: clean(
      unit === null
        ? (parent * weight) / total
        : Math.round((parent * weight) / total / unit) * unit,
    ),
    residual: 0,
  }))
  let delta = clean(parent - rows.reduce((sum, row) => sum + row.effort, 0))
  const target = residualTarget === 'first' ? 0 : rows.length - 1
  if (rows[target].effort + delta < 0) {
    for (const row of rows) {
      const adjustment = Math.min(row.effort, -delta)
      row.effort = clean(row.effort - adjustment)
      row.residual -= adjustment
      delta = clean(delta + adjustment)
      if (delta >= 0) break
    }
  }
  rows[target].effort = clean(rows[target].effort + delta)
  rows[target].residual = clean(rows[target].residual + delta)
  return rows
}
