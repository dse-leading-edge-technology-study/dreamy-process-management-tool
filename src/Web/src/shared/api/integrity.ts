import type {
  ChangeDiff,
  Master,
  Process,
  ProcessEntryPolicy,
  Resource,
  Version,
} from './types'
import { problem } from './errors'
import { collidesWithStandardField } from './attributes'

export function assertAcyclic(edges: [string, string][], code: string) {
  const successors = new Map<string, string[]>()
  for (const [from, to] of edges)
    successors.set(from, [...(successors.get(from) ?? []), to])
  const complete = new Set<string>(),
    active = new Set<string>()
  const visit = (id: string) => {
    if (active.has(id)) throw problem(422, code)
    if (complete.has(id)) return
    active.add(id)
    for (const next of successors.get(id) ?? []) visit(next)
    active.delete(id)
    complete.add(id)
  }
  for (const id of successors.keys()) visit(id)
}
const validDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
const optionalNumber = (value: number | null) =>
  value === null || (Number.isFinite(value) && value >= 0)
function unique(id: string, ids: Set<string>, code: string) {
  if (!id || ids.has(id)) throw problem(422, code)
  ids.add(id)
}

export function processEntryPolicy(
  masters: readonly Master[],
): ProcessEntryPolicy {
  const values = masters.find(
    (row) =>
      row.kind === 'progress-policy' &&
      row.status === 'published' &&
      !row.deletedAt,
  )?.values
  const { duplicateCode, blankCode, progressSync, completionDate } =
    values ?? {}
  // Older workspaces may have none or just some of these settings.
  return {
    duplicateCode:
      duplicateCode === 'all-projects' || duplicateCode === 'warn-duplicate'
        ? duplicateCode
        : 'same-project',
    blankCode:
      blankCode === 'require-code' || blankCode === 'allow-blank'
        ? blankCode
        : 'auto-code',
    progressSync:
      progressSync === 'warn-status' || progressSync === 'keep-status'
        ? progressSync
        : 'sync-status',
    completionDate:
      completionDate === 'recommend-end' ? completionDate : 'require-end',
  }
}
export function assignProcessCode(
  process: Process,
  processes: Process[],
  policy: ProcessEntryPolicy,
) {
  const siblings = processes.filter(
    (row) =>
      !row.deletedAt &&
      (row.projectId === process.projectId ||
        policy.duplicateCode === 'all-projects') &&
      row.id !== process.id,
  )
  process.code = process.code.trim()
  if (!process.code) {
    if (policy.blankCode === 'allow-blank') return
    if (policy.blankCode === 'require-code')
      throw problem(422, 'process-code-required', { code: ['required'] })
    const used = new Set(siblings.map((row) => row.code.trim()))
    let next = 1
    do {
      process.code = 'P-' + String(next++).padStart(4, '0')
    } while (used.has(process.code))
  }
  const duplicate = siblings.find((row) => row.code.trim() === process.code)
  if (duplicate && policy.duplicateCode !== 'warn-duplicate')
    throw codeConflict(process, duplicate)
}

function codeConflict(process: Process, duplicate: Process) {
  // A globally reserved number must not expose names from private projects.
  return problem(422, 'duplicate-process-code', {
    code: duplicate.projectId === process.projectId ? [duplicate.name] : [],
    processCode: [process.code.trim()],
  })
}

function validateCompletion(process: Process, policy: ProcessEntryPolicy) {
  if (process.status === 'completed') {
    if (policy.completionDate === 'require-end' && !process.actualEndDate)
      throw problem(422, 'completion-date-required', {
        actualEndDate: ['required'],
      })
    if (policy.progressSync === 'sync-status' && process.progress !== 100)
      throw problem(422, 'completion-progress', {
        progress: ['completion-progress'],
      })
  }
  if (
    policy.progressSync === 'sync-status' &&
    process.status === 'not-started' &&
    process.progress === 100
  )
    throw problem(422, 'progress-status', { status: ['progress-status'] })
}

// Approval may follow a policy change or a number reservation in a different
// project. Check the entire result before writing the first row. A swap of
// two codes is valid, and approval must never rewrite a reviewed code.
export function validateProposedEntries(
  diffs: readonly ChangeDiff[],
  stored: Process[],
  policy: ProcessEntryPolicy,
) {
  const changed = new Set(diffs.map((diff) => diff.entityId))
  const reservations = new Map<string, Process>()
  const key = (row: Process) =>
    policy.duplicateCode === 'all-projects'
      ? row.code.trim()
      : JSON.stringify([row.projectId, row.code.trim()])
  for (const row of stored) {
    if (!row.deletedAt && !changed.has(row.id)) reservations.set(key(row), row)
  }
  for (const diff of diffs) {
    const after = diff.after as Process | null
    if (!after || after.deletedAt) continue
    if (!after.code.trim()) {
      if (policy.blankCode !== 'allow-blank')
        throw problem(422, 'process-code-required', { code: ['required'] })
    } else if (policy.duplicateCode !== 'warn-duplicate') {
      const number = key(after)
      const duplicate = reservations.get(number)
      if (duplicate) throw codeConflict(after, duplicate)
      reservations.set(number, after)
    }
    validateCompletion(after, policy)
  }
}

