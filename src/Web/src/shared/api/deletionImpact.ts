import { touch, type WorkspaceDatabase } from './database'
import { problem } from './errors'
import type { Process, Project, Wbs } from './types'

export interface DeletionImpact {
  version: number
  deleted: boolean
  processes: number
  tasks: number
  dependents: number
  duplicateCode?: string
  blockedBy?:
    | 'duplicate-process-code'
    | 'project-has-processes'
    | 'has-children'
    | 'in-use'
    | 'missing-task-reference'
}

interface DeletedProcess {
  id: string
  version: number
}

function batchKey(project: Project) {
  return 'project-deletion:' + project.id
}

async function deletionBatch(db: WorkspaceDatabase, project: Project) {
  return (
    ((await db.metadata.get(batchKey(project)))?.value as
      DeletedProcess[] | undefined) ?? []
  )
}

// Traverse the full tree, even when only one page is visible to the editor.
function descendants(rows: Wbs[], root: string) {
  const children = new Map<string, string[]>()
  for (const task of rows) {
    if (!task.parentId) continue
    const siblings = children.get(task.parentId) ?? []
    siblings.push(task.id)
    children.set(task.parentId, siblings)
  }
  const found = new Set([root])
  for (const parent of found)
    for (const child of children.get(parent) ?? []) found.add(child)
  return found.size - 1
}

export async function deletionImpact(
  db: WorkspaceDatabase,
  row: Project | Wbs,
): Promise<DeletionImpact> {
  const projectId = 'projectId' in row ? row.projectId : row.id
  const liveTasks = (await db.all('wbs')).filter(
    (task) => task.projectId === projectId && !task.deletedAt,
  )
  const processes = await db.all('processes')
  const active = processes.filter(
    (process) => process.projectId === projectId && !process.deletedAt,
  )
  const common = { version: row.version, deleted: Boolean(row.deletedAt) }
  if (!('projectId' in row)) {
    const published = (await db.all('masters')).filter(
      (master) => master.status === 'published' && !master.deletedAt,
    )
    const policy = published.find((master) => master.kind === 'version-policy')
    const cascade = policy?.values.projectDeletion === 'cascade'
    const batch = row.deletedAt ? await deletionBatch(db, row) : []
    // A number may have been reused while the project was deleted. Only
    // return the affected project's own number, never another project's data.
    const globalCodes =
      published.find((master) => master.kind === 'progress-policy')?.values
        .duplicateCode === 'all-projects'
    if (globalCodes && batch.length) {
      const numbers = new Set(
        processes
          .filter(
            (process) => !process.deletedAt && process.projectId !== projectId,
          )
          .map((process) => process.code.trim())
          .filter(Boolean),
      )
      const restoring = new Set(batch.map(({ id }) => id))
      const duplicate = processes.find(
        (process) =>
          process.projectId === projectId &&
          restoring.has(process.id) &&
          numbers.has(process.code.trim()),
      )
      if (duplicate)
        return {
          ...common,
          processes: active.length + batch.length,
          tasks: liveTasks.length,
          dependents: 0,
          blockedBy: 'duplicate-process-code',
          duplicateCode: duplicate.code.trim(),
        }
    }
    return {
      ...common,
      processes: active.length + batch.length,
      tasks: liveTasks.length,
      dependents: 0,
      blockedBy:
        !row.deletedAt && active.length && !cascade
          ? 'project-has-processes'
          : undefined,
    }
  }
  const tasks = descendants(liveTasks, row.id)
  const dependents = liveTasks.filter((task) =>
    task.dependencies?.includes(row.id),
  ).length
  const linked = new Set(row.processIds)
  const linkedProcesses = active.filter(
    (process) => process.wbsId === row.id || linked.has(process.id),
  ).length
  const unavailable = [row.parentId, ...(row.dependencies ?? [])].some(
    (id) => id && !liveTasks.some((task) => task.id === id),
  )
  return {
    ...common,
    tasks,
    processes: linkedProcesses,
    dependents,
    blockedBy: row.deletedAt
      ? unavailable
        ? 'missing-task-reference'
        : undefined
      : tasks
        ? 'has-children'
        : linkedProcesses || dependents
          ? 'in-use'
          : undefined,
  }
}

// A project is restored as a unit. Keep its internal links, alerts and WBS
// intact, and never restore a process removed before the project was deleted.
export async function setProjectProcessesDeleted(
  db: WorkspaceDatabase,
  project: Project,
  deletedAt: string | null,
  record: (
    before: Process,
    after: Process,
    action: 'delete' | 'restore',
  ) => Promise<void>,
) {
  const key = batchKey(project)
  if (deletedAt) {
    const batch: DeletedProcess[] = []
    for (const before of await db.all('processes')) {
      if (before.projectId !== project.id || before.deletedAt) continue
      const after = touch({ ...before, deletedAt })
      await db.put('processes', after)
      await record(before, after, 'delete')
      batch.push({ id: after.id, version: after.version })
    }
    await db.metadata.put({ key, value: batch })
    return
  }
  for (const saved of await deletionBatch(db, project)) {
    const before = await db.read('processes', saved.id)
    if (
      !before ||
      before.projectId !== project.id ||
      before.deletedAt !== project.deletedAt ||
      before.version !== saved.version
    )
      throw problem(409, 'stale-change-set')
    const after = touch({ ...before, deletedAt: null })
    await db.put('processes', after)
    await record(before, after, 'restore')
  }
  await db.metadata.delete(key)
}
