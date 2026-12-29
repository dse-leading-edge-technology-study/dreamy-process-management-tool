import { masterDefinitions } from './catalog'
import type { WorkspaceDatabase } from './database'
import type {
  AttributeValue,
  FieldDefinition,
  LocalizedName,
  Master,
  MasterKind,
  Project,
  Resource,
  User,
} from './types'

export type SettingKind =
  | MasterKind
  | 'project'
  | 'terminology'
  | 'resource-hierarchy'
  | 'process-icons'
export type SettingTarget = { kind: SettingKind; id: string }
export type SettingAction =
  'create' | 'edit' | 'draft' | 'publish' | 'delete' | 'restore'
export type SettingField = {
  field: string
  label?: LocalizedName
  before: AttributeValue
  after: AttributeValue
  beforeName?: LocalizedName
  afterName?: LocalizedName
}
export type SettingEvent = {
  id: string
  target: SettingTarget
  names?: LocalizedName
  code?: string
  action: SettingAction
  actorId: string
  actorName: string
  occurredAt: string
  fields: SettingField[]
}
export interface RecordedEvent extends SettingEvent {
  scopes: string[]
}
export const settingsPrefix = 'settings-history:'

export function mayReadHistory(
  user: User | null | undefined,
  allowMasterManagers = true,
) {
  if (!user?.roles.length || user.roles.includes('guest')) return false
  const roles = user.basicRoles
  if (!roles) return user.roles.includes('admin')
  return (
    roles.includes('system-admin') ||
    (allowMasterManagers && roles.includes('master-manager'))
  )
}

export function historyStart(values: Master['values'], today = new Date()) {
  const configured = Number(values.auditRetentionYears)
  const years =
    Number.isSafeInteger(configured) && configured > 0 && configured <= 9999
      ? configured
      : 10
  const since = new Date(today)
  since.setUTCFullYear(Math.max(1, since.getUTCFullYear() - years))
  // Feb 29 falls on Feb 28 in a non-leap cutoff year.
  if (since.getUTCMonth() !== today.getUTCMonth()) since.setUTCDate(0)
  return since.toISOString()
}

// Store only the changed scalar values. Do not copy credentials, user-specific
// picker options, API payloads or other unrelated settings into history.
function scalarFields(
  value: unknown,
  prefix = '',
  fields = new Map<string, AttributeValue>(),
) {
  if (
    value === null ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    fields.set(prefix, value)
  } else if (typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (/secret|password|credential|accessToken|apiKey|privateKey/i.test(key))
        continue
      if (!prefix && ['id', 'version', 'updatedAt', 'deletedAt'].includes(key))
        continue
      if (key === 'options' && prefix.startsWith('schema.')) continue
      scalarFields(item, prefix ? prefix + '.' + key : key, fields)
    }
  }
  return fields
}

export function changedSettings(
  before: unknown,
  after: unknown,
  definitions: FieldDefinition[] = [],
): SettingField[] {
  const left = scalarFields(before)
  const right = scalarFields(after)
  const fields: SettingField[] = []
  for (const key of new Set([...left.keys(), ...right.keys()])) {
    const previous = left.get(key) ?? null
    const next = right.get(key) ?? null
    if (previous === next) continue
    const definition = key.startsWith('values.')
      ? definitions.find((item) => item.id === key.slice('values.'.length))
      : undefined
    const label = (value: AttributeValue) =>
      definition?.options?.find((option) => option.code === value)?.names
    fields.push({
      field: key,
      label: definition?.names,
      before: previous,
      after: next,
      beforeName: label(previous),
      afterName: label(next),
    })
  }
  return fields
}

export async function recordSetting(
  db: WorkspaceDatabase,
  user: User,
  target: SettingTarget,
  before: unknown,
  after: unknown,
  options: {
    action?: SettingAction
    names?: LocalizedName
    code?: string
    scopes?: string[]
    definitions?: FieldDefinition[]
    resources?: ReadonlyMap<string, Resource>
  } = {},
) {
  const fields = changedSettings(before, after, options.definitions)
  if (target.kind === 'calendar' && options.resources) {
    for (const field of fields) {
      if (!/^calendarDetails\.leave\.\d+\.resourceId$/.test(field.field))
        continue
      if (typeof field.before === 'string')
        field.beforeName = options.resources.get(field.before)?.names
      if (typeof field.after === 'string')
        field.afterName = options.resources.get(field.after)?.names
    }
  }
  const action = options.action ?? 'edit'
  if (!fields.length && (action === 'edit' || action === 'draft')) return
  const event: RecordedEvent = {
    id: crypto.randomUUID(),
    target,
    action,
    fields,
    names: options.names,
    code: options.code,
    scopes: options.scopes ?? [],
    actorId: user.id,
    actorName: user.name,
    occurredAt: new Date().toISOString(),
  }
  // append only, in the same transaction as the setting itself
  await db.metadata.add({ key: settingsPrefix + event.id, value: event })
}

