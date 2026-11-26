import type { Wbs } from './types'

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
