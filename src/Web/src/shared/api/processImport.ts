import { movedAllocations } from './allocationDates'
import type { AttributeValue, JobRow, Process, Project } from './types'

// An explicit ID must never fall back to a different process with the same
// code. Check the workbook again at commit and when repairing failed rows.
export function checkImportColumns(
  rows: JobRow[],
  project: Project,
  live: Process[],
) {
  const byId = new Map(live.map((process) => [process.id, process]))
  const byCode = new Map<string, Process[]>()
  for (const process of live) {
    const code = process.code.trim()
    const matches = byCode.get(code) ?? []
    matches.push(process)
    byCode.set(code, matches)
  }
  const seen = new Map<string, JobRow>()
  for (const row of rows) {
    if (row.status !== 'valid') continue
    const { values, errors } = row
    const code = typeof values.code === 'string' ? values.code.trim() : ''
    const matches = code ? (byCode.get(code) ?? []) : []
    const existing = values.id ? byId.get(String(values.id)) : matches[0]
    const creating = values.action === 'add' || values.action === 'create'
    if (
      values.action &&
      !['add', 'create', 'update', 'delete'].includes(String(values.action))
    )
      errors.action = ['field']
    if (
      (values.id || values.action === 'update' || values.action === 'delete') &&
      !existing
    )
      errors.id = ['not-found']
    if (
      (creating && existing) ||
      matches.some((match) => match.id !== existing?.id)
    )
      errors.code = ['duplicate-code']
    if (values.action !== 'delete' && 'code' in values && !code)
      errors.code = ['required']
    if (existing && existing.version !== values.version)
      errors.version = ['version-conflict']
    if (
      existing &&
      (existing.fixed || existing.actualStartDate || existing.actualEndDate)
    )
      errors.startDate = ['protected-process']
    if (
      (values.projectId != null || (existing && 'projectId' in values)) &&
      values.projectId !== project.id
    )
      errors.projectId = ['read-only']
    for (const key of ['source', 'generationKey'] as const) {
      if (key in values && values[key] !== (existing?.[key] ?? null))
        errors[key] = ['read-only']
    }
    if (
      values.progress != null &&
      (typeof values.progress !== 'number' ||
        values.progress < 0 ||
        values.progress > 100)
    )
      errors.progress = ['number']
    if (
      values.status != null &&
      !['not-started', 'in-progress', 'completed', 'blocked'].includes(
        String(values.status),
      )
    )
      errors.status = ['field']
    if (
      existing?.resourceAllocations?.length &&
      typeof values.resourceIds === 'string' &&
      JSON.stringify(JSON.parse(values.resourceIds)) !==
        JSON.stringify(existing.resourceIds)
    )
      errors.resourceIds = ['read-only']
    if (values.action !== 'delete' && existing) {
      for (const key of [
        'dependencies',
        'resourceIds',
        'assigneeIds',
        'attributes',
      ] as const)
        if (values[key] === null && Object.keys(existing[key]).length)
          errors[key] = ['json']

      for (const key of [
        'status',
        'progress',
        'fixed',
        'milestone',
        'calendarId',
        'unit',
        'order',
      ] as const)
        if (values[key] === null) errors[key] = ['required']
    }
    if (Object.keys(errors).length) {
      row.status = 'failed'
      continue
    }
    for (const key of [
      existing && 'id:' + existing.id,
      code && 'code:' + code,
    ]) {
      if (!key) continue
      const previous = seen.get(key)
      if (previous) {
        const field = key.startsWith('id:') ? 'id' : 'code'
        row.status = previous.status = 'failed'
        row.errors[field] = previous.errors[field] = [
          field === 'id' ? 'duplicate' : 'duplicate-code',
        ]
      } else seen.set(key, row)
    }
    row.before = existing ?? null
  }
}

// A valid delete must not leave references outside the submitted rows.
// If a deletion fails, that row stays live, so its own links must be checked
// in turn. Inserts and edits can be rejected later by the full API validators.
export function checkImportedDeletes(rows: JobRow[], live: Process[]) {
  const removing = new Map<string, JobRow>()
  const updates = new Map<string, JobRow['values']>()
  for (const row of rows) {
    if (row.status !== 'valid' || !row.before) continue
    if (row.values.action === 'delete') removing.set(row.before.id, row)
    else updates.set(row.before.id, row.values)
  }
  if (!removing.size) return
  const retained = new Set(live.filter((row) => !removing.has(row.id)))
  for (const process of retained) {
    const values = updates.get(process.id)
    const parent =
      values && 'parentId' in values ? values.parentId : process.parentId
    const dependencies: string[] =
      typeof values?.dependencies === 'string'
        ? JSON.parse(values.dependencies)
        : process.dependencies
    const references = [
      parent,
      ...dependencies,
      ...(process.relationships ?? [])
        .filter((link) => !link.targetVersionId)
        .map((link) => link.targetProcessId),
    ]
    for (const id of references) {
      if (typeof id !== 'string') continue
      const removal = removing.get(id)
      if (!removal?.before) continue
      removing.delete(id)
      removal.status = 'failed'
      removal.errors.action = ['process-in-use']
      retained.add(removal.before)
    }
  }
}

export function importedProcess(
  base: Process,
  values: JobRow['values'],
  keepDates = false,
): Process {
  const name = String(values.name).trim()
  // Structured values have already been checked by importRows.
  const ids = (
    key: 'dependencies' | 'assigneeIds' | 'resourceIds',
  ): string[] =>
    typeof values[key] === 'string' ? JSON.parse(values[key]) : base[key]
  const dependencies = ids('dependencies')
  const dates = {
    startDate: String(values.startDate),
    endDate: String(values.endDate),
  }
  const nullable = (
    key: 'actualStartDate' | 'actualEndDate' | 'parentId' | 'wbsId',
  ) => (key in values ? (values[key] as string | null) : base[key])
  return {
    ...base,
    name,
    names: name === base.name ? base.names : { ja: name, en: name },
    code: typeof values.code === 'string' ? values.code.trim() : base.code,
    description:
      'description' in values
        ? String(values.description ?? '')
        : base.description,
    parentId: nullable('parentId'),
    wbsId: nullable('wbsId'),
    order: (values.order ?? base.order) as number,
    status: (values.status ?? base.status) as Process['status'],
    ...dates,
    ...(base.resourceAllocations?.length
      ? { resourceAllocations: movedAllocations(base, dates, keepDates) }
      : {}),
    actualStartDate: nullable('actualStartDate'),
    actualEndDate: nullable('actualEndDate'),
    fixed: (values.fixed ?? base.fixed) as boolean,
    progress: (values.progress ?? base.progress) as number,
    effort:
      values.effort === undefined
        ? base.effort
        : (values.effort as number | null),
    unit: (values.unit ?? base.unit) as string,
    resourceIds: ids('resourceIds'),
    assigneeIds: ids('assigneeIds'),
    dependencies,
    dependencyLinks: base.dependencyLinks?.filter((link) =>
      dependencies.includes(link.processId),
    ),
    milestone: (values.milestone ?? base.milestone) as boolean,
    calendarId: (values.calendarId ?? base.calendarId) as string,
    attributes:
      typeof values.attributes === 'string'
        ? (JSON.parse(values.attributes) as Record<string, AttributeValue>)
        : base.attributes,
  }
}