function masterState(master: Master, draft: boolean) {
  const state = draft ? { ...master, ...master.draft } : master
  return {
    code: state.code,
    names: state.names,
    description: state.description,
    status: state.status,
    values: draft ? (master.draftValues ?? state.values) : state.values,
    unit: state.unit,
    holidays: state.holidays,
    workingWeekdays: state.workingWeekdays,
    calendarDetails: state.calendarDetails,
    definitions: state.definitions,
    inputDefinitions: state.inputDefinitions,
    children: state.children,
    resourceRelations: state.resourceRelations,
    exceptions: state.exceptions,
  }
}

function projectState(row: Project) {
  return {
    code: row.code,
    names: row.names,
    description: row.description,
    customer: row.customer,
    status: row.status,
    startDate: row.startDate,
    endDate: row.endDate,
    ownerId: row.ownerId,
    memberIds: row.memberIds,
    calendarId: row.calendarId,
    progress: row.progress,
    tags: row.tags,
    department: row.department,
    attributes: row.attributes,
    orderNumbers: row.orderNumbers,
    productionNumbers: row.productionNumbers,
  }
}

export async function recordEntitySetting(
  db: WorkspaceDatabase,
  user: User,
  resource: 'projects' | 'masters' | 'resources',
  current: Project | Master | Resource,
  resourceScope: (master: Master) => string | null | undefined,
  resources: ReadonlyMap<string, Resource>,
) {
  const id = current.id
  const previous = await db.read(resource, id)
  const action: SettingAction = !previous
    ? 'create'
    : current.deletedAt
      ? 'delete'
      : previous.deletedAt
        ? 'restore'
        : 'edit'
  const context = { action, names: current.names, code: current.code }
  if (resource === 'projects') {
    return recordSetting(
      db,
      user,
      { kind: 'project', id },
      previous && projectState(previous as Project),
      projectState(current as Project),
      { ...context, scopes: [id] },
    )
  }
  if (resource === 'resources') {
    const scopes = [
      (previous as Resource | undefined)?.projectId,
      (current as Resource).projectId,
    ]
    return recordSetting(
      db,
      user,
      { kind: 'resource', id },
      previous,
      current,
      {
        ...context,
        scopes: scopes.filter((value): value is string => Boolean(value)),
      },
    )
  }
  const prior = previous as Master | undefined
  const master = current as Master
  const draft = Boolean(
    master.draft || master.draftValues || master.status === 'draft',
  )
  const published =
    !draft &&
    master.status === 'published' &&
    (prior?.draft || prior?.draftValues || prior?.status !== 'published')
  const operation =
    action !== 'edit'
      ? action
      : draft
        ? 'draft'
        : published
          ? 'publish'
          : 'edit'
  const scopes = new Set<string>()
  if (master.kind === 'resource') {
    for (const row of [prior, master]) {
      if (!row) continue
      for (const scope of [
        resourceScope(row),
        row.values.projectId,
        row.draftValues?.projectId,
        row.draft?.values?.projectId,
      ])
        if (typeof scope === 'string' && scope) scopes.add(scope)
    }
  }
  const definition = masterDefinitions().find((row) => row.kind === master.kind)
  const state = masterState(master, draft)
  const before = prior && masterState(prior, draft)
  for (const row of [before, state]) {
    for (const { resourceId } of row?.calendarDetails?.leave ?? []) {
      const scope = resources.get(resourceId)?.projectId
      if (scope) scopes.add(scope)
    }
  }
  if (before) {
    before.values = { ...definition?.defaults, ...before.values }
    state.values = { ...definition?.defaults, ...state.values }
  }
  await recordSetting(db, user, { kind: master.kind, id }, before, state, {
    action: operation,
    names: state.names,
    code: state.code,
    scopes: [...scopes],
    resources,
    definitions: master.draft?.schema ?? master.schema ?? definition?.fields,
  })
}
