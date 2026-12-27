import { daysBetween, toDateOnly } from '../lib/dateOnly'
import type { StoredEntity } from './database'
import { problem } from './errors'
import type { Entity, Master, Version } from './types'

export interface SnapshotBase {
  id: string
  removedProcesses: string[]
  removedWbs: string[]
}

export function isKeyVersion(version: Version) {
  return (
    !version.edit ||
    version.edit.published ||
    version.baseline ||
    Boolean(version.approvedBy || version.changeId || version.finalization)
  )
}

function difference<T extends Entity>(before: T[], after: T[]) {
  const initial = new Map(before.map((row) => [row.id, row]))
  const changed = after.filter((row) => {
    const previous = initial.get(row.id)
    initial.delete(row.id)
    return !previous || JSON.stringify(previous) !== JSON.stringify(row)
  })
  return { changed, removed: [...initial.keys()] }
}

function apply<T extends Entity>(before: T[], changed: T[], removed: string[]) {
  const result = new Map(before.map((row) => [row.id, row]))
  for (const id of removed) result.delete(id)
  for (const row of changed) result.set(row.id, row)
  // WorkspaceDatabase.all returns records in IndexedDB primary-key order.
  return [...result.values()].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  )
}

function checkpointDue(base: Version, next: Version, values: Master['values']) {
  const count = Number(values.intervalChanges)
  if (Number.isInteger(count) && count > 0)
    return next.number - base.number >= count
  const days = Number(values.intervalDays)
  const date = (version: Version) =>
    toDateOnly(
      new Date(version.edit?.occurredAt ?? version.updatedAt),
      'Asia/Tokyo',
    )
  const elapsed = daysBetween(date(base), date(next))
  return (
    elapsed < 0 || elapsed >= (Number.isInteger(days) && days > 0 ? days : 1)
  )
}

// An edit depends on at most one complete, immutable snapshot in the same project.
// A finalized copy can represent an older plan, so never use it as a checkpoint.
export function storeVersion(
  version: Version,
  base: Version | undefined,
  values: Master['values'],
): StoredEntity {
  const stored: StoredEntity = {
    key: 'versions:' + version.id,
    resource: 'versions',
    entity: version,
  }
  if (!base || isKeyVersion(version) || checkpointDue(base, version, values))
    return stored
  const processes = difference(
    base.snapshot.processes,
    version.snapshot.processes,
  )
  const wbs = difference(base.snapshot.wbs, version.snapshot.wbs)
  return {
    ...stored,
    entity: {
      ...version,
      snapshot: {
        ...version.snapshot,
        processes: processes.changed,
        wbs: wbs.changed,
      },
    },
    snapshotBase: {
      id: base.id,
      removedProcesses: processes.removed,
      removedWbs: wbs.removed,
    },
  }
}

export function readVersion(
  entry: StoredEntity,
  source: StoredEntity | undefined,
): Version {
  const version = entry.entity as Version
  const reference = entry.snapshotBase
  if (!reference) return version
  const base = source?.entity as Version | undefined
  if (
    !base ||
    source?.resource !== 'versions' ||
    source.snapshotBase ||
    base.id !== reference.id ||
    base.projectId !== version.projectId ||
    base.number >= version.number
  )
    throw problem(503, 'indexeddb-schema-incompatible')
  return {
    ...version,
    snapshot: {
      project: version.snapshot.project,
      processes: apply(
        base.snapshot.processes,
        version.snapshot.processes,
        reference.removedProcesses,
      ),
      wbs: apply(base.snapshot.wbs, version.snapshot.wbs, reference.removedWbs),
    },
  }
}
