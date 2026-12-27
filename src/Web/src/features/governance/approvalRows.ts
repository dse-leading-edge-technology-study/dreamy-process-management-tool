import type { Change, Master, Resource } from '../../shared/api'
import { flattenDiffs, type FieldDiff } from '../versions/comparison'

export interface ApprovalRow extends FieldDiff {
  beforeUnit?: string
  afterUnit?: string
}

function empty(value: unknown) {
  return (
    value == null || value === '' || (Array.isArray(value) && !value.length)
  )
}

// A publication contains two snapshots for the same resource. The resource
// records the effective fields. Only the master has the other settings, e.g.
// utilization and working hours. Never modify the audit snapshots themselves.
export function approvalRows(
  proposal: Change,
  locale: 'ja' | 'en',
): ApprovalRow[] {
  if (proposal.kind === 'generation')
    return flattenDiffs(proposal.diffs, locale).filter(
      (row) =>
        row.field !== 'generationKey' &&
        !(empty(row.before) && empty(row.after)),
    )
  if (proposal.kind !== 'master') return flattenDiffs(proposal.diffs, locale)

  const resources = new Map(
    proposal.diffs
      .filter((diff) => diff.resource === 'resources')
      .map((diff) => [diff.entityId, diff]),
  )
  return proposal.diffs.flatMap((diff) => {
    const resource = resources.get(diff.entityId)
    const master =
      diff.resource === 'masters'
        ? ((diff.after ?? diff.before) as Master)
        : null
    if (!resource || (master && master.kind !== 'resource'))
      return flattenDiffs([diff], locale).filter(
        (row) =>
          !['draft', 'draftValues', 'resourceProjectId'].includes(
            row.field.split('.')[0],
          ) && !(empty(row.before) && empty(row.after)),
      )

    const before = resource.before as Resource | null
    const after = resource.after as Resource | null
    return flattenDiffs([diff], locale)
      .filter((row) => {
        if (empty(row.before) && empty(row.after)) return false
        if (!master) return true
        const root = row.field.split('.')[0]
        if (
          ['draft', 'draftValues', 'schema', 'resourceProjectId'].includes(root)
        )
          return false
        const key = row.field.startsWith('values.') ? row.field.slice(7) : root
        // The resource stores the value of resourceType under kind.
        return (
          key !== 'resourceType' &&
          !Object.hasOwn(before ?? {}, key) &&
          !Object.hasOwn(after ?? {}, key)
        )
      })
      .map((row) =>
        row.field === 'capacity'
          ? { ...row, beforeUnit: before?.unit, afterUnit: after?.unit }
          : row,
      )
  })
}