export function validateProcessCollections(
  process: Process,
  processes: Process[],
  versions: Version[],
  resources: Resource[],
  userIds: string[],
  policy: ProcessEntryPolicy,
) {
  validateCompletion(process, policy)
  const ids = new Set<string>(),
    links = new Set<string>()
  for (const relation of process.relationships ?? []) {
    unique(relation.id, ids, 'invalid-relationship')
    const key = `${relation.kind}:${relation.targetProcessId}:${relation.targetVersionId}`
    if (
      ![
        'baseline',
        'reference',
        'derived',
        'successor',
        'related',
        'upper',
        'lower',
      ].includes(relation.kind) ||
      links.has(key) ||
      (relation.kind === 'baseline' && !relation.targetVersionId)
    )
      throw problem(422, 'invalid-relationship')
    links.add(key)
    if (relation.targetVersionId) {
      const version = versions.find(
        (version) => version.id === relation.targetVersionId,
      )
      if (
        !version ||
        !version.snapshot.processes.some(
          (target) => target.id === relation.targetProcessId,
        )
      )
        throw problem(404, 'not-found')
      if (version.projectId !== process.projectId)
        throw problem(422, 'cross-project-reference')
    } else {
      const target = processes.find(
        (target) => target.id === relation.targetProcessId,
      )
      if (!target) throw problem(404, 'not-found')
      if (target.projectId !== process.projectId)
        throw problem(422, 'cross-project-reference')
      if (target.id === process.id) throw problem(422, 'relationship-cycle')
    }
  }
  const rows = [...processes.filter((row) => row.id !== process.id), process]
  assertAcyclic(
    rows
      .filter((row) => row.parentId)
      .map((row) => [row.id, row.parentId!] as [string, string]),
    'invalid-hierarchy',
  )
  const hierarchy: [string, string][] = [],
    successors: [string, string][] = [],
    derived: [string, string][] = []
  for (const row of rows) {
    if (row.parentId) hierarchy.push([row.id, row.parentId])
    for (const id of row.dependencies) successors.push([id, row.id])
    for (const relation of row.relationships ?? []) {
      if (relation.targetVersionId) continue
      if (relation.kind === 'upper')
        hierarchy.push([row.id, relation.targetProcessId])
      if (relation.kind === 'lower')
        hierarchy.push([relation.targetProcessId, row.id])
      if (relation.kind === 'successor')
        successors.push([row.id, relation.targetProcessId])
      if (relation.kind === 'derived')
        derived.push([row.id, relation.targetProcessId])
    }
  }
  for (const edges of [hierarchy, successors, derived])
    assertAcyclic(edges, 'relationship-cycle')
  const allocationIds = new Set<string>()
  for (const allocation of process.resourceAllocations ?? []) {
    unique(allocation.id, allocationIds, 'invalid-allocation')
    const resource = resources.find(
      (resource) => resource.id === allocation.resourceId,
    )
    if (!resource) throw problem(404, 'not-found')
    if (resource.projectId && resource.projectId !== process.projectId)
      throw problem(422, 'cross-project-reference')
    if (
      !['main', 'sub'].includes(allocation.role) ||
      ![
        allocation.requiredPersons,
        allocation.requiredMachines,
        allocation.plannedEffort,
        allocation.allocationRate,
      ].every(optionalNumber)
    )
      throw problem(422, 'invalid-allocation')
    if (
      allocation.unit !== null &&
      (allocation.unit !== process.unit || allocation.unit !== resource.unit)
    )
      throw problem(422, 'unit-mismatch')
    if (
      (allocation.effectiveStartDate !== null &&
        !validDate(allocation.effectiveStartDate)) ||
      (allocation.effectiveEndDate !== null &&
        !validDate(allocation.effectiveEndDate)) ||
      (allocation.effectiveStartDate &&
        allocation.effectiveEndDate &&
        allocation.effectiveStartDate > allocation.effectiveEndDate)
    )
      throw problem(422, 'invalid-allocation-period')
    if (
      allocation.assigneeIds.some((id) => !userIds.includes(id)) ||
      (allocation.responsibleId && !userIds.includes(allocation.responsibleId))
    )
      throw problem(422, 'invalid-assignee')
  }
}

function validateCalendar(
  master: Master,
  masters: Master[],
  resources: Resource[],
) {
  const details = master.calendarDetails
  const holidays = new Set(master.holidays)
  const working = new Set(details?.workingDates)
  if (
    holidays.size !== master.holidays.length ||
    (details &&
      (master.kind !== 'calendar' ||
        working.size !== details.workingDates.length ||
        details.workingDates.some((date) => holidays.has(date)) ||
        Object.keys(details.holidayNames).some((date) => !holidays.has(date)) ||
        Object.keys(details.overtime).some((date) => !working.has(date))))
  )
    throw problem(422, 'validation-failed', {
      calendarDetails: ['invalid-value'],
    })
  if (!details?.leave.length) return

  const people = new Set(
    resources
      .filter((row) => row.kind === 'user' && row.calendarId === master.id)
      .map((row) => row.id),
  )
  // An existing person may have moved to another calendar or out of scope.
  // Preserve old leave, but only allow new entries for eligible people.
  const prior = masters.find((row) => row.id === master.id)
  const retained = new Map(
    (prior?.draft?.calendarDetails ?? prior?.calendarDetails)?.leave.map(
      ({ resourceId, date, name }) => [date + ':' + resourceId, name],
    ),
  )
  const seen = new Set<string>()
  for (const { date, resourceId, name } of details.leave) {
    const key = date + ':' + resourceId
    unique(key, seen, 'validation-failed')
    if (!people.has(resourceId) && retained.get(key) !== name)
      throw problem(422, 'calendar-resource')
  }
}

export function validateMasterCollections(
  master: Master,
  masters: Master[],
  resources: Resource[],
  userIds: string[],
  projectIds: string[],
) {
  if (master.kind === 'calendar' || master.calendarDetails)
    validateCalendar(master, masters, resources)
  if (
    master.kind === 'attribute' &&
    (master.definitions ?? master.schema ?? []).some(collidesWithStandardField)
  )
    throw problem(422, 'attribute-standard-field')
  const children = new Set<string>()
  const fields = (value: Master) =>
    value.inputDefinitions ?? value.definitions ?? value.schema ?? []
  for (const child of master.children ?? []) {
    unique(child.id, children, 'invalid-template-child')
    const target = masters.find((target) => target.id === child.templateId)
    if (!target || target.kind !== 'template') throw problem(404, 'not-found')
    if (
      !['child', 'reference'].includes(child.relationship) ||
      !optionalNumber(child.quantity)
    )
      throw problem(422, 'invalid-template-child')
    if (
      (child.sourceField === null) !== (child.targetField === null) ||
      (child.sourceField &&
        !fields(master).some((field) => field.id === child.sourceField)) ||
      (child.targetField &&
        !fields(target).some((field) => field.id === child.targetField))
    )
      throw problem(422, 'invalid-field-mapping')
  }
  const templates = [...masters.filter((row) => row.id !== master.id), master]
  assertAcyclic(
    templates.flatMap((row) =>
      (row.children ?? []).map(
        (child) => [row.id, child.templateId] as [string, string],
      ),
    ),
    'template-cycle',
  )
  const relations = new Set<string>()
  for (const relation of master.resourceRelations ?? []) {
    unique(relation.id, relations, 'invalid-resource-relation')
    if (
      !resources.some((resource) => resource.id === relation.targetResourceId)
    )
      throw problem(404, 'not-found')
    if (
      !['contains', 'member', 'concurrent'].includes(relation.kind) ||
      (relation.kind !== 'contains' && !relation.userId) ||
      (relation.userId && !userIds.includes(relation.userId))
    )
      throw problem(422, 'invalid-resource-relation')
  }
  const edges: [string, string][] = resources
    .filter((resource) => resource.parentId)
    .map((resource) => [resource.parentId!, resource.id])
  for (const resource of resources)
    for (const relation of resource.resourceRelations ?? [])
      if (relation.kind === 'contains')
        edges.push([resource.id, relation.targetResourceId])
  for (const row of templates)
    for (const relation of row.resourceRelations ?? [])
      if (relation.kind === 'contains')
        edges.push([row.id, relation.targetResourceId])
  assertAcyclic(edges, 'resource-cycle')
  const exceptions = new Set<string>()
  const roleIds = new Set([
    'employee',
    'guest',
    'admin',
    'approver',
    'viewer',
    'contributor',
    'planner',
    'department-manager',
    'master-manager',
    'version-manager',
    'system-admin',
    ...masters
      .filter((row) => row.kind === 'role')
      .flatMap((row) => [row.id, row.code, String(row.values.roleCode ?? '')]),
  ])
  const processTypeIds = masters
    .filter((row) => row.kind === 'process-type')
    .flatMap((row) => [row.id, row.code])
  for (const exception of master.exceptions ?? []) {
    unique(exception.code, exceptions, 'invalid-exception')
    if (
      !exception.names.ja.trim() ||
      !exception.names.en.trim() ||
      !['actual-release', 'fixed-release', 'draft-promotion'].includes(
        exception.operation,
      ) ||
      [
        exception.enabled,
        exception.approvalRequired,
        exception.reasonRequired,
      ].some((value) => typeof value !== 'boolean') ||
      exception.roleIds.some((id) => !roleIds.has(id)) ||
      exception.projectIds.some((id) => !projectIds.includes(id)) ||
      exception.processTypeIds.some((id) => !processTypeIds.includes(id))
    )
      throw problem(422, 'invalid-exception')
  }
}
