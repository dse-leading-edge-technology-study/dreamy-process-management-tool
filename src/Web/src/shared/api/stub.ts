import { deletionImpact, setProjectProcessesDeleted } from './deletionImpact'
import { searchWorkspace } from './workspaceSearch'
import type {
  AttachmentInput,
  AttributeValue,
  CalendarDetails,
  CapacityResult,
  Change,
  ChangeDiff,
  Collection,
  CreateInput,
  DecideChangeInput,
  DuplicateProcessInput,
  Entity,
  ExportInput,
  GenerationInput,
  ImportInput,
  Job,
  JobRow,
  ListFilters,
  Preferences,
  Process,
  Project,
  ResourceMap,
  IntegrationDefinition,
  MasterDefinition,
  MasterPublicationInput,
  MasterTrial,
  OperationReceipt,
  ProcessIconSettings,
  ProcessMetadata,
  ProjectSummary,
  ProjectMetadata,
  ResourceName,
  RestoreInput,
  SchedulePreviewInput,
  Session,
  SubmitChangeInput,
  UpdateInput,
  User,
  WbsMetadata,
  WorkspaceApi,
  WorkspaceSearchInput,
  BasicRole,
  MasterKind,
  MasterCapabilities,
  ProcessHistory,
  PlanDraft,
  PlanDraftPolicy,
  ConfiguredException,
  FieldDefinition,
  ProcessRelationKind,
  Version,
  Master,
  Resource,
  ResourceHierarchy,
  ResourceKind,
  Terminology,
} from './types'
import {
  inspectPlan,
  inspectionErrors,
  scopedInspection,
} from './planInspection'
import { ApiError, problem } from './errors'
import { WorkspaceDatabase, touch } from './database'
import {
  settingsPrefix,
  recordSetting,
  recordEntitySetting,
  historyStart,
  mayReadHistory,
  type RecordedEvent,
  type SettingEvent,
} from './settingsHistory'
import {
  isProcessIcon,
  publishedProcessTypes,
  validIconSettings,
} from './processIcons'
import { scheduleCalendar, workingDayPredicate } from './schedule'
import { walkProcessHierarchy } from '../lib/processHierarchy'
import { wbsNumberChanges } from './wbsNumbering'
import { isResourceKind, machine } from './resourceLevels'
import * as allocationDates from './allocationDates'
import { readHierarchy, saveHierarchy } from './resourceSettings'
import { defaultPreferences, syntheticUser } from './seed'
import {
  approvalAccess,
  ownApprovalRule,
  validateApproval,
} from './approvalPolicy'
import { defaultTerminology, terminologyLimit } from '../i18n/terminology'
import { basicRoleDefinitions, masterDefinitions } from './catalog'
import {
  assignProcessCode,
  processEntryPolicy,
  validateProposedEntries,
  validateMasterCollections,
  validateProcessCollections,
} from './integrity'
import { alertStatuses } from './alertStatuses'
import { evaluateArithmetic } from './expression'
import { toDateOnly } from '../lib/dateOnly'
import { currentSummaryAlerts } from '../lib/summaryAlerts'
import { currentDelayDays, processDelayDays } from '../lib/processDelay'
import { projectListSettings, projectRisks } from './projectRisk'
import { validateEntityShape } from './validation'
import {
  allocateEffort,
  aggregateProgress,
  rollupProcesses,
  summarizeLeafEffort,
  type ProcessRollup,
} from './planning'
import {
  checkImportColumns,
  checkImportedDeletes,
  importedProcess,
} from './processImport'
import { expandTemplate } from './template'
import {
  attributeValueIssue,
  collidesWithStandardField,
  inheritedProcessAttributes,
  publishedAttributes,
  withInheritedAttributes,
} from './attributes'

export interface StubScenario {
  attachmentScan?: 'clean' | 'pending' | 'rejected' | 'failed'
  masterCapabilities?: Partial<Record<MasterKind, Partial<MasterCapabilities>>>
  basicRoles?: BasicRole[]
  delayMs?: number
  failure?: 'network' | 'validation' | 'unknown'
  empty?: boolean
  roles?: User['roles']
  projectIds?: string[]
  expired?: boolean
}
export interface StubOptions {
  databaseName?: string
  scenario?: StubScenario
}
export interface StubApi extends WorkspaceApi {
  getProjectCapacity: NonNullable<WorkspaceApi['getProjectCapacity']>
  setScenario(scenario: StubScenario): void
  dispose(): Promise<void>
}
const now = () => new Date().toISOString()
function stableJson(value: unknown): string {
  const normalize = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(normalize)
    if (input && typeof input === 'object')
      return Object.fromEntries(
        Object.entries(input)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, item]) => [key, normalize(item)]),
      )
    return input
  }
  return JSON.stringify(normalize(value))
}
const entityBase = (id: string = crypto.randomUUID()): Entity => ({
  id,
  version: 1,
  updatedAt: now(),
  deletedAt: null,
})
function field(entity: object, key: string): unknown {
  if (
    key === 'progress' &&
    'progressDisplay' in entity &&
    entity.progressDisplay
  )
    return (entity as Project).progressDisplay!.value
  if (key.startsWith('attributes.'))
    return (entity as { attributes?: Record<string, AttributeValue> })
      .attributes?.[key.slice(11)]
  return (entity as unknown as Record<string, unknown>)[key]
}
function editedFields(previous: Entity, current: Entity) {
  const excluded = new Set([
    'id',
    'version',
    'updatedAt',
    'deletedAt',
    'permissions',
    'aggregated',
    'progressUnset',
    'manualProgress',
    'plannedApportionedEffort',
    'keyPlans',
    'defaultBarColor',
    'remainingEffort',
    'progressDisplay',
    'risk',
  ])
  const fields: string[] = []
  for (const key of new Set([
    ...Object.keys(previous),
    ...Object.keys(current),
  ])) {
    if (excluded.has(key)) continue
    const before = field(previous, key)
    const after = field(current, key)
    if (stableJson(before) === stableJson(after)) continue
    if (key === 'attributes' || key === 'names') {
      const left = (before ?? {}) as Record<string, unknown>
      const right = (after ?? {}) as Record<string, unknown>
      for (const sub of new Set([...Object.keys(left), ...Object.keys(right)]))
        if (left[sub] !== right[sub]) fields.push(key + '.' + sub)
    } else fields.push(key)
  }
  return fields
}
function dateValid(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false
  const date = new Date(`${value}T00:00:00Z`)
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  )
}
function validateDates(start: unknown, end: unknown) {
  const errors: Record<string, string[]> = {}
  if (!dateValid(start)) errors.startDate = ['invalid-date']
  if (!dateValid(end)) errors.endDate = ['invalid-date']
  if (dateValid(start) && dateValid(end) && start > end)
    errors.endDate = ['reversed-period']
  if (Object.keys(errors).length)
    throw problem(422, 'validation-failed', errors)
}
function shift(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}
function daysBetween(a: string, b: string) {
  return (
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000
  )
}
function requireVersion(current: Entity, version: number) {
  if (version === undefined || version === null)
    throw problem(428, 'version-required')
  if (current.version !== version) throw problem(412, 'version-conflict')
}

class PersistentWorkspaceApi implements StubApi {
  private readonly db: WorkspaceDatabase
  private readonly ready: Promise<void>
  private scenario: StubScenario
  private discoveredProjectIds = syntheticUser.projectIds
  private approvalRules: Master[] = []
  private masterPermissionRules: ResourceMap['masters'][] = []
  private resourceMasters = new Map<string, ResourceMap['masters']>()
  private activeProjectIds = new Set<string>()
  private runtimeResources = new Map<string, Resource>()
  constructor(options: StubOptions) {
    this.db = new WorkspaceDatabase(
      options.databaseName ?? 'process-workspace-v1',
    )
    this.ready = this.db.initialize().then(() => {
      // Seed and schema upgrades are not changes made by the signed-in user.
      this.db.recordSettingChange = (resource, entity) =>
        recordEntitySetting(
          this.db,
          this.user(),
          resource,
          entity,
          (master) =>
            this.resourceMasterProjectId(master.id, new Set(), master),
          this.runtimeResources,
        )
    })
    // Initialization remains rejected for every caller, without an unhandled rejection before the first query.
    void this.ready.catch(() => undefined)
    this.scenario = options.scenario ?? {}
  }
  setScenario(scenario: StubScenario) {
    this.scenario = { ...scenario }
  }
  async dispose() {
    await this.ready.catch(() => undefined)
    this.db.close()
  }
  private user(): User {
    return {
      ...syntheticUser,
      roles: this.scenario.roles ?? syntheticUser.roles,
      projectIds: this.scenario.projectIds ?? this.discoveredProjectIds,
      basicRoles:
        this.scenario.basicRoles ??
        (this.scenario.roles?.includes('admin') || !this.scenario.roles
          ? ['system-admin']
          : ['contributor']),
    }
  }
  private async refreshAccess() {
    this.runtimeResources = new Map(
      (await this.db.all('resources')).map((resource) => [
        resource.id,
        resource,
      ]),
    )
    const masters = await this.db.all('masters')
    this.resourceMasters = new Map(
      masters
        .filter((master) => master.kind === 'resource')
        .map((master) => [master.id, master]),
    )
    this.approvalRules = masters.filter((master) => master.kind === 'approval')
    this.masterPermissionRules = masters.filter(
      (master) =>
        master.kind === 'master-permissions' &&
        master.status === 'published' &&
        !master.deletedAt,
    )
    const projects = await this.db.all('projects')
    this.activeProjectIds = new Set(
      projects.filter((row) => !row.deletedAt).map((row) => row.id),
    )
    this.discoveredProjectIds = projects
      .filter(
        (project) =>
          project.ownerId === syntheticUser.id ||
          project.memberIds.includes(syntheticUser.id),
      )
      .map((project) => project.id)
  }
  private async gate(signal?: AbortSignal, mutation = false) {
    await this.ready
    await this.refreshAccess()
    signal?.throwIfAborted()
    if (this.scenario.delayMs) {
      await new Promise<void>((resolve, reject) => {
        const abort = () => {
          clearTimeout(timer)
          reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'))
        }
        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', abort)
          resolve()
        }, this.scenario.delayMs)
        signal?.addEventListener('abort', abort, { once: true })
      })
    }
    signal?.throwIfAborted()
    if (
      this.scenario.expired ||
      !(await this.db.metadata.get('session'))?.value
    )
      throw problem(401, 'unauthenticated')
    if (this.scenario.failure === 'network')
      throw problem(503, 'service-unavailable')
    if (mutation && this.scenario.failure === 'validation')
      throw problem(422, 'validation-failed', { name: ['invalid-value'] })
    if (mutation && this.scenario.failure === 'unknown')
      throw problem(503, 'result-unknown')
  }
  private canAccessScope(projectId: string | null | undefined) {
    return (
      projectId === null ||
      (projectId !== undefined &&
        this.activeProjectIds.has(projectId) &&
        this.user().projectIds.includes(projectId))
    )
  }
  private visible(
    resource: ResourceName,
    entity: ResourceMap[ResourceName],
  ): boolean {
    const user = this.user()
    if (!user.roles.length) return false
    if (resource === 'masters') {
      const master = entity as ResourceMap['masters']
      if (!this.masterCapabilities(master.kind).canRead) return false
      if (master.kind === 'resource') {
        const projectId = this.resourceMasterProjectId(
          master.id,
          new Set(),
          master,
        )
        if (!this.canAccessScope(projectId)) return false
      }
      return true
    }
    if (resource === 'resources')
      return this.canAccessScope((entity as Resource).projectId)
    if (resource === 'integrations') return !user.roles.includes('guest')
    if (resource === 'changes' && (entity as Change).kind === 'master') {
      if (
        user.roles.includes('guest') ||
        !(user.roles.includes('admin') || user.roles.includes('approver'))
      )
        return false
      // Publication snapshots can include both sides of a scope change.
      return (entity as Change).diffs.every(
        (diff) =>
          (diff.resource !== 'resources' && diff.resource !== 'masters') ||
          [diff.before, diff.after].every(
            (row) =>
              !row ||
              (this.visible(diff.resource, row) &&
                (diff.resource !== 'masters' ||
                  this.canReadAllLeave(row as Master))),
          ),
      )
    }
    if (resource === 'activities' && field(entity, 'userId') !== user.id)
      return false
    const projectId =
      resource === 'projects' ? entity.id : field(entity, 'projectId')
    if (
      resource === 'projects' &&
      !this.scenario.projectIds &&
      !user.roles.includes('guest')
    ) {
      const project = entity as ResourceMap['projects']
      if (project.ownerId === user.id || project.memberIds.includes(user.id))
        return true
    }
    return !projectId || user.projectIds.includes(String(projectId))
  }
  private canReadLeave(resourceId: string) {
    // As with settings history, past leave remains reviewable by members
    // after a project is archived. New entries require an active resource.
    const projectId = this.resourceMasterProjectId(resourceId)
    return (
      projectId === null ||
      (projectId !== undefined && this.user().projectIds.includes(projectId))
    )
  }
  private canReadAllLeave(master: Master) {
    return [master.calendarDetails, master.draft?.calendarDetails].every(
      (details) =>
        !details ||
        details.leave.every(({ resourceId }) => this.canReadLeave(resourceId)),
    )
  }
  private calendarForRead(master: Master): Master {
    const filter = (details: CalendarDetails) => ({
      ...details,
      leave: details.leave.filter(({ resourceId }) =>
        this.canReadLeave(resourceId),
      ),
    })
    const result = { ...master }
    if (master.calendarDetails)
      result.calendarDetails = filter(master.calendarDetails)
    if (master.draft?.calendarDetails)
      result.draft = {
        ...master.draft,
        calendarDetails: filter(master.draft.calendarDetails),
      }
    return result
  }
  private masterForRead(master: Master): Master {
    if (master.kind === 'calendar') return this.calendarForRead(master)
    if (master.kind === 'version-policy') {
      const definition = masterDefinitions().find(
        (entry) => entry.kind === 'version-policy',
      )!
      const extend = (schema: Master['schema']) =>
        schema?.length
          ? [
              ...schema,
              ...definition.fields.filter(
                (field) =>
                  (field.id.startsWith('check') ||
                    field.id === 'allowFinalizeWithErrors') &&
                  !schema.some((saved) => saved.id === field.id),
              ),
            ]
          : schema
      return {
        ...master,
        schema: extend(master.schema),
        ...(master.draft && {
          draft: { ...master.draft, schema: extend(master.draft.schema) },
        }),
      }
    }
    if (master.kind !== 'resource') return master
    return {
      ...this.withoutResourceChoices(master),
      resourceProjectId: this.resourceMasterProjectId(master.id),
    }
  }
  private withoutResourceChoices(master: Master): Master {
    if (master.kind !== 'resource') return master
    const schema = (fields: FieldDefinition[]) =>
      fields.map((field) => {
        if (!['parentId', 'projectId'].includes(field.id)) return field
        const safeField = { ...field }
        delete safeField.options
        return safeField
      })
    const result = { ...master }
    if (master.schema) result.schema = schema(master.schema)
    if (master.draft?.schema)
      result.draft = { ...master.draft, schema: schema(master.draft.schema) }
    return result
  }
  private changeForRead(change: Change): Change {
    if (change.kind !== 'master') return change
    // Earlier workspaces saved user-specific choices inside publication history.
    // Keep snapshot values intact without adding the resource's current scope.
    return {
      ...change,
      diffs: change.diffs.map((diff) =>
        diff.resource === 'masters'
          ? {
              ...diff,
              before:
                diff.before &&
                this.withoutResourceChoices(diff.before as Master),
              after:
                diff.after && this.withoutResourceChoices(diff.after as Master),
            }
          : diff,
      ),
    }
  }
  private resourceMasterProjectId(
    id: string,
    seen = new Set<string>(),
    candidate?: ResourceMap['masters'],
  ): string | null | undefined {
    const resource = this.runtimeResources.get(id)
    if (resource) return resource.projectId
    if (seen.has(id)) return undefined
    seen.add(id)
    const master =
      candidate?.id === id ? candidate : this.resourceMasters.get(id)
    if (!master) return undefined
    const values = master.draft?.values ?? master.draftValues ?? master.values
    if (typeof values.projectId === 'string' && values.projectId)
      return values.projectId
    const parentId = values.parentId
    if (typeof parentId !== 'string' || !parentId) return null
    return this.resourceMasterProjectId(parentId, seen)
  }
  private writable(resource: ResourceName) {
    const roles = this.user().roles
    if (roles.includes('guest')) throw problem(403, 'forbidden')
    if (!roles.includes('employee') && !roles.includes('admin'))
      throw problem(403, 'forbidden')
    if (
      ['masters', 'integrations', 'resources'].includes(resource) &&
      !roles.includes('admin') &&
      !(
        resource === 'masters' &&
        masterDefinitions().some((definition) => {
          const capabilities = this.masterCapabilities(definition.kind)
          return (
            capabilities.canCreate ||
            capabilities.canEdit ||
            capabilities.canPublish
          )
        })
      )
    )
      throw problem(403, 'admin-required')
  }
  private masterCapabilities(kind: MasterKind): MasterCapabilities {
    const basic = this.scenario.basicRoles
    const canManage = basic
      ? basic.includes('system-admin') ||
        (basic.includes('master-manager') &&
          ['template', 'attribute', 'resource'].includes(kind))
      : this.user().roles.includes('admin')
    const capabilities: MasterCapabilities = {
      canRead: !this.user().roles.includes('guest'),
      canCreate: canManage,
      canEdit: canManage,
      canPublish: canManage,
    }
    const roles = new Set<string>([
      ...this.user().roles,
      ...(this.user().basicRoles ?? []),
    ])
    const rules = this.masterPermissionRules.filter(
      (rule) =>
        rule.values.kind === kind && roles.has(String(rule.values.roleId)),
    )
    for (const key of [
      'canRead',
      'canCreate',
      'canEdit',
      'canPublish',
    ] as const) {
      const configured = rules.filter(
        (rule) => typeof rule.values[key] === 'boolean',
      )
      if (configured.length)
        capabilities[key] = configured.every(
          (rule) => rule.values[key] === true,
        )
    }
    return { ...capabilities, ...this.scenario.masterCapabilities?.[kind] }
  }
  private checkMaster(kind: MasterKind, capability: keyof MasterCapabilities) {
    if (!this.masterCapabilities(kind)[capability])
      throw problem(403, 'master-permission-denied')
  }
  private async require<K extends ResourceName>(
    resource: K,
    id: string,
    deleted = false,
  ): Promise<ResourceMap[K]> {
    if (resource === 'jobs') await this.advanceJobs(id)
    const entity = await this.db.read(resource, id)
    if (
      !entity ||
      !this.visible(resource, entity) ||
      (!deleted && entity.deletedAt)
    )
      throw problem(404, 'not-found')
    const projectId = field(entity, 'projectId')
    if (projectId) {
      const project = await this.db.read('projects', String(projectId))
      if (!project || project.deletedAt) throw problem(404, 'not-found')
    }
    return this.decorate(resource, await this.prepare(resource, entity))
  }
  /** Reads a process for an API response with its hierarchy rollup applied. */
  private async presentProcess(id: string): Promise<Process> {
    const raw = await this.require('processes', id)
    const rollup = await this.processRollup(
      (await this.db.all('processes')).filter(
        (row) => row.projectId === raw.projectId,
      ),
    )
    return this.decorate('processes', this.applyRollup(raw, rollup.get(raw.id)))
  }
  private async progressSettings() {
    const values = (await this.db.all('masters')).find(
      (master) =>
        master.kind === 'progress-policy' &&
        master.status === 'published' &&
        !master.deletedAt,
    )?.values
    let aggregation: NonNullable<ResourceMap['wbs']['progressAggregation']> = {
      zeroWeight: 'simple-average',
      missingWeight: 'exclude',
      rounding: { precision: null, mode: 'round' },
    }
    try {
      aggregation = (await this.wbsConfiguration()).aggregation
    } catch {
      /* An invalid policy falls back to the documented defaults. */
    }
    return {
      aggregation,
      projectProgress:
        values?.projectProgress === 'manual'
          ? ('manual' as const)
          : ('processes' as const),
      missingEffort:
        values?.missingEffort === 'zero'
          ? ('zero' as const)
          : ('exclude' as const),
    }
  }
  private projectProgress(
    project: Project,
    rows: Process[],
    rollup: Map<string, ProcessRollup>,
    settings: {
      aggregation: NonNullable<ResourceMap['wbs']['progressAggregation']>
      projectProgress: 'processes' | 'manual'
    },
  ): NonNullable<Project['progressDisplay']> {
    if (settings.projectProgress === 'manual')
      return { source: 'manual', value: project.progress }
    // Each visible root contributes its rolled-up progress and leaf effort once.
    const visible = new Set(rows.map((row) => row.id))
    const roots = rows
      .filter((row) => !row.parentId || !visible.has(row.parentId))
      .map((row) => rollup.get(row.id) ?? row)
    const value = aggregateProgress(
      roots,
      settings.aggregation,
      project.progress,
    )
    return {
      source: 'processes',
      value,
      ...(value === null
        ? {
            reason: rows.length
              ? ('not-calculable' as const)
              : ('no-processes' as const),
          }
        : {}),
    }
  }
  private async localToday() {
    const prefs = (await this.db.metadata.get('preferences'))!
      .value as Preferences
    return toDateOnly(new Date(), prefs.timeZone)
  }
  private async presentProjects(
    projects: Project[],
    riskSources?: { alerts: ResourceMap['alerts'][]; masters: Master[] },
  ) {
    const settings = await this.progressSettings()
    const ids = new Set(projects.map((project) => project.id))
    const byProject = new Map<string, Process[]>()
    const rows =
      settings.projectProgress === 'manual' && !riskSources
        ? []
        : (await this.db.all('processes')).filter(
            (row) =>
              ids.has(row.projectId) &&
              !row.deletedAt &&
              this.visible('processes', row),
          )
    for (const row of rows) {
      const group = byProject.get(row.projectId)
      if (group) group.push(row)
      else byProject.set(row.projectId, [row])
    }
    const rollup = await this.processRollup(rows, settings.aggregation)
    const risks =
      riskSources &&
      projectRisks(
        ids,
        rows.map((row) => this.applyRollup(row, rollup.get(row.id))),
        riskSources.alerts,
        (await this.db.all('wbs')).filter(
          (row) => ids.has(row.projectId) && this.visible('wbs', row),
        ),
        await this.localToday(),
        projectListSettings(riskSources.masters),
      )
    return projects.map((project) => ({
      ...project,
      ...(risks && { risk: risks.get(project.id) }),
      progressDisplay: this.projectProgress(
        project,
        byProject.get(project.id) ?? [],
        rollup,
        settings,
      ),
    }))
  }
  private async processRollup(
    rows: Process[],
    aggregation?: NonNullable<ResourceMap['wbs']['progressAggregation']>,
  ): Promise<Map<string, ProcessRollup>> {
    if (!rows.some((row) => row.parentId && !row.deletedAt)) return new Map()
    return rollupProcesses(
      rows,
      aggregation ?? (await this.progressSettings()).aggregation,
    )
  }
  /**
   * Projects derived rollup fields onto a process. Derived fields are never
   * persisted; stale copies are removed when the process is not a parent.
   */
  private applyRollup(row: Process, value: ProcessRollup | undefined): Process {
    const copy = this.withoutRollup(row)
    if (!value) return copy
    return {
      ...copy,
      progress: value.progress ?? copy.progress,
      status: value.status,
      aggregated: true,
      ...(value.manual ? { manualProgress: true } : {}),
      ...(value.progress === null ? { progressUnset: true } : {}),
    }
  }
  private withoutRollup<T extends Process>(row: T): T {
    if (
      !('aggregated' in row) &&
      !('manualProgress' in row) &&
      !('progressUnset' in row)
    )
      return row
    const copy = { ...row }
    delete copy.aggregated
    delete copy.manualProgress
    delete copy.progressUnset
    return copy
  }
  private async prepare<K extends ResourceName>(
    resource: K,
    entity: ResourceMap[K],
  ): Promise<ResourceMap[K]> {
    if (resource === 'processes') {
      const process = entity as Process
      const keyPlans: NonNullable<Process['keyPlans']> = []
      for (const relation of process.relationships ?? []) {
        if (!relation.targetVersionId) continue
        const version = await this.db.read('versions', relation.targetVersionId)
        if (!version || version.deletedAt || !this.visible('versions', version))
          continue
        const target = version.snapshot.processes.find(
          (row) => row.id === relation.targetProcessId,
        )
        if (target)
          keyPlans.push({
            id: relation.id,
            names: target.names,
            source: relation.source ?? 'manual',
            processId: target.id,
            versionId: version.id,
            startDate: target.startDate,
            endDate: target.endDate,
          })
      }
      const allocations = process.resourceAllocations ?? []
      return {
        ...process,
        keyPlans,
        plannedApportionedEffort:
          !allocations.length ||
          allocations.some(
            (allocation) =>
              allocation.plannedEffort === null || allocation.unit === null,
          )
            ? null
            : allocations.reduce(
                (sum, allocation) => sum + allocation.plannedEffort!,
                0,
              ),
      } as ResourceMap[K]
    }
    if (resource === 'wbs')
      return (await this.projectWbs(
        entity as ResourceMap['wbs'],
      )) as ResourceMap[K]
    if (resource === 'versions') {
      const version = entity as Version
      const linked = version.changeId
        ? await this.db.read('changes', version.changeId)
        : undefined
      const approved =
        linked &&
        linked.status === 'approved' &&
        linked.projectId === version.projectId &&
        this.visible('changes', linked)
          ? linked
          : undefined
      const policy = (await this.db.all('masters')).find(
        (master) =>
          master.kind === 'version-policy' &&
          master.status === 'published' &&
          !master.deletedAt,
      )
      if (
        !policy ||
        !['project', 'process', 'order'].includes(String(policy.values.unit))
      )
        throw problem(422, 'invalid-version-policy')
      return {
        ...entity,
        approvedAt: version.approvedAt ?? approved?.decidedAt ?? null,
        approvedByName:
          version.approvedByName ??
          approved?.decidedByName ??
          (version.approvedBy === this.user().id
            ? this.user().name
            : undefined),
        policy: {
          ...(entity as ResourceMap['versions']).policy,
          finalizationUnit: policy.values.unit,
        },
      } as ResourceMap[K]
    }
    if (
      resource === 'masters' &&
      (entity as ResourceMap['masters']).kind === 'template'
    ) {
      const master = entity as ResourceMap['masters']
      return {
        ...master,
        generationRules: {
          baseDateRequired: master.values.baseDateRequired === true,
          overwritePolicyRequired:
            master.values.overwritePolicyRequired === true,
        },
      } as ResourceMap[K]
    }
    if (resource === 'changes') {
      const change = this.changeForRead(entity as Change)
      const subjectEntity = change.diffs.find(
        (diff) => diff.after && 'names' in diff.after,
      )?.after
      const project = change.projectId
        ? await this.db.read('projects', change.projectId)
        : null
      return {
        ...change,
        requestedByName:
          change.requestedBy === this.user().id
            ? this.user().name
            : change.requestedByName,
        decidedByName:
          change.decidedByName ??
          (change.decidedBy === this.user().id ? this.user().name : undefined),
        subject:
          change.subject ??
          (subjectEntity && 'names' in subjectEntity
            ? subjectEntity.names
            : (project?.names ?? change.reason)),
      } as ResourceMap[K]
    }
    return entity
  }
  async getProjectMetadata(projectId?: string): Promise<ProjectMetadata> {
    await this.gate()
    if (projectId) await this.require('projects', projectId)
    const canEdit =
      !this.user().roles.includes('guest') &&
      (this.user().roles.includes('employee') ||
        this.user().roles.includes('admin'))
    const masters = await this.db.all('masters')
    const calendars = masters
      .filter(
        (master) =>
          master.kind === 'calendar' &&
          master.status === 'published' &&
          !master.deletedAt &&
          this.visible('masters', master),
      )
      .map((master) => ({ id: master.id, names: master.names }))
    const statuses: ProjectMetadata['statuses'] = [
      { code: 'inquiry', names: { ja: '引合', en: 'Inquiry' } },
      { code: 'ordered', names: { ja: '受注', en: 'Ordered' } },
      { code: 'active', names: { ja: '進行中', en: 'Active' } },
      { code: 'completed', names: { ja: '完了', en: 'Completed' } },
    ]
    const terms = await this.terminology()
    const { projectProgress } = await this.progressSettings()
    const attributes = publishedAttributes(masters, 'project')
      .filter((definition) => definition.active !== false)
      .map((definition) => ({
        ...definition,
        editable: canEdit && definition.editable,
      }))
    const descriptors: [
      string,
      string,
      string,
      ProjectMetadata['fields'][number]['type'],
      boolean,
    ][] = [
      ['id', 'ID', 'ID', 'text', false],
      [
        'code',
        `${terms.ja.project}番号`,
        `${terms.en.project} number`,
        'text',
        true,
      ],
      [
        'name',
        `${terms.ja.project}名`,
        `${terms.en.project} name`,
        'text',
        true,
      ],
      ['description', '説明', 'Description', 'text', false],
      ['ownerId', '責任者', 'Owner', 'select', true],
      ['department', '部署', 'Department', 'text', false],
      ['customer', '顧客', 'Customer', 'text', false],
      ['startDate', '開始日', 'Start date', 'date', true],
      ['endDate', '終了日', 'End date', 'date', true],
      ['status', '状態', 'Status', 'select', true],
      ['progress', '進捗率', 'Progress', 'number', true],
      ['calendarId', 'カレンダー', 'Calendar', 'select', true],
      ['orderNumbers', '受注番号', 'Order numbers', 'text', false],
      ['productionNumbers', '生産番号', 'Production numbers', 'text', false],
    ]
    const assignees = Array.from(this.visiblePeople(), ([id, name]) => ({
      id,
      name,
      names: this.runtimeResources.get(id)?.names,
    }))
    return {
      projectProgress,
      showCompletedProjects: projectListSettings(masters).showCompletedProjects,
      canCreate: canEdit,
      canEdit,
      calendars,
      statuses,
      assignees,
      defaults: {
        status: 'inquiry',
        progress: 0,
        ownerId: this.user().id,
        memberIds: [this.user().id],
        calendarId: calendars[0]?.id,
        department: null,
        orderNumbers: [],
        productionNumbers: [],
        tags: [],
        attributes: Object.fromEntries(
          attributes
            .filter((definition) => definition.defaultValue !== null)
            .map((definition) => [definition.id, definition.defaultValue]),
        ),
      },
      attributes,
      fields: descriptors.map(([id, ja, en, type, required]) => ({
        id,
        names: { ja, en },
        type,
        required,
        editable:
          canEdit &&
          id !== 'id' &&
          (id !== 'progress' || projectProgress === 'manual'),
        searchable: true,
        defaultValue:
          id === 'progress'
            ? 0
            : id === 'status'
              ? 'inquiry'
              : id === 'ownerId'
                ? this.user().id
                : null,
        ...(id === 'progress' ? { minimum: 0, maximum: 100 } : {}),
        ...(id === 'status'
          ? { options: statuses }
          : id === 'ownerId'
            ? {
                options: assignees.map(({ id, name, names }) => ({
                  code: id,
                  names: names ?? { ja: name, en: name },
                })),
              }
            : id === 'calendarId'
              ? {
                  options: calendars.map((calendar) => ({
                    code: calendar.id,
                    names: calendar.names,
                  })),
                }
              : {}),
      })),
    }
  }
  private async effectiveGenerationRules(
    projectId: string,
    template: ResourceMap['masters'],
  ) {
    if (
      template.kind !== 'template' ||
      template.status !== 'published' ||
      typeof template.values.baseDateRequired !== 'boolean' ||
      typeof template.values.overwritePolicyRequired !== 'boolean'
    )
      throw problem(422, 'invalid-generation-rules')
    const generated = (await this.db.all('processes')).some(
      (process) =>
        process.projectId === projectId &&
        !process.deletedAt &&
        process.generationKey?.startsWith(`${template.id}:`),
    )
    return {
      baseDateRequired: template.values.baseDateRequired,
      overwritePolicyRequired:
        template.values.overwritePolicyRequired && generated,
    }
  }
  async getGenerationRules(projectId: string, templateId: string) {
    await this.gate()
    await this.require('projects', projectId)
    return this.effectiveGenerationRules(
      projectId,
      await this.require('masters', templateId),
    )
  }
  async inspectPlan(
    projectId: string,
    sourceVersionId?: string,
    signal?: AbortSignal,
  ) {
    await this.gate(signal)
    await this.require('projects', projectId)
    const source = sourceVersionId
      ? await this.require('versions', sourceVersionId)
      : undefined
    if (source && source.projectId !== projectId)
      throw problem(404, 'not-found')
    const rows = source?.snapshot.processes ?? (await this.db.all('processes'))
    const masters = await this.db.all('masters')
    signal?.throwIfAborted()
    return inspectPlan(
      rows.filter(
        (row) => row.projectId === projectId && this.visible('processes', row),
      ),
      masters,
    )
  }
  async finalizeVersion(
    input: Parameters<WorkspaceApi['finalizeVersion']>[0],
  ): Promise<ResourceMap['versions']> {
    await this.gate(undefined, true)
    this.writable('versions')
    return this.write(() =>
      this.idempotent(
        input.idempotencyKey,
        { operation: 'finalize-version', ...input },
        async () => {
          const project = await this.baseProject(
            input.projectId,
            input.baseVersion,
          )
          const source = await this.require('versions', input.sourceVersionId)
          requireVersion(source, input.version)
          if (source.projectId !== project.id) throw problem(404, 'not-found')
          if (
            !input.name.trim() ||
            !Array.isArray(input.tags) ||
            input.tags.some((tag) => typeof tag !== 'string') ||
            typeof input.description !== 'string' ||
            typeof input.baseline !== 'boolean'
          )
            throw problem(422, 'validation-failed', { name: ['required'] })
          const unit = source.policy!.finalizationUnit!
          let entityIds = [project.id]
          if (unit === 'process') {
            if (
              !input.processIds?.length ||
              input.processIds.some(
                (id) =>
                  !source.snapshot.processes.some(
                    (process) => process.id === id,
                  ),
              )
            )
              throw problem(422, 'validation-failed', {
                processIds: ['required-or-invalid'],
              })
            entityIds = [...new Set(input.processIds)]
          } else if (unit === 'order') {
            if (!input.orderNumber?.trim())
              throw problem(422, 'validation-failed', {
                orderNumber: ['required'],
              })
            entityIds = source.snapshot.processes
              .filter(
                (process) =>
                  process.attributes.orderNumber === input.orderNumber,
              )
              .map((process) => process.id)
            if (!entityIds.length) throw problem(422, 'order-not-found')
          }
          // Recheck the immutable source and published policy inside the write
          // transaction, including when the policy changed since the preview.
          const report = scopedInspection(
            inspectPlan(
              source.snapshot.processes,
              await this.db.all('masters'),
            ),
            unit === 'project' ? undefined : entityIds,
          )
          const errors = inspectionErrors(report)
          if (errors.length && !report.allowFinalizeWithErrors)
            throw problem(422, 'plan-finalization-blocked')
          if (
            errors.length &&
            stableJson(input.confirmedPlanErrors) !== stableJson(errors)
          )
            throw problem(409, 'plan-confirmation-required')
          const versions = (await this.db.all('versions')).filter(
            (version) => version.projectId === project.id,
          )
          const version: ResourceMap['versions'] = {
            ...entityBase(),
            name: input.name.trim(),
            names: { ja: input.name.trim(), en: input.name.trim() },
            description: input.description,
            projectId: project.id,
            number:
              Math.max(0, ...versions.map((version) => version.number)) + 1,
            baseline: input.baseline,
            tags: input.tags,
            changeId: source.changeId,
            snapshot: structuredClone(source.snapshot),
            approvedBy: source.approvedBy,
            approvedAt: source.approvedAt,
            finalization: {
              unit,
              entityIds,
              sourceVersionId: source.id,
              finalizedBy: this.user().id,
              finalizedAt: now(),
            },
          }
          await this.db.put('versions', version)
          await this.db.put('activities', {
            ...entityBase(),
            userId: this.user().id,
            projectId: project.id,
            entityId: version.id,
            resource: 'versions',
            kind: 'edited',
            title: version.name,
            draft: null,
          })
          return this.require('versions', version.id)
        },
      ),
    )
  }
  private visiblePeople() {
    return new Map([
      [this.user().id, this.user().name] as const,
      ...Array.from(this.runtimeResources.values())
        .filter(
          (row) =>
            row.kind === 'user' &&
            !row.deletedAt &&
            this.visible('resources', row),
        )
        .map((row) => [row.id, row.name] as const),
    ])
  }
  async getMyApprovalDelegations(signal?: AbortSignal) {
    await this.gate(signal)
    const user = this.user()
    if (user.roles.includes('guest') || !user.roles.includes('approver'))
      throw problem(403, 'approver-required')
    const people = this.visiblePeople()
    const rules = this.approvalRules.flatMap((row) => {
      const own = ownApprovalRule(row, user, people)
      return own ? [own] : []
    })
    const candidates = rules.some((rule) => !rule.locked)
      ? Array.from(people).flatMap(([id, name]) => {
          if (id === user.id) return []
          const names = this.runtimeResources.get(id)?.names
          return [
            { id, names: { ja: names?.ja || name, en: names?.en || name } },
          ]
        })
      : []
    return { rules, candidates }
  }
  async setMyApprovalDelegate(
    input: Parameters<WorkspaceApi['setMyApprovalDelegate']>[0],
  ) {
    await this.gate(undefined, true)
    return this.write(async () => {
      await this.refreshAccess()
      const row = this.approvalRules.find((row) => row.id === input.policyId)
      const people = this.visiblePeople()
      const rule = row && ownApprovalRule(row, this.user(), people)
      if (!row || !rule || rule.locked)
        throw problem(403, 'approval-delegation-forbidden')
      requireVersion(row, input.version)
      const { delegate } = input
      if (
        delegate !== null &&
        (!delegate?.userId || !delegate.from || !delegate.through)
      )
        throw problem(422, 'approval-delegate')
      // Never accept an approver, target, permission or other master field here.
      const values = {
        ...row.values,
        delegateId: delegate?.userId ?? null,
        delegateFrom: delegate?.from ?? null,
        delegateTo: delegate?.through ?? null,
      }
      validateApproval(values, people)
      const updated = touch({ ...row, values })
      await this.db.put('masters', updated)
      return { id: updated.id, version: updated.version }
    })
  }
  private approvalFor(change: Change) {
    return approvalAccess(
      change.kind,
      this.user(),
      this.approvalRules,
      this.visiblePeople(),
      defaultPreferences.timeZone,
    )
  }
  private decorate<K extends ResourceName>(
    resource: K,
    entity: ResourceMap[K],
  ): ResourceMap[K] {
    const roles = this.user().roles,
      canEdit =
        !roles.includes('guest') &&
        (roles.includes('employee') || roles.includes('admin'))
    if (resource === 'processes')
      return {
        ...entity,
        permissions: {
          canEdit,
          canDelete: canEdit,
          canSchedule: canEdit,
          editableFields: (canEdit
            ? [
                'name',
                'code',
                'status',
                'iconOverride',
                'typeCode',
                'typeId',
                'barColor',
                'responsibleId',
                'milestone',
                'parentId',
                'description',
                'progress',
                'effort',
                'assigneeIds',
                'resourceIds',
                'attributes',
                'dueDate',
                'actualStartDate',
                'actualEndDate',
                'relationships',
                'resourceAllocations',
              ]
            : []
          ).filter(
            (key) =>
              !(entity as Process).aggregated ||
              (key !== 'status' &&
                (key !== 'progress' || (entity as Process).manualProgress)),
          ),
        },
      }
    if (resource === 'changes')
      return {
        ...entity,
        policy: this.approvalFor(entity as Change).policy,
        conflicts: [],
        externalImpact: [],
      }
    if (resource === 'versions')
      return {
        ...entity,
        policy: {
          canSetBaseline: canEdit,
          canRename: canEdit,
          canTag: canEdit,
          canRestore: canEdit,
          restoreReasonRequired: true,
          restoreScopes: ['all', 'processes', 'wbs'],
          baselineNameRequired: true,
          finalizationUnit: (entity as ResourceMap['versions']).policy
            ?.finalizationUnit,
        },
      }
    if (resource === 'jobs') {
      const job = entity as Job
      return {
        ...entity,
        counts: {
          succeeded: job.rows.filter((row) => row.status === 'applied').length,
          warning: 0,
          failed: job.rows.filter((row) => row.status === 'failed').length,
          skipped: 0,
          held: job.rows.filter((row) => row.status === 'held').length,
        },
      }
    }
    return entity
  }
  private async write<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await this.db.transaction(
        'rw',
        this.db.entities,
        this.db.metadata,
        async () => {
          return await operation()
        },
      )
    } catch (error) {
      if (error instanceof ApiError) throw error
      const failure = problem(503, 'indexeddb-write-failed')
      failure.cause = error
      throw failure
    }
  }
  async searchWorkspace(input: WorkspaceSearchInput, signal?: AbortSignal) {
    await this.gate(signal)
    if (this.scenario.empty) return []
    return searchWorkspace(
      this.db,
      input,
      this.resourceMasters,
      (resource, row) => !row.deletedAt && this.visible(resource, row),
      signal,
    )
  }
  async list<K extends ResourceName>(
    resource: K,
    filters: ListFilters = {},
    signal?: AbortSignal,
  ): Promise<Collection<ResourceMap[K]>> {
    await this.gate(signal)
    if (
      (filters.startDate && !dateValid(filters.startDate)) ||
      (filters.endDate && !dateValid(filters.endDate))
    )
      throw problem(400, 'invalid-query-date')
    if (resource === 'jobs') await this.advanceJobs()
    let items = this.scenario.empty
      ? []
      : (await this.db.all(resource, filters.keyVersionsOnly)).filter(
          (entity) => this.visible(resource, entity),
        )
    if (resource === 'masters')
      items = (items as Master[]).map((master) =>
        this.masterForRead(master),
      ) as ResourceMap[K][]
    const hierarchyOrder =
      resource === 'processes' && !filters.sort && !filters.sorts?.length
    if (resource === 'processes') {
      const rollup = await this.processRollup(items as Process[])
      items = (items as Process[]).map((row) =>
        this.applyRollup(row, rollup.get(row.id)),
      ) as ResourceMap[K][]
    }
    const masters = await this.db.all('masters')
    const filterByWarning =
      resource === 'processes' &&
      filters.conditions?.some(({ field }) => field === 'hasWarning')
    const alerts =
      filterByWarning || (resource === 'projects' && filters.includeRisk)
        ? (await this.db.all('alerts')).filter((alert) =>
            this.visible('alerts', alert),
          )
        : []
    if (resource === 'projects' && items.length) {
      items = (await this.presentProjects(
        items as Project[],
        filters.includeRisk ? { alerts, masters } : undefined,
      )) as ResourceMap[K][]
    }
    const liveProjectCodes = new Map(
      (await this.db.all('projects'))
        .filter((row) => !row.deletedAt && this.visible('projects', row))
        .map((row) => [row.id, row.code]),
    )
    if (resource !== 'projects')
      items = items.filter(
        (entity) =>
          !field(entity, 'projectId') ||
          liveProjectCodes.has(String(field(entity, 'projectId'))),
      )
    if (hierarchyOrder) {
      const ordered: Process[] = []
      walkProcessHierarchy(items as Process[], (row) => ordered.push(row))
      items = ordered as ResourceMap[K][]
    }
    const activeAlertProcessIds = filterByWarning
      ? new Set(
          alerts
            .filter((alert) => alert.status !== 'resolved')
            .map((alert) => alert.processId),
        )
      : undefined
    const searchableAttributes = publishedAttributes(
      masters,
      resource === 'projects' ? 'project' : 'process',
    )
      .filter((definition) => definition.searchable)
      .map((definition) => definition.id)
    const baseline = filters.baselineId
      ? await this.require('versions', filters.baselineId)
      : null
    if (
      baseline &&
      filters.projectId &&
      baseline.projectId !== filters.projectId
    )
      throw problem(404, 'not-found')
    const delayDate =
      resource === 'processes' &&
      filters.conditions?.some((condition) => condition.field === 'isDelayed')
        ? await this.localToday()
        : undefined
    items = items.filter((entity) => {
      if (
        filters.processId &&
        (resource === 'processes' ? entity.id : field(entity, 'processId')) !==
          filters.processId
      )
        return false
      if (
        filters.integrationId &&
        (resource !== 'jobs' ||
          (entity as Job).provenance?.sourceId !== filters.integrationId)
      )
        return false
      if (!filters.includeDeleted && entity.deletedAt) return false
      if (
        filters.projectId &&
        (resource === 'projects' ? entity.id : field(entity, 'projectId')) !==
          filters.projectId &&
        !(resource === 'resources' && field(entity, 'projectId') == null)
      )
        return false
      if (
        filters.projectIds &&
        !filters.projectIds.includes(
          String(
            resource === 'projects' ? entity.id : field(entity, 'projectId'),
          ),
        )
      )
        return false
      if (
        filters.parentId !== undefined &&
        field(entity, 'parentId') !== filters.parentId
      )
        return false
      if (resource === 'alerts' && filters.status === 'unresolved') {
        if (field(entity, 'status') === 'resolved') return false
      } else if (resource === 'alerts' && filters.status === 'assigned-to-me') {
        if (field(entity, 'assigneeId') !== this.user().id) return false
      } else if (filters.status && field(entity, 'status') !== filters.status)
        return false
      if (
        filters.assigneeId &&
        !(field(entity, 'assigneeIds') as string[] | undefined)?.includes(
          filters.assigneeId,
        )
      )
        return false
      if (
        filters.startDate &&
        String(field(entity, 'endDate') ?? '') < filters.startDate
      )
        return false
      if (
        filters.endDate &&
        String(field(entity, 'startDate') ?? '') > filters.endDate
      )
        return false
      if (
        filters.search &&
        !JSON.stringify({
          name: field(entity, 'name'),
          names: field(entity, 'names'),
          code: field(entity, 'code'),
          description: field(entity, 'description'),
          customer: field(entity, 'customer'),
          title: field(entity, 'title'),
          message: field(entity, 'message'),
          attributes: Object.fromEntries(
            searchableAttributes.map((id) => [
              id,
              field(entity, `attributes.${id}`),
            ]),
          ),
        })
          .toLowerCase()
          .includes(filters.search.toLowerCase())
      )
        return false
      const matches = filters.conditions?.map((condition) => {
        const baselineRow = baseline?.snapshot.processes.find(
          (row) => row.id === entity.id,
        )
        const value =
          condition.field === 'isDelayed' && delayDate
            ? currentDelayDays(entity as Process, delayDate) !== null
            : condition.field === 'hasWarning' && activeAlertProcessIds
              ? activeAlertProcessIds.has(entity.id)
              : baselineRow && condition.field === 'baselineStartDelta'
                ? daysBetween(
                    baselineRow.startDate,
                    String(field(entity, 'startDate')),
                  )
                : baselineRow && condition.field === 'baselineEndDelta'
                  ? daysBetween(
                      baselineRow.endDate,
                      String(field(entity, 'endDate')),
                    )
                  : field(entity, condition.field)
        if (condition.operator === 'eq') return value === condition.value
        if (condition.operator === 'empty')
          return value === null || value === undefined || value === ''
        if (condition.operator === 'notEmpty')
          return value !== null && value !== undefined && value !== ''
        if (condition.operator === 'contains')
          return String(value ?? '')
            .toLowerCase()
            .includes(String(condition.value ?? '').toLowerCase())
        if (condition.operator === 'startsWith')
          return String(value ?? '')
            .toLowerCase()
            .startsWith(String(condition.value ?? '').toLowerCase())
        if (value === null || value === undefined || condition.value === null)
          return false
        if (condition.operator === 'gte')
          return typeof value === 'number' &&
            typeof condition.value === 'number'
            ? value >= condition.value
            : String(value) >= String(condition.value)
        return typeof value === 'number' && typeof condition.value === 'number'
          ? value <= condition.value
          : String(value) <= String(condition.value)
      })
      return (
        !matches?.length ||
        (filters.conjunction === 'or'
          ? matches.some(Boolean)
          : matches.every(Boolean))
      )
    })
    const sort =
      filters.sort ?? (['processes', 'wbs'].includes(resource) ? 'order' : 'id')
    const specifications = filters.sorts ?? [
      { field: sort, direction: filters.direction ?? 'asc' },
    ]
    // Resolve derived columns before pagination, including aggregated statuses.
    const delays = new Map<string, number | null>()
    if (
      resource === 'alerts' &&
      specifications.some((item) => item.field === 'delay')
    ) {
      const processes = (await this.db.all('processes')).filter(
        (process) =>
          this.visible('processes', process) &&
          liveProjectCodes.has(process.projectId),
      )
      const rollup = await this.processRollup(processes)
      const today = await this.localToday()
      for (const process of processes)
        delays.set(
          process.id,
          processDelayDays(
            this.applyRollup(process, rollup.get(process.id)),
            today,
          ),
        )
    }
    const sortValue = (item: ResourceMap[K], key: string) => {
      if (resource === 'alerts') {
        const alert = item as ResourceMap['alerts']
        if (key === 'delay')
          return alert.processId ? delays.get(alert.processId) : null
        if (key === 'project') return liveProjectCodes.get(alert.projectId)
      }
      if (resource === 'jobs') {
        const job = item as Job
        if (key === 'rowCount') return job.rowCount ?? job.rows.length
        if (key === 'name') return job.name || job.fileName
      }
      return field(item, key)
    }
    if (!hierarchyOrder)
      items.sort((a, b) => {
        for (const specification of specifications) {
          const left = sortValue(a, specification.field),
            right = sortValue(b, specification.field)
          const comparison =
            typeof left === 'number' && typeof right === 'number'
              ? left - right
              : String(left ?? '').localeCompare(String(right ?? ''))
          if (comparison)
            return comparison * (specification.direction === 'desc' ? -1 : 1)
        }
        return a.id.localeCompare(b.id)
      })
    const fingerprint = stableJson({
      resource,
      ...filters,
      cursor: undefined,
    })
    let offset = 0
    if (filters.cursor) {
      try {
        const decoded = JSON.parse(
          decodeURIComponent(escape(atob(filters.cursor))),
        ) as { fingerprint: string; offset: number }
        if (
          decoded.fingerprint !== fingerprint ||
          !Number.isInteger(decoded.offset) ||
          decoded.offset < 0
        )
          throw new Error()
        offset = decoded.offset
      } catch {
        throw problem(400, 'invalid-cursor')
      }
    }
    const limit = filters.limit ?? 100
    if (!Number.isInteger(limit) || limit < 1)
      throw problem(400, 'invalid-limit')
    const next = offset + limit
    signal?.throwIfAborted()
    return {
      items: await Promise.all(
        items
          .slice(offset, next)
          .map(async (entity) =>
            this.decorate(resource, await this.prepare(resource, entity)),
          ),
      ),
      total: items.length,
      calculatedAt: now(),
      nextCursor:
        next < items.length
          ? btoa(
              unescape(
                encodeURIComponent(
                  JSON.stringify({ fingerprint, offset: next }),
                ),
              ),
            )
          : null,
    }
  }
  async get<K extends ResourceName>(
    resource: K,
    id: string,
    signal?: AbortSignal,
  ) {
    await this.gate(signal)
    if (resource === 'processes')
      return this.presentProcess(id) as Promise<ResourceMap[K]>
    if (resource === 'masters')
      return this.masterForRead(
        await this.require('masters', id),
      ) as ResourceMap[K]
    if (resource === 'projects') {
      const project = await this.require('projects', id)
      return (await this.presentProjects([project]))[0] as ResourceMap[K]
    }
    return this.require(resource, id)
  }
  private async validate<K extends ResourceName>(
    resource: K,
    entity: ResourceMap[K],
    proposedProcesses?: Process[],
    batch?: { processes: Process[]; masters: Master[] },
  ) {
    if (resource === 'projects') {
      delete (entity as Project).progressDisplay
      delete (entity as Project).risk
    }
    validateEntityShape(resource, entity)
    const processLookup = async (id: string): Promise<Process> => {
      if (!proposedProcesses) return this.require('processes', id)
      const process = proposedProcesses.find(
        (process) => process.id === id && !process.deletedAt,
      )
      if (!process) throw problem(404, 'not-found')
      return process
    }
    const parentLookup = (id: string) =>
      resource === 'processes' && proposedProcesses
        ? (processLookup(id) as unknown as Promise<ResourceMap[K]>)
        : this.require(resource, id)
    if (resource === 'masters') {
      const master = entity as Master
      if (master.kind === 'version-policy') {
        const values =
          master.draft?.values ?? master.draftValues ?? master.values
        const years = values.auditRetentionYears
        if (
          years !== undefined &&
          (typeof years !== 'number' ||
            !Number.isSafeInteger(years) ||
            years < 1 ||
            years > 9999)
        )
          throw problem(422, 'validation-failed', {
            auditRetentionYears: ['invalid-value'],
          })
        if (
          'auditMasterManagers' in values &&
          typeof values.auditMasterManagers !== 'boolean'
        )
          throw problem(422, 'validation-failed', {
            auditMasterManagers: ['invalid-value'],
          })
      }
      if (master.kind === 'process-type') {
        const values =
          master.draft?.values ?? master.draftValues ?? master.values
        if (values.icon != null && !isProcessIcon(values.icon))
          throw problem(422, 'validation-failed', { icon: ['invalid-icon'] })
      }
      if (master.kind === 'resource') {
        const values =
          master.draft?.values ?? master.draftValues ?? master.values
        this.resourceKind(
          master.id,
          values.resourceType,
          await readHierarchy(this.db),
        )
        if (
          typeof values.projectId === 'string' &&
          values.projectId &&
          !this.canAccessScope(values.projectId)
        )
          throw problem(404, 'not-found')
        if (typeof values.parentId === 'string' && values.parentId) {
          const parentScope = this.resourceMasterProjectId(values.parentId)
          if (!this.canAccessScope(parentScope)) throw problem(404, 'not-found')
        }
      }
      const values = master.draft?.values ?? master.draftValues ?? master.values
      if (master.kind === 'presentation') {
        const days = values.riskDelayDays
        if (
          days !== undefined &&
          (typeof days !== 'number' || !Number.isSafeInteger(days) || days < 1)
        )
          throw problem(422, 'validation-failed', {
            riskDelayDays: ['invalid-value'],
          })
        for (const key of ['riskOpenAlerts', 'showCompletedProjects']) {
          if (key in values && typeof values[key] !== 'boolean')
            throw problem(422, 'validation-failed', {
              [key]: ['invalid-value'],
            })
        }
      }
      if (master.kind === 'approval')
        validateApproval(values, this.visiblePeople())
      if (master.kind === 'calendar' && values.resourceId) {
        const resource = this.runtimeResources.get(String(values.resourceId))
        if (
          !resource ||
          resource.deletedAt ||
          !this.visible('resources', resource)
        )
          throw problem(422, 'calendar-resource')
      }
      validateMasterCollections(
        { ...master, ...master.draft },
        (await this.db.all('masters')).filter(
          (master) => !master.deletedAt && this.visible('masters', master),
        ),
        (await this.db.all('resources')).filter(
          (row) => !row.deletedAt && this.visible('resources', row),
        ),
        [this.user().id],
        this.user().projectIds,
      )
    }
    if (resource === 'processes') {
      const process = entity as Process
      const policy = processEntryPolicy(
        batch?.masters ?? (await this.db.all('masters')),
      )
      const stored =
        !proposedProcesses || policy.duplicateCode === 'all-projects'
          ? (batch?.processes ?? (await this.db.all('processes')))
          : []
      // Drafts and imports supply the proposed rows of the current project.
      // Use stored rows for the other projects, including private ones.
      const codes = proposedProcesses
        ? [
            ...proposedProcesses.filter(
              (row) => row.projectId === process.projectId,
            ),
            ...stored.filter((row) => row.projectId !== process.projectId),
          ]
        : stored
      assignProcessCode(process, codes, policy)
      validateProcessCollections(
        process,
        proposedProcesses ??
          stored.filter(
            (row) => !row.deletedAt && this.visible('processes', row),
          ),
        (entity as Process).relationships?.some((link) => link.targetVersionId)
          ? (await this.db.all('versions')).filter(
              (row) => !row.deletedAt && this.visible('versions', row),
            )
          : [],
        (await this.db.all('resources')).filter(
          (row) => !row.deletedAt && this.visible('resources', row),
        ),
        [this.user().id],
        policy,
      )
    }
    if (
      resource === 'processes' &&
      (entity as Process).dueDate !== undefined &&
      (entity as Process).dueDate !== null &&
      !dateValid((entity as Process).dueDate)
    )
      throw problem(422, 'validation-failed', { dueDate: ['invalid-date'] })
    if (resource === 'processes') {
      const process = entity as Process
      if (process.iconOverride != null && !isProcessIcon(process.iconOverride))
        throw problem(422, 'validation-failed', {
          iconOverride: ['invalid-icon'],
        })
      // A previously saved choice stays dormant while overrides are disabled.
      if (Object.hasOwn(process, 'iconOverride')) {
        const previous = await this.db.read('processes', process.id)
        if (
          (previous?.iconOverride ?? null) !== (process.iconOverride ?? null) &&
          !(await this.iconSettings()).allowOverrides
        )
          throw problem(403, 'process-icon-override-disabled')
      }
      for (const key of ['actualStartDate', 'actualEndDate'] as const)
        if (process[key] !== null && !dateValid(process[key]))
          throw problem(422, 'validation-failed', { [key]: ['invalid-date'] })
      if (
        process.actualStartDate &&
        process.actualEndDate &&
        process.actualStartDate > process.actualEndDate
      )
        throw problem(422, 'validation-failed', {
          actualEndDate: ['invalid-date-order'],
        })
    }
    if (['processes', 'wbs', 'projects'].includes(resource)) {
      const start = field(entity, 'startDate'),
        end = field(entity, 'endDate')
      if (resource !== 'wbs' || (start !== null && end !== null))
        validateDates(start, end)
      else if (
        (start !== null && !dateValid(start)) ||
        (end !== null && !dateValid(end))
      )
        throw problem(422, 'invalid-date')
    }
    const projectId = field(entity, 'projectId')
    if (projectId) await this.require('projects', String(projectId))
    const parentId = field(entity, 'parentId')
    if (parentId && ['processes', 'wbs', 'resources'].includes(resource)) {
      const masters = batch?.masters ?? (await this.db.all('masters'))
      const type = masters.find(
        (master) =>
          master.kind === 'process-type' &&
          master.code === field(entity, 'typeCode') &&
          master.status === 'published',
      )
      const maxDepth =
        resource === 'processes'
          ? Number(type?.values.maxDepth ?? 10)
          : Number.POSITIVE_INFINITY
      let parent = await parentLookup(String(parentId)),
        depth = 1
      const seen = new Set<string>()
      while (parent) {
        if (
          parent.id === entity.id ||
          seen.has(parent.id) ||
          ++depth > maxDepth
        )
          throw problem(422, 'invalid-hierarchy')
        seen.add(parent.id)
        if (
          field(parent, 'projectId') !== projectId &&
          !(
            resource === 'resources' &&
            field(parent, 'projectId') == null &&
            projectId != null
          )
        )
          throw problem(422, 'cross-project-reference')
        const next = field(parent, 'parentId')
        if (!next) break
        parent = await parentLookup(String(next))
      }
    }
    if (resource === 'wbs') {
      const row = entity as ResourceMap['wbs']
      if (row.progressAggregation) {
        const policy = row.progressAggregation
        if (
          !['unset', 'simple-average', 'manual'].includes(policy.zeroWeight) ||
          !['unset', 'exclude', 'zero'].includes(policy.missingWeight) ||
          !policy.rounding ||
          !['round', 'floor', 'ceil'].includes(policy.rounding.mode) ||
          (policy.rounding.precision !== null &&
            (!Number.isInteger(policy.rounding.precision) ||
              policy.rounding.precision < 0 ||
              policy.rounding.precision > 10))
        )
          throw problem(422, 'invalid-progress-policy')
      }
      const checkProcess = async (id: string) => {
        if ((await this.require('processes', id)).projectId !== row.projectId)
          throw problem(422, 'cross-project-reference')
      }
      for (const id of row.processIds) await checkProcess(id)
      for (const id of row.dependencies ?? []) {
        if (
          id === row.id ||
          (await this.require('wbs', id)).projectId !== row.projectId
        )
          throw problem(422, 'invalid-dependency')
      }
      const ids = new Set<string>()
      for (const issue of row.issueRecords ?? []) {
        if (
          !issue.id ||
          ids.has(issue.id) ||
          !issue.title.trim() ||
          !['open', 'resolved'].includes(issue.status) ||
          (issue.kind !== undefined &&
            !['issue', 'risk', 'decision'].includes(issue.kind)) ||
          (issue.dueDate !== null &&
            issue.dueDate !== undefined &&
            !dateValid(issue.dueDate))
        )
          throw problem(422, 'invalid-issue')
        ids.add(issue.id)
        if (issue.responsibleId && issue.responsibleId !== this.user().id)
          throw problem(422, 'invalid-assignee')
        for (const id of issue.relatedProcessIds ?? []) await checkProcess(id)
        for (const id of issue.documentIds ?? []) {
          const document = (await this.db.all('jobs')).find(
            (job) => job.id === id || job.documentId === id,
          )
          if (
            !document ||
            document.deletedAt ||
            document.kind !== 'attachment' ||
            !this.visible('jobs', document)
          )
            throw problem(404, 'not-found')
          if (document.projectId !== row.projectId)
            throw problem(422, 'cross-project-reference')
        }
      }
    }
    if (resource === 'processes' || resource === 'projects') {
      const owner = entity as Process | Project
      const definitions = publishedAttributes(
        batch?.masters ?? (await this.db.all('masters')),
        resource === 'projects' ? 'project' : 'process',
      )
      const errors: Record<string, string[]> = {}
      for (const definition of definitions) {
        if (definition.active === false) continue
        const value = owner.attributes?.[definition.id],
          key = `attributes.${definition.id}`
        if (value === null || value === undefined || value === '') {
          if (definition.required) errors[key] = ['required']
          continue
        }
        const issue = attributeValueIssue(value, definition)
        if (issue) errors[key] = [issue]
      }
      if (Object.keys(errors).length)
        throw problem(422, 'validation-failed', errors)
    }
    if (resource === 'processes') {
      const process = entity as Process
      for (const dependencyId of process.dependencies) {
        const dependency = await processLookup(dependencyId)
        if (
          dependency.projectId !== process.projectId ||
          dependencyId === process.id
        )
          throw problem(422, 'invalid-dependency')
        const seen = new Set<string>()
        const visit = async (id: string): Promise<void> => {
          if (id === process.id) throw problem(422, 'dependency-cycle')
          if (seen.has(id)) return
          seen.add(id)
          for (const next of (await processLookup(id)).dependencies)
            await visit(next)
        }
        await visit(dependencyId)
      }
      if (
        process.wbsId &&
        (await this.require('wbs', process.wbsId)).projectId !==
          process.projectId
      )
        throw problem(422, 'cross-project-reference')
      for (const id of process.resourceIds) {
        const resourceRow = await this.require('resources', id)
        if (
          resourceRow.projectId &&
          resourceRow.projectId !== process.projectId
        )
          throw problem(422, 'cross-project-reference')
        if (resourceRow.unit !== process.unit)
          throw problem(422, 'unit-mismatch')
      }
    }
  }
  private async linkProcess(previous: Process | null, current: Process) {
    if (
      previous?.wbsId &&
      (previous.wbsId !== current.wbsId || current.deletedAt)
    ) {
      const wbs = await this.db.read('wbs', previous.wbsId)
      if (wbs)
        await this.db.put(
          'wbs',
          touch({
            ...wbs,
            processIds: wbs.processIds.filter((id) => id !== current.id),
          }),
        )
    }
    if (current.wbsId && !current.deletedAt) {
      const wbs = await this.require('wbs', current.wbsId)
      if (
        !wbs.processIds.includes(current.id) ||
        previous?.wbsId === current.wbsId
      )
        await this.db.put(
          'wbs',
          touch({
            ...wbs,
            processIds: wbs.processIds.includes(current.id)
              ? wbs.processIds
              : [...wbs.processIds, current.id],
          }),
        )
    }
  }
  private async syncWbsProcesses(
    previous: ResourceMap['wbs'] | null,
    current: ResourceMap['wbs'],
  ) {
    for (const id of new Set([
      ...(previous?.processIds ?? []),
      ...current.processIds,
    ])) {
      const process = await this.require('processes', id)
      const wbsId = current.processIds.includes(id)
        ? current.id
        : process.wbsId === current.id
          ? null
          : process.wbsId
      if (process.wbsId === wbsId) continue
      const after = touch({ ...process, wbsId })
      await this.db.put('processes', after)
      await this.linkProcess(process, after)
    }
  }
  private async delayResolution(): Promise<
    NonNullable<ProjectSummary['delayResolution']>
  > {
    const rules = (await this.db.all('masters')).filter(
      (row) =>
        row.kind === 'alert-rule' &&
        row.status === 'published' &&
        !row.deletedAt &&
        row.values.enabled !== false,
    )
    const specific = rules.filter((row) =>
      ['end', 'work-due'].includes(String(row.values.event)),
    )
    return (specific.length ? specific : rules).some(
      (row) => row.values.delayResolution === 'manual-resolve',
    )
      ? 'manual-resolve'
      : 'auto-resolve'
  }
  // Closing stored alerts is part of the same write as the schedule change.
  // Rendering a summary, including an export or preview, remains read-only.
  private async resolveClearedDelays(projectId: string, processes: Process[]) {
    const active = (await this.db.all('alerts')).filter(
      (row) =>
        !row.deletedAt &&
        row.projectId === projectId &&
        row.processId &&
        row.type === 'delay' &&
        row.status !== 'resolved',
    )
    if (!active.length || (await this.delayResolution()) !== 'auto-resolve')
      return
    const today = await this.localToday()
    const rollup = await this.processRollup(processes)
    const byId = new Map(
      processes.map((row) => [
        row.id,
        this.applyRollup(row, rollup.get(row.id)),
      ]),
    )
    for (const alert of active) {
      const process = byId.get(alert.processId!)
      if (process && currentDelayDays(process, today) !== null) continue
      await this.db.put(
        'alerts',
        touch({ ...alert, status: 'resolved' as const, resolvedAt: now() }),
      )
    }
  }
  private async snapshot(
    projectId: string,
    changeId: string | null = null,
    approvedBy: string | null = null,
    edit?: Version['edit'],
  ) {
    const decision = changeId
      ? await this.db.read('changes', changeId)
      : undefined
    const project = touch(await this.require('projects', projectId))
    const processes = (await this.db.all('processes')).filter(
      (row) => row.projectId === projectId && !row.deletedAt,
    )
    const wbs = (await this.db.all('wbs')).filter(
      (row) => row.projectId === projectId && !row.deletedAt,
    )
    await this.resolveClearedDelays(projectId, processes)
    await this.db.put('projects', project)
    const policy = edit
      ? (await this.db.all('masters')).find(
          (master) =>
            master.kind === 'version-policy' &&
            master.status === 'published' &&
            !master.deletedAt,
        )?.values
      : undefined
    await this.db.appendVersion(
      {
        ...entityBase(),
        description: '',
        projectId,
        ...(edit && {
          edit: { ...edit, published: policy?.publishEdits === true },
        }),
        baseline: false,
        tags: [],
        changeId,
        approvedBy,
        approvedByName:
          decision?.decidedByName ??
          (approvedBy === this.user().id ? this.user().name : undefined),
        approvedAt:
          decision?.status === 'approved' ? (decision.decidedAt ?? null) : null,
        snapshot: { project, processes, wbs },
      },
      policy ?? {},
    )
  }
  private async record(
    resource: ResourceName,
    entity: Entity,
    previous?: Entity,
    reason = '',
  ) {
    const projectId =
      resource === 'projects' ? entity.id : field(entity, 'projectId')
    if (projectId) {
      const action = !previous
        ? 'create'
        : entity.deletedAt
          ? 'delete'
          : previous.deletedAt
            ? 'restore'
            : 'update'
      const code = field(entity, 'code')
      const edit: Version['edit'] =
        resource === 'projects' && !previous
          ? undefined
          : {
              actorId: this.user().id,
              actorName: this.user().name,
              occurredAt: entity.updatedAt,
              resource,
              entityId: entity.id,
              name: String(field(entity, 'name') ?? ''),
              code: typeof code === 'string' ? code : undefined,
              action,
              reason,
              ...(previous &&
                action === 'update' &&
                field(previous, 'description') !==
                  field(entity, 'description') && {
                  descriptionChange: {
                    before: String(field(previous, 'description') ?? ''),
                    after: String(field(entity, 'description') ?? ''),
                  },
                }),
              fields:
                previous && action === 'update'
                  ? editedFields(previous, entity)
                  : [],
            }
      await this.snapshot(String(projectId), null, null, edit)
      await this.db.put('activities', {
        ...entityBase(),
        userId: this.user().id,
        projectId: String(projectId),
        entityId: entity.id,
        resource,
        kind: 'edited',
        title: String(field(entity, 'name') ?? entity.id),
        draft: null,
      })
    }
  }
  private async recordProcessHistory(
    before: Process | null,
    after: Process | null,
    action: ProcessHistory['action'],
    reason = '',
  ) {
    const process = after ?? before!
    const history: ProcessHistory = {
      id: crypto.randomUUID(),
      processId: process.id,
      projectId: process.projectId,
      actorId: this.user().id,
      actorName: this.user().name,
      occurredAt: now(),
      reason,
      action,
      version: process.version,
      before: before ? structuredClone(before) : null,
      after: after ? structuredClone(after) : null,
    }
    await this.db.metadata.put({
      key: `history:${process.id}:${history.id}`,
      value: history,
    })
  }
  async getProcessHistory(processId: string): Promise<ProcessHistory[]> {
    await this.gate()
    const process = await this.require('processes', processId, true)
    return (await this.db.metadata.toArray())
      .filter((row) => row.key.startsWith('history:'))
      .map((row) => row.value as ProcessHistory)
      .filter(
        (history) =>
          history.processId === process.id &&
          history.projectId === process.projectId,
      )
      .sort(
        (a, b) =>
          a.version - b.version || a.occurredAt.localeCompare(b.occurredAt),
      )
  }
  private async applicableExceptions(
    projectId: string,
    process?: Process,
  ): Promise<ConfiguredException[]> {
    return (await this.db.all('masters'))
      .filter(
        (master) =>
          master.kind === 'approval' &&
          master.status === 'published' &&
          !master.deletedAt,
      )
      .flatMap((master) => master.exceptions ?? [])
      .filter(
        (exception) =>
          exception.enabled &&
          (!exception.projectIds.length ||
            exception.projectIds.includes(projectId)) &&
          (!process ||
            !exception.processTypeIds.length ||
            exception.processTypeIds.includes(
              process.typeId ?? process.typeCode ?? '',
            )),
      )
  }
  async previewActualRelease(
    input: Parameters<WorkspaceApi['previewActualRelease']>[0],
  ): Promise<Change> {
    await this.gate(undefined, true)
    this.writable('processes')
    return this.write(async () => {
      const project = await this.baseProject(
          input.projectId,
          input.baseVersion,
        ),
        process = await this.require('processes', input.processId)
      requireVersion(process, input.version)
      if (process.projectId !== project.id) throw problem(404, 'not-found')
      const exception = (
        await this.applicableExceptions(project.id, process)
      ).find((exception) =>
        input.exceptionCode
          ? exception.code === input.exceptionCode
          : exception.operation === 'actual-release',
      )
      if (
        !exception ||
        (exception.roleIds.length &&
          !exception.roleIds.some((role) =>
            [...this.user().roles, ...(this.user().basicRoles ?? [])].includes(
              role as BasicRole,
            ),
          ))
      )
        throw problem(403, 'exception-not-permitted')
      if (exception.reasonRequired && !input.reason.trim())
        throw problem(422, 'validation-failed', { reason: ['required'] })
      const after =
        exception.operation === 'fixed-release'
          ? { ...process, fixed: false }
          : { ...process, actualStartDate: null, actualEndDate: null }
      // Reopening is visible in the preview, including when the exception
      // permits direct application. Keep the reported progress for correction.
      if (
        exception.operation === 'actual-release' &&
        after.status === 'completed' &&
        processEntryPolicy(await this.db.all('masters')).completionDate ===
          'require-end'
      )
        after.status = 'in-progress'
      if (exception.operation === 'draft-promotion')
        throw problem(422, 'invalid-exception')
      if (
        exception.operation === 'actual-release' &&
        !process.actualStartDate &&
        !process.actualEndDate
      )
        throw problem(422, 'nothing-to-release')
      if (exception.operation === 'fixed-release' && !process.fixed)
        throw problem(422, 'nothing-to-release')
      const change = await this.storePreview(
        project.id,
        project.version,
        'actual-release',
        input.reason,
        [
          {
            resource: 'processes',
            entityId: process.id,
            before: process,
            after,
          },
        ],
        [],
      )
      change.exceptionCode = exception.code
      change.approvalRequired = exception.approvalRequired
      await this.db.put('changes', change)
      return change
    })
  }
  private async planPolicy(): Promise<PlanDraftPolicy> {
    const source = (await this.db.all('masters')).find(
      (master) =>
        master.kind === 'version-policy' &&
        master.status === 'published' &&
        !master.deletedAt,
    )
    const values = source?.values
    if (
      !values ||
      typeof values.allowDraftSharing !== 'boolean' ||
      typeof values.allowDraftPromotion !== 'boolean' ||
      typeof values.draftReasonRequired !== 'boolean' ||
      !['approval', 'direct'].includes(String(values.draftPromotion))
    )
      throw problem(422, 'invalid-draft-policy')
    const canEdit =
      !this.user().roles.includes('guest') &&
      (this.user().roles.includes('employee') ||
        this.user().roles.includes('admin'))
    return {
      canCreate: canEdit,
      canShare: canEdit && values.allowDraftSharing,
      canPromote: canEdit && values.allowDraftPromotion,
      promotion: values.draftPromotion as 'approval' | 'direct',
      reasonRequired: values.draftReasonRequired,
      assignees: [{ id: this.user().id, name: this.user().name }],
    }
  }
  async getPlanDraftPolicy(projectId: string): Promise<PlanDraftPolicy> {
    await this.gate()
    await this.require('projects', projectId)
    return this.planPolicy()
  }
  private async requireDraft(id: string, owner = false): Promise<PlanDraft> {
    const draft = (await this.db.metadata.get(`draft:${id}`))?.value as
      PlanDraft | undefined
    if (
      !draft ||
      draft.deletedAt ||
      (draft.ownerId !== this.user().id &&
        (owner || !draft.sharedWith.includes(this.user().id)))
    )
      throw problem(404, 'not-found')
    await this.require('projects', draft.projectId)
    if (
      owner &&
      draft.promotionChangeId &&
      (await this.require('changes', draft.promotionChangeId)).status ===
        'pending'
    )
      throw problem(409, 'draft-approval-pending')
    return draft
  }
  async listPlanDrafts(projectId: string): Promise<PlanDraft[]> {
    await this.gate()
    await this.require('projects', projectId)
    return (await this.db.metadata.toArray())
      .filter((row) => row.key.startsWith('draft:'))
      .map((row) => row.value as PlanDraft)
      .filter(
        (draft) =>
          draft.projectId === projectId &&
          !draft.deletedAt &&
          (draft.ownerId === this.user().id ||
            draft.sharedWith.includes(this.user().id)),
      )
  }
  async createPlanDraft(
    input: Parameters<WorkspaceApi['createPlanDraft']>[0],
  ): Promise<PlanDraft> {
    await this.gate(undefined, true)
    return this.write(async () => {
      if (!(await this.planPolicy()).canCreate)
        throw problem(403, 'draft-not-permitted')
      await this.baseProject(input.projectId, input.baseVersion)
      if (!input.name.trim())
        throw problem(422, 'validation-failed', { name: ['required'] })
      const draft: PlanDraft = {
        ...entityBase(),
        projectId: input.projectId,
        ownerId: this.user().id,
        name: input.name,
        description: input.description,
        baseVersion: input.baseVersion,
        sharedWith: [],
        status: 'draft',
        promotionChangeId: null,
        processes: (await this.db.all('processes')).filter(
          (process) =>
            process.projectId === input.projectId &&
            !process.deletedAt &&
            this.visible('processes', process),
        ),
      }
      await this.db.metadata.put({ key: `draft:${draft.id}`, value: draft })
      return draft
    })
  }
  async updatePlanDraft(
    input: Parameters<WorkspaceApi['updatePlanDraft']>[0],
  ): Promise<PlanDraft> {
    await this.gate(undefined, true)
    return this.write(async () => {
      if (!(await this.planPolicy()).canCreate)
        throw problem(403, 'draft-not-permitted')
      const draft = await this.requireDraft(input.draftId, true)
      requireVersion(draft, input.version)
      if (draft.status === 'promoted')
        throw problem(409, 'draft-already-promoted')
      const after = touch({
        ...draft,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.processes ? { processes: input.processes } : {}),
      })
      if (!after.name.trim())
        throw problem(422, 'validation-failed', { name: ['required'] })
      const ids = new Set<string>()
      const proposedProcesses = [
        ...(await this.db.all('processes')).filter(
          (process) =>
            process.projectId !== draft.projectId &&
            !process.deletedAt &&
            this.visible('processes', process),
        ),
        ...after.processes,
      ]
      for (const process of after.processes) {
        if (ids.has(process.id) || process.projectId !== draft.projectId)
          throw problem(422, 'invalid-draft-process')
        ids.add(process.id)
        const before = await this.require('processes', process.id)
        if (
          before.actualStartDate !== process.actualStartDate ||
          before.actualEndDate !== process.actualEndDate ||
          before.fixed !== process.fixed
        )
          throw problem(422, 'exception-required')
        await this.validate('processes', process, proposedProcesses)
      }
      await this.db.metadata.put({ key: `draft:${draft.id}`, value: after })
      return after
    })
  }
  async sharePlanDraft(
    input: Parameters<WorkspaceApi['sharePlanDraft']>[0],
  ): Promise<PlanDraft> {
    await this.gate(undefined, true)
    return this.write(async () => {
      const policy = await this.planPolicy()
      if (!policy.canShare) throw problem(403, 'draft-sharing-disabled')
      const draft = await this.requireDraft(input.draftId, true)
      requireVersion(draft, input.version)
      if (draft.status === 'promoted')
        throw problem(409, 'draft-already-promoted')
      if (policy.reasonRequired && !input.reason.trim())
        throw problem(422, 'validation-failed', { reason: ['required'] })
      if (
        input.userIds.some(
          (id) => !policy.assignees.some((user) => user.id === id),
        )
      )
        throw problem(422, 'invalid-assignee')
      const after = touch({
        ...draft,
        sharedWith: [...new Set(input.userIds)],
        status: input.userIds.length ? ('shared' as const) : ('draft' as const),
      })
      await this.db.metadata.put({ key: `draft:${draft.id}`, value: after })
      return after
    })
  }
  async promotePlanDraft(
    input: Parameters<WorkspaceApi['promotePlanDraft']>[0],
  ): Promise<Change> {
    await this.gate(undefined, true)
    return this.write(() =>
      this.idempotent(
        input.idempotencyKey,
        { operation: 'draft-promotion', ...input },
        async () => {
          const policy = await this.planPolicy()
          if (!policy.canPromote) throw problem(403, 'draft-promotion-disabled')
          if (policy.reasonRequired && !input.reason.trim())
            throw problem(422, 'validation-failed', { reason: ['required'] })
          const draft = await this.requireDraft(input.draftId, true)
          requireVersion(draft, input.version)
          if (draft.status === 'promoted')
            throw problem(409, 'draft-already-promoted')
          const project = await this.baseProject(
            draft.projectId,
            draft.baseVersion,
          )
          const current = (await this.db.all('processes')).filter(
            (process) =>
              process.projectId === draft.projectId && !process.deletedAt,
          )
          const diffs: ChangeDiff[] = [],
            exclusions: Change['exclusions'] = []
          const comparable = (process: Process | null) =>
            process
              ? {
                  ...process,
                  permissions: undefined,
                  keyPlans: undefined,
                  plannedApportionedEffort: undefined,
                }
              : null
          for (const id of new Set([
            ...current.map((process) => process.id),
            ...draft.processes.map((process) => process.id),
          ])) {
            const before = current.find((process) => process.id === id) ?? null,
              after =
                draft.processes.find((process) => process.id === id) ?? null
            if (
              stableJson(comparable(before)) === stableJson(comparable(after))
            )
              continue
            if (
              before?.actualStartDate ||
              before?.actualEndDate ||
              before?.fixed
            ) {
              exclusions.push({
                entityId: id,
                reason: before.fixed ? 'fixed' : 'actual-protected',
              })
              continue
            }
            if (after) await this.validate('processes', after, draft.processes)
            diffs.push({ resource: 'processes', entityId: id, before, after })
          }
          if (!diffs.length) throw problem(422, 'empty-change-set')
          const preview = await this.storePreview(
            project.id,
            project.version,
            'draft-promotion',
            input.reason,
            diffs,
            exclusions,
          )
          let result: Change
          if (policy.promotion === 'approval')
            result = touch({ ...preview, status: 'pending' })
          else {
            for (const diff of diffs) {
              const after = diff.after
                ? touch(diff.after as Process)
                : touch({ ...(diff.before as Process), deletedAt: now() })
              await this.db.put('processes', after)
              await this.linkProcess(diff.before as Process | null, after)
              await this.recordProcessHistory(
                diff.before as Process | null,
                after,
                'update',
                input.reason,
              )
            }
            result = touch({
              ...preview,
              status: 'approved',
              decidedBy: this.user().id,
              decidedByName: this.user().name,
              decisionReason: input.reason,
              decidedAt: now(),
            })
          }
          result.approvalRequired = policy.promotion === 'approval'
          await this.db.put('changes', result)
          if (result.status === 'approved')
            await this.snapshot(project.id, result.id, this.user().id)
          await this.db.metadata.put({
            key: `draft:${draft.id}`,
            value: touch({
              ...draft,
              status: result.status === 'approved' ? 'promoted' : draft.status,
              promotionChangeId: result.id,
            }),
          })
          return result
        },
      ),
    )
  }
  async create<K extends ResourceName>(
    resource: K,
    input: CreateInput<K>,
  ): Promise<ResourceMap[K]> {
    await this.gate(undefined, true)
    this.writable(resource)
    if (resource === 'masters')
      this.checkMaster(
        (input as unknown as CreateInput<'masters'>).kind,
        'canCreate',
      )
    if (['changes', 'jobs', 'versions'].includes(resource))
      throw problem(422, 'explicit-operation-required')
    return this.write(async () => {
      const entity = {
        ...input,
        ...entityBase(input.id),
      } as unknown as ResourceMap[K]
      if (resource === 'processes') {
        const process = entity as Process
        const project = await this.db.read('projects', process.projectId)
        if (project)
          process.attributes = withInheritedAttributes(
            await this.inheritedAttributes(project),
            process.attributes,
          )
      }
      if (await this.db.read(resource, entity.id))
        throw problem(409, 'duplicate-id')
      await this.validate(resource, entity)
      if (!this.visible(resource, entity)) throw problem(404, 'not-found')
      await this.db.put(resource, entity)
      if (resource === 'processes')
        await this.linkProcess(null, entity as Process)
      if (resource === 'processes')
        await this.recordProcessHistory(null, entity as Process, 'create')
      if (resource === 'wbs') {
        await this.syncWbsProcesses(null, entity as ResourceMap['wbs'])
        await this.reconcileWbs((entity as ResourceMap['wbs']).projectId)
      }
      if (!['activities', 'alerts'].includes(resource))
        await this.record(resource, entity)
      return resource === 'processes'
        ? (this.presentProcess(entity.id) as Promise<ResourceMap[K]>)
        : resource === 'projects' || resource === 'wbs'
          ? this.require(resource, entity.id)
          : entity
    })
  }
  async update<K extends ResourceName>(
    resource: K,
    id: string,
    input: UpdateInput<K>,
  ): Promise<ResourceMap[K]> {
    await this.gate(undefined, true)
    this.writable(resource)
    return this.write(async () => {
      const previous = await this.require(resource, id)
      if (resource === 'masters')
        this.checkMaster((previous as ResourceMap['masters']).kind, 'canEdit')
      requireVersion(previous, input.version)
      if (
        resource === 'alerts' &&
        ['assigneeId', 'dueDate', 'note', 'responseHistory'].some(
          (key) => key in input,
        )
      )
        throw problem(422, 'explicit-operation-required')
      if (
        resource === 'masters' &&
        'kind' in input &&
        input.kind !== (previous as ResourceMap['masters']).kind
      )
        throw problem(422, 'immutable-master-kind')
      if (
        resource === 'processes' &&
        [
          'startDate',
          'endDate',
          'fixed',
          'dependencies',
          'dependencyLinks',
        ].some(
          (key) =>
            key in input &&
            stableJson(field(input, key)) !== stableJson(field(previous, key)),
        )
      )
        throw problem(422, 'preview-required')
      if (
        resource === 'processes' &&
        (((input as UpdateInput<'processes'>).actualStartDate === null &&
          (previous as Process).actualStartDate) ||
          ((input as UpdateInput<'processes'>).actualEndDate === null &&
            (previous as Process).actualEndDate))
      )
        throw problem(422, 'actual-release-required')
      let rollup: ProcessRollup | undefined
      if (resource === 'processes') {
        const process = previous as Process,
          candidate = input as UpdateInput<'processes'>
        rollup = (
          await this.processRollup(
            (await this.db.all('processes')).filter(
              (row) => row.projectId === process.projectId,
            ),
          )
        ).get(process.id)
        if (
          rollup &&
          (('status' in candidate && candidate.status !== rollup.status) ||
            ('progress' in candidate &&
              !rollup.manual &&
              candidate.progress !== (rollup.progress ?? process.progress)))
        )
          throw problem(422, 'aggregated-field')
      }
      if (
        resource === 'changes' ||
        resource === 'jobs' ||
        (resource === 'masters' && field(input, 'status') === 'published')
      )
        throw problem(422, 'explicit-operation-required')
      if (
        resource === 'versions' &&
        Object.keys(input).some(
          (key) =>
            ![
              'version',
              'tags',
              'baseline',
              'name',
              'names',
              'description',
            ].includes(key),
        )
      )
        throw problem(422, 'immutable-version')
      const entity = touch({
        ...previous,
        ...input,
        id: previous.id,
        version: previous.version,
        updatedAt: previous.updatedAt,
      } as ResourceMap[K])
      if (resource !== 'changes')
        delete (entity as unknown as Record<string, unknown>).reason
      if (resource === 'processes') {
        const process = entity as Process
        // A progress-only update never records completion on the user's behalf.
        if (
          !rollup &&
          'progress' in input &&
          !('status' in input) &&
          process.progress === 100 &&
          process.status === 'not-started' &&
          processEntryPolicy(await this.db.all('masters')).progressSync ===
            'sync-status'
        )
          process.status = 'in-progress'
        delete process.aggregated
        delete process.manualProgress
        delete process.progressUnset
        // Rolled-up values are derived on read; keep the stored raw values.
        if (rollup) {
          process.status = (previous as Process).status
          if (!rollup.manual) process.progress = (previous as Process).progress
        }
      }
      if (
        'name' in input &&
        !('names' in input) &&
        'names' in entity &&
        typeof input.name === 'string' &&
        input.name !== field(previous, 'name')
      )
        entity.names = { ja: input.name, en: input.name }
      if (resource === 'masters' && field(previous, 'status') === 'published') {
        const master = entity as ResourceMap['masters']
        const before = previous as ResourceMap['masters'],
          candidate = input as UpdateInput<'masters'>
        master.draft = { ...before.draft }
        for (const key of [
          'name',
          'names',
          'description',
          'values',
          'schema',
          'definitions',
          'holidays',
          'workingWeekdays',
          'calendarDetails',
          'inputDefinitions',
          'code',
          'unit',
          'children',
          'resourceRelations',
          'exceptions',
        ] as const) {
          if (key in candidate)
            Object.assign(master.draft, { [key]: candidate[key] })
          Object.assign(master, { [key]: before[key] })
        }
        master.draftValues = candidate.values ?? before.draftValues ?? null
        master.status = 'published'
      }
      if (
        resource === 'processes' &&
        (previous as Process).source === 'generated'
      )
        (entity as Process).source = 'manual'
      if (resource === 'processes' && 'resourceAllocations' in input) {
        const process = entity as Process,
          allocations = process.resourceAllocations ?? []
        process.resourceIds = [
          ...new Set(allocations.map((allocation) => allocation.resourceId)),
        ]
        process.plannedApportionedEffort =
          !allocations.length ||
          allocations.some((allocation) => allocation.plannedEffort === null)
            ? null
            : allocations.reduce(
                (sum, allocation) => sum + allocation.plannedEffort!,
                0,
              )
      }
      if (resource === 'processes' && 'relationships' in input)
        (entity as Process).relationships = (
          entity as Process
        ).relationships?.map((relation) => ({ ...relation, source: 'manual' }))
      if (resource === 'wbs') {
        const wbs = entity as ResourceMap['wbs']
        const before = previous as ResourceMap['wbs']
        if (
          wbs.startDate !== before.startDate ||
          wbs.endDate !== before.endDate
        )
          throw problem(422, 'preview-required')
        const configuration = await this.wbsConfiguration()
        if (configuration.mode === 'same' && wbs.processIds.length) {
          if ('progress' in input && wbs.progress === null)
            throw problem(422, 'unknown-process-progress')
          const linked = await Promise.all(
            wbs.processIds.map((id) => this.require('processes', id)),
          )
          const efforts =
            'effort' in input && typeof wbs.effort === 'number'
              ? allocateEffort(
                  wbs.effort,
                  linked.map(() => 1),
                  null,
                  'last',
                )
              : null
          for (const [index, process] of linked.entries()) {
            const after = touch({
              ...process,
              ...('progress' in input ? { progress: wbs.progress! } : {}),
              ...('effort' in input
                ? { effort: efforts ? efforts[index].effort : null }
                : {}),
            })
            await this.validate('processes', after)
            await this.db.put('processes', after)
          }
        }
        wbs.remainingEffort =
          wbs.effort === null ||
          wbs.effort === undefined ||
          wbs.progress === null
            ? null
            : wbs.effort * (1 - wbs.progress / 100)
      }
      await this.validate(resource, entity)
      if (!this.visible(resource, entity)) throw problem(404, 'not-found')
      if (resource === 'masters' && 'calendarDetails' in input) {
        const master = entity as Master
        const prior = previous as Master
        const details = master.draft ?? master
        // A shared calendar may also contain leave for projects the editor
        // cannot see. A replacement from the filtered form must retain it.
        const hidden = (
          prior.draft?.calendarDetails ?? prior.calendarDetails
        )?.leave.filter(({ resourceId }) => !this.canReadLeave(resourceId))
        if (hidden?.length) {
          if (
            !details.calendarDetails ||
            details.calendarDetails.leave.some(
              ({ resourceId }) => !this.canReadLeave(resourceId),
            )
          )
            throw problem(422, 'calendar-resource')
          details.calendarDetails = {
            ...details.calendarDetails,
            leave: [...details.calendarDetails.leave, ...hidden],
          }
        }
      }
      await this.db.put(resource, entity)
      if (resource === 'processes')
        await this.linkProcess(previous as Process, entity as Process)
      if (resource === 'processes')
        await this.recordProcessHistory(
          previous as Process,
          entity as Process,
          'update',
          input.reason ?? '',
        )
      if (resource === 'wbs') {
        await this.syncWbsProcesses(
          previous as ResourceMap['wbs'],
          entity as ResourceMap['wbs'],
        )
        await this.reconcileWbs((entity as ResourceMap['wbs']).projectId)
      }
      if (!['versions', 'activities', 'alerts'].includes(resource))
        await this.record(resource, entity, previous, input.reason)
      if (resource === 'masters' && (entity as Master).kind === 'calendar')
        return this.calendarForRead(entity as Master) as ResourceMap[K]
      return resource === 'processes'
        ? (this.presentProcess(id) as Promise<ResourceMap[K]>)
        : resource === 'projects' || resource === 'wbs'
          ? this.require(resource, id)
          : entity
    })
  }
  async getDeletionImpact(
    resource: 'projects' | 'wbs',
    id: string,
    signal?: AbortSignal,
  ) {
    await this.gate(signal)
    this.writable(resource)
    return this.db.transaction(
      'r',
      this.db.entities,
      this.db.metadata,
      async () => {
        const row = await this.require(resource, id, true)
        const result = await deletionImpact(this.db, row)
        signal?.throwIfAborted()
        return result
      },
    )
  }
  async delete<K extends ResourceName>(
    resource: K,
    id: string,
    version: number,
  ): Promise<ResourceMap[K]> {
    return this.setDeleted(resource, id, version, true)
  }
  async restore<K extends ResourceName>(
    resource: K,
    id: string,
    version: number,
  ): Promise<ResourceMap[K]> {
    return this.setDeleted(resource, id, version, false)
  }
  private async setDeleted<K extends ResourceName>(
    resource: K,
    id: string,
    version: number,
    deleted: boolean,
  ): Promise<ResourceMap[K]> {
    await this.gate(undefined, true)
    this.writable(resource)
    if (['changes', 'versions', 'jobs'].includes(resource))
      throw problem(422, 'immutable-history')
    return this.write(async () => {
      const authorized = await this.require(resource, id, true)
      requireVersion(authorized, version)
      // Never persist a calculated progress value or display-only warnings.
      const previous =
        resource === 'projects' || resource === 'wbs'
          ? (await this.db.read(resource, id))!
          : authorized
      if (resource === 'projects' || resource === 'wbs') {
        const impact = await deletionImpact(
          this.db,
          previous as ResourceMap['projects' | 'wbs'],
        )
        if (impact.deleted === deleted) throw problem(412, 'version-conflict')
        if (impact.blockedBy) throw problem(422, impact.blockedBy)
      }
      if (resource === 'masters') {
        const master = previous as Master
        if (master.kind === 'resource') this.checkMaster('resource', 'canEdit')
      }
      if (deleted && resource === 'masters') {
        const master = previous as Master
        if (master.kind === 'resource') {
          const childMasters = (await this.db.all('masters')).filter(
            (row) => row.kind === 'resource' && !row.deletedAt,
          )
          if (
            childMasters.some((child) => {
              const values = {
                ...child.values,
                ...child.draft?.values,
                ...child.draftValues,
              }
              return values.parentId === id
            })
          )
            throw problem(422, 'has-children')
          const resourceRecord = await this.db
            .all('resources')
            .then((rows) => rows.find((row) => row.id === id))
          if (resourceRecord && !resourceRecord.deletedAt) {
            if (
              (await this.db.all('resources')).some(
                (row) => !row.deletedAt && row.parentId === id,
              )
            )
              throw problem(422, 'has-children')
            if (
              (await this.db.all('processes')).some(
                (row) =>
                  !row.deletedAt &&
                  (row.resourceIds.includes(id) ||
                    row.assigneeIds.includes(id) ||
                    row.resourceAllocations?.some(
                      (allocation) => allocation.resourceId === id,
                    )),
              )
            )
              throw problem(422, 'in-use')
          }
        }
      }
      if (
        deleted &&
        resource === 'processes' &&
        ((previous as Process).actualStartDate || (previous as Process).fixed)
      )
        throw problem(422, 'protected-process')
      if (
        deleted &&
        (await this.db.all(resource)).some(
          (row) => !row.deletedAt && field(row, 'parentId') === id,
        )
      )
        throw problem(422, 'has-children')
      if (
        deleted &&
        resource === 'resources' &&
        (await this.db.all('processes')).some(
          (row) =>
            !row.deletedAt &&
            (row.resourceIds.includes(id) ||
              row.assigneeIds.includes(id) ||
              row.resourceAllocations?.some(
                (allocation) => allocation.resourceId === id,
              )),
        )
      )
        throw problem(422, 'in-use')
      if (!deleted && resource === 'masters') {
        const master = previous as Master
        if (master.kind === 'resource') {
          const values = {
            ...master.values,
            ...master.draft?.values,
            ...master.draftValues,
          }
          const resourceRecord = await this.db.read('resources', id)
          const parentIds = new Set([
            master.values.parentId,
            values.parentId,
            resourceRecord?.parentId,
          ])
          const masters = await this.db.all('masters')
          for (const parentId of parentIds) {
            if (typeof parentId !== 'string' || !parentId) continue
            const parent = masters.find((row) => row.id === parentId)
            if (!parent || parent.deletedAt)
              throw problem(422, 'invalid-parent')
          }
        }
      }
      const entity = touch({ ...previous, deletedAt: deleted ? now() : null })
      if (!deleted && resource === 'processes')
        assignProcessCode(
          entity as Process,
          await this.db.all('processes'),
          processEntryPolicy(await this.db.all('masters')),
        )
      await this.db.put(resource, entity)
      if (resource === 'projects') {
        await setProjectProcessesDeleted(
          this.db,
          previous as Project,
          entity.deletedAt,
          (before, after, action) =>
            this.recordProcessHistory(before, after, action),
        )
      }
      if (resource === 'masters') {
        const master = previous as Master
        if (master.kind === 'resource') {
          const resourceRecord = (await this.db.all('resources')).find(
            (row) => row.id === id,
          )
          if (resourceRecord)
            await this.db.putResourceMirror(
              touch({
                ...resourceRecord,
                deletedAt: entity.deletedAt,
              }),
            )
        }
      }
      if (resource === 'processes') {
        await this.linkProcess(previous as Process, entity as Process)
        await this.recordProcessHistory(
          previous as Process,
          entity as Process,
          deleted ? 'delete' : 'restore',
        )
        if (deleted) {
          const references: {
            processes: Process[]
            alerts: ResourceMap['alerts'][]
          } = { processes: [], alerts: [] }
          for (const process of await this.db.all('processes')) {
            if (
              process.dependencies.includes(id) ||
              process.relationships?.some(
                (relation) =>
                  relation.targetProcessId === id && !relation.targetVersionId,
              )
            ) {
              references.processes.push(process)
              await this.db.put(
                'processes',
                touch({
                  ...process,
                  dependencies: process.dependencies.filter(
                    (key) => key !== id,
                  ),
                  relationships: process.relationships?.filter(
                    (relation) =>
                      relation.targetProcessId !== id ||
                      relation.targetVersionId,
                  ),
                }),
              )
            }
          }
          for (const alert of await this.db.all('alerts'))
            if (alert.processId === id) {
              references.alerts.push(alert)
              await this.db.put(
                'alerts',
                touch({ ...alert, status: 'resolved' }),
              )
            }
          await this.db.metadata.put({
            key: `deletion:${id}`,
            value: references,
          })
        } else {
          const references = (await this.db.metadata.get(`deletion:${id}`))
            ?.value as
            | { processes: Process[]; alerts: ResourceMap['alerts'][] }
            | undefined
          for (const saved of references?.processes ?? []) {
            const current = await this.db.read('processes', saved.id)
            if (current && current.version === saved.version + 1)
              await this.db.put(
                'processes',
                touch({
                  ...current,
                  dependencies: saved.dependencies,
                  relationships: saved.relationships,
                }),
              )
          }
          for (const saved of references?.alerts ?? []) {
            const current = await this.db.read('alerts', saved.id)
            if (current && current.version === saved.version + 1)
              await this.db.put(
                'alerts',
                touch({ ...current, status: saved.status }),
              )
          }
          await this.db.metadata.delete(`deletion:${id}`)
        }
      }
      if (resource === 'wbs') {
        await this.reconcileWbs((entity as ResourceMap['wbs']).projectId)
        await this.record(resource, entity, previous)
        return this.require(resource, id, true)
      }
      if (resource !== 'projects') await this.record(resource, entity, previous)
      if (resource === 'masters' && (entity as Master).kind === 'calendar')
        return this.calendarForRead(entity as Master) as ResourceMap[K]
      return entity
    })
  }
  private async baseProject(projectId: string, version: number) {
    const project = await this.require('projects', projectId)
    if (project.version !== version) throw problem(409, 'stale-change-set')
    return project
  }
  private async checkScheduleApproval(
    change: Change,
    confirmedVersion: number | undefined,
  ) {
    const project = await this.require('projects', change.projectId)
    if (project.version === change.baseVersion) return
    const published = (await this.db.all('masters')).filter(
      (row) =>
        row.kind === 'approval' &&
        row.status === 'published' &&
        !row.deletedAt &&
        row.values.enabled !== false,
    )
    const target = (row: Master) =>
      row.values.target || row.values.kind || 'all'
    const specific = published.filter((row) => target(row) === 'schedule')
    // With several equally specific rules, a less restrictive rule must
    // never silently disable the additional confirmation or the block.
    const options = (
      specific.length
        ? specific
        : published.filter((row) => target(row) === 'all')
    ).map((row) => row.values.scheduleConflict)
    // Compare the target revisions first. An unrelated edit can still change
    // a predecessor or parent, so validate the proposal over the current graph
    // before letting an approval through, even after explicit confirmation.
    const live = new Map(
      (await this.db.all('processes'))
        .filter((row) => !row.deletedAt && row.projectId === change.projectId)
        .map((row) => [row.id, row]),
    )
    const affected: Process[] = []
    const removed: Process[] = []
    for (const diff of change.diffs) {
      if (diff.resource !== 'processes') continue
      const current = live.get(diff.entityId)
      if (diff.before && current?.version !== diff.before.version)
        throw problem(409, 'stale-change-set', {
          process: [(diff.before as Process).name],
        })
      if (diff.after) {
        const row = diff.after as Process
        live.set(row.id, row)
        affected.push(row)
      } else if (current) {
        live.delete(current.id)
        removed.push(current)
      }
    }
    if (options.includes('stop-approval'))
      throw problem(409, 'schedule-approval-blocked')
    const proposed = Array.from(live.values())
    for (const row of removed) {
      if (
        proposed.some(
          (other) =>
            other.parentId === row.id || other.dependencies.includes(row.id),
        )
      )
        throw problem(409, 'schedule-invalid-process', { process: [row.name] })
    }
    for (const row of affected) {
      try {
        await this.validate('processes', { ...row }, proposed)
      } catch (error) {
        if (
          !(error instanceof ApiError) ||
          ![404, 422].includes(error.problem.status)
        )
          throw error
        throw problem(409, 'schedule-invalid-process', { process: [row.name] })
      }
    }
    if (
      options.includes('confirm-again') &&
      confirmedVersion !== project.version
    )
      throw problem(409, 'schedule-approval-confirmation', {
        projectVersion: [String(project.version)],
      })
  }
  private async wbsConfiguration() {
    const masters = (await this.db.all('masters')).filter(
      (master) => master.status === 'published' && !master.deletedAt,
    )
    const values = masters.find(
      (master) => master.kind === 'progress-policy',
    )?.values
    if (
      !values ||
      !['same', 'separate'].includes(String(values.wbsProgress)) ||
      !['unset', 'simple-average', 'manual'].includes(
        String(values.zeroWeight),
      ) ||
      !['unset', 'exclude', 'zero'].includes(String(values.missingWeight)) ||
      !['round', 'floor', 'ceil'].includes(String(values.roundingMode)) ||
      (values.roundingPrecision !== null &&
        (typeof values.roundingPrecision !== 'number' ||
          !Number.isInteger(values.roundingPrecision) ||
          values.roundingPrecision < 0 ||
          values.roundingPrecision > 10))
    )
      throw problem(422, 'invalid-progress-policy')
    return {
      mode: values.wbsProgress as 'same' | 'separate',
      aggregation: {
        zeroWeight: values.zeroWeight,
        missingWeight: values.missingWeight,
        rounding: {
          precision: values.roundingPrecision,
          mode: values.roundingMode,
        },
      } as NonNullable<ResourceMap['wbs']['progressAggregation']>,
      warningRules: masters.find(
        (master) =>
          master.kind === 'alert-rule' && master.values.enabled !== false,
      )?.values,
    }
  }
  private async projectWbs(
    row: ResourceMap['wbs'],
  ): Promise<ResourceMap['wbs']> {
    const configuration = await this.wbsConfiguration()
    const projected = {
      ...row,
      progressAggregation: row.progressAggregation ?? configuration.aggregation,
    }
    const allProcesses = (await this.db.all('processes')).filter(
      (process) => !process.deletedAt && this.visible('processes', process),
    )
    const linked = allProcesses.filter((process) =>
      row.processIds.includes(process.id),
    )
    if (configuration.mode === 'same' && linked.length) {
      projected.startDate = linked.map((process) => process.startDate).sort()[0]
      projected.endDate = linked
        .map((process) => process.endDate)
        .sort()
        .at(-1)!
      projected.effort = linked.some((process) => process.effort === null)
        ? null
        : linked.reduce((sum, process) => sum + process.effort!, 0)
      if (row.progressPolicy !== 'effort-weighted')
        projected.progress =
          linked.length === 1
            ? linked[0].progress
            : aggregateProgress(
                linked,
                projected.progressAggregation,
                row.progress,
              )
      projected.remainingEffort =
        projected.effort === null || projected.progress === null
          ? null
          : projected.effort! * (1 - projected.progress / 100)
    }
    const warnings: NonNullable<ResourceMap['wbs']['warnings']> = []
    const rules = configuration.warningRules
    const elapsed = (date: string) =>
      Math.floor(
        (Date.now() - Date.parse(`${date.slice(0, 10)}T00:00:00Z`)) / 86400000,
      )
    for (const issue of row.issueRecords ?? [])
      if (
        issue.status === 'open' &&
        issue.dueDate &&
        typeof rules?.issueThresholdDays === 'number' &&
        elapsed(issue.dueDate) > rules.issueThresholdDays
      )
        warnings.push({
          code: 'overdue-issue',
          issueId: issue.id,
          names: { ja: '課題の期限を超過しています', en: 'Issue is overdue' },
        })
    if (
      row.kind === 'milestone' &&
      row.status !== 'completed' &&
      projected.endDate &&
      typeof rules?.milestoneThresholdDays === 'number' &&
      elapsed(projected.endDate) > rules.milestoneThresholdDays
    )
      warnings.push({
        code: 'milestone-delay',
        names: { ja: '節目が遅延しています', en: 'Milestone is delayed' },
      })
    if (rules?.gateWarning === true && row.gate === 'pending')
      warnings.push({
        code: 'gate-unapproved',
        names: { ja: 'ゲートが未承認です', en: 'Gate is not approved' },
      })
    if (rules?.predecessorWarning === true)
      for (const id of row.dependencies ?? []) {
        const predecessor = await this.db.read('wbs', id)
        if (
          predecessor &&
          !predecessor.deletedAt &&
          this.visible('wbs', predecessor) &&
          predecessor.status !== 'completed'
        )
          warnings.push({
            code: 'predecessor-incomplete',
            names: {
              ja: '先行タスクが未完了です',
              en: 'Predecessor task is incomplete',
            },
          })
      }
    if (
      typeof rules?.staleProgressDays === 'number' &&
      row.status !== 'completed' &&
      elapsed(row.updatedAt) > rules.staleProgressDays
    )
      warnings.push({
        code: 'stale-progress',
        names: {
          ja: '進捗が更新されていません',
          en: 'Progress has not been updated',
        },
      })
    return { ...projected, warnings }
  }
  private async reconcileWbs(projectId: string) {
    const configuration = await this.wbsConfiguration()
    const rows = (await this.db.all('wbs')).filter(
      (row) => row.projectId === projectId && !row.deletedAt,
    )
    const numbers = wbsNumberChanges(rows, 'save')
    for (const [index, row] of rows.entries()) {
      const code = numbers.get(row.id)
      if (!code) continue
      rows[index] = touch({ ...row, code })
      await this.db.put('wbs', rows[index])
    }
    for (let depth = 0; depth < rows.length; depth++) {
      let changed = false
      for (const row of rows) {
        if (row.progressPolicy !== 'effort-weighted') continue
        const children = rows.filter((child) => child.parentId === row.id)
        if (!children.length) continue
        const progress = aggregateProgress(
          children.map((child) => ({
            progress: child.progress,
            effort: child.effort ?? null,
          })),
          row.progressAggregation ?? configuration.aggregation,
          row.progress,
        )
        if (row.progress !== progress) {
          row.progress = progress
          row.remainingEffort =
            progress === null || row.effort === null || row.effort === undefined
              ? null
              : row.effort * (1 - progress / 100)
          await this.db.put('wbs', touch(row))
          changed = true
        }
      }
      if (!changed) break
    }
  }
  private async storePreview(
    projectId: string,
    baseVersion: number,
    kind: Change['kind'],
    reason: string,
    diffs: ChangeDiff[],
    exclusions: Change['exclusions'],
    warnings: string[] = [],
  ) {
    const change: Change = {
      ...entityBase(),
      projectId,
      baseVersion,
      kind,
      reason,
      status: 'preview',
      requestedBy: this.user().id,
      decidedBy: null,
      decisionReason: null,
      diffs,
      exclusions,
      warnings,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    }
    await this.db.put('changes', change)
    return change
  }
  async previewChange(input: SchedulePreviewInput): Promise<Change> {
    await this.gate(undefined, true)
    this.writable('processes')
    return this.write(async () => {
      await this.baseProject(input.projectId, input.baseVersion)
      // The preview writes no processes. Validate every patch against the
      // same transaction snapshot, and discard it before the next request.
      const processes = await this.db.all('processes')
      const all = processes.filter(
        (row) => row.projectId === input.projectId && !row.deletedAt,
      )
      const batch = input.patches?.length
        ? {
            processes,
            masters: await this.db.all('masters'),
          }
        : undefined
      const diffs: ChangeDiff[] = [],
        exclusions: Change['exclusions'] = []
      const candidates = new Map<string, Process>()
      const masters = await this.db.all('masters')
      const keepDates = allocationDates.keepsAllocationDates(masters)
      const calendars = new Map(
        masters
          .filter(
            (row) =>
              row.kind === 'calendar' &&
              row.status === 'published' &&
              !row.deletedAt,
          )
          .map((row) => [row.id, row]),
      )
      const apply = async (
        id: string,
        startDate: string,
        endDate: string,
        source?: Process,
        workingDays?: number,
      ) => {
        const before = source ?? (await this.require('processes', id))
        if (before.projectId !== input.projectId)
          throw problem(404, 'not-found')
        validateDates(startDate, endDate)
        if (before.actualStartDate || before.actualEndDate) {
          exclusions.push({ entityId: id, reason: 'actual-protected' })
          return
        }
        if (before.fixed) {
          exclusions.push({ entityId: id, reason: 'fixed' })
          return
        }
        let period = { startDate, endDate }
        if (input.skipHolidays) {
          const entry = calendars.get(before.calendarId)
          const calendar = scheduleCalendar(entry)
          if (
            daysBetween(before.startDate, startDate) ===
            daysBetween(before.endDate, endDate)
          ) {
            const target =
              workingDays === undefined ||
              entry?.values.shiftUnit === 'calendar'
                ? startDate
                : calendar.move(before.startDate, workingDays)
            period =
              entry?.values.shiftDuration === 'adjust'
                ? {
                    startDate: calendar.adjust(target),
                    endDate: calendar.adjust(
                      shift(
                        before.endDate,
                        daysBetween(before.startDate, target),
                      ),
                    ),
                  }
                : calendar.relocate(before, target)
          } else {
            period = {
              startDate: calendar.adjust(startDate),
              endDate: calendar.adjust(endDate),
            }
          }
        }
        candidates.set(id, {
          ...(candidates.get(id) ?? before),
          ...period,
        })
      }
      for (const edit of input.edits)
        await apply(
          edit.processId,
          edit.startDate,
          edit.endDate,
          undefined,
          input.workingDays,
        )
      for (const patch of input.patches ?? []) {
        const before = await this.require('processes', patch.processId)
        if (before.projectId !== input.projectId)
          throw problem(404, 'not-found')
        if (before.fixed || before.actualStartDate || before.actualEndDate) {
          exclusions.push({
            entityId: before.id,
            reason: before.fixed ? 'fixed' : 'actual-protected',
          })
          continue
        }
        const after = {
          ...(candidates.get(before.id) ?? before),
          ...patch.changes,
        }
        await this.validate('processes', after, all, batch)
        candidates.set(before.id, after)
      }
      if (input.includeChildren) {
        const expanded = new Set<string>()
        for (let depth = 0; depth < 10; depth++) {
          for (const [id, candidate] of [...candidates]) {
            if (expanded.has(id)) continue
            expanded.add(id)
            const before = all.find((row) => row.id === id)!
            const displacement = daysBetween(
              before.startDate,
              candidate.startDate,
            )
            for (const child of all.filter((row) => row.parentId === id)) {
              if (!candidates.has(child.id))
                await apply(
                  child.id,
                  shift(child.startDate, displacement),
                  shift(child.endDate, displacement),
                  child,
                  input.workingDays,
                )
            }
          }
        }
      }
      for (const dependency of input.dependencies ?? []) {
        const before = await this.require('processes', dependency.processId)
        const predecessor = await this.require(
          'processes',
          dependency.predecessorId,
        )
        if (
          before.projectId !== input.projectId ||
          predecessor.projectId !== input.projectId
        )
          throw problem(404, 'not-found')
        if (before.fixed || before.actualStartDate || before.actualEndDate) {
          exclusions.push({
            entityId: before.id,
            reason: before.fixed ? 'fixed' : 'actual-protected',
          })
          continue
        }
        if (!Number.isInteger(dependency.lag)) throw problem(422, 'invalid-lag')
        const planned = candidates.get(before.id) ?? before
        const links = (planned.dependencyLinks ?? []).filter(
          (link) => link.processId !== predecessor.id,
        )
        candidates.set(before.id, {
          ...planned,
          dependencies: [...new Set([...planned.dependencies, predecessor.id])],
          dependencyLinks: [
            ...links,
            {
              processId: predecessor.id,
              type: dependency.type,
              lag: dependency.lag,
            },
          ],
        })
      }
      const byId = new Map(all.map((row) => [row.id, row]))
      const childrenByParent = new Map<string, Process[]>()
      for (const row of all) {
        if (!row.parentId) continue
        const children = childrenByParent.get(row.parentId) ?? []
        children.push(row)
        childrenByParent.set(row.parentId, children)
      }
      const completed = new Set<string>(),
        visiting = new Set<string>()
      const validateGraph = (id: string) => {
        if (visiting.has(id)) throw problem(422, 'dependency-cycle')
        if (completed.has(id)) return
        visiting.add(id)
        for (const next of (candidates.get(id) ?? byId.get(id))?.dependencies ??
          [])
          validateGraph(next)
        visiting.delete(id)
        completed.add(id)
      }
      for (const process of all) validateGraph(process.id)

      // A parent can itself be a predecessor. Alternate both rules until
      // stable, rejecting circular parent/dependency constraints.
      for (let pass = 0; pass <= all.length; pass++) {
        let changed = false
        if (input.aggregateParent !== false) {
          for (const [id, group] of childrenByParent) {
            const parent = byId.get(id)
            if (!parent) continue
            const children = group.map((row) => candidates.get(row.id) ?? row)
            if (
              !children.some((row) => candidates.has(row.id)) ||
              !children.length ||
              parent.fixed ||
              parent.actualStartDate ||
              parent.actualEndDate
            )
              continue
            const startDate = children.map((row) => row.startDate).sort()[0],
              endDate = children
                .map((row) => row.endDate)
                .sort()
                .at(-1)!
            const previous = candidates.get(parent.id) ?? parent
            if (
              previous.startDate !== startDate ||
              previous.endDate !== endDate
            ) {
              candidates.set(parent.id, { ...previous, startDate, endDate })
              changed = true
            }
          }
        }
        if (input.cascade) {
          for (const successor of all) {
            if (exclusions.some((e) => e.entityId === successor.id)) continue
            const planned = candidates.get(successor.id) ?? successor
            let offset = 0
            for (const predecessorId of planned.dependencies) {
              const predecessor =
                candidates.get(predecessorId) ??
                (input.dependencies?.some(
                  (link) =>
                    link.processId === planned.id &&
                    link.predecessorId === predecessorId,
                )
                  ? byId.get(predecessorId)
                  : undefined)
              if (!predecessor) continue
              const link = planned.dependencyLinks?.find(
                (row) => row.processId === predecessorId,
              )
              const type = link?.type ?? 'FS',
                lag = link?.lag ?? 0
              const threshold = shift(
                type === 'FS' || type === 'FF'
                  ? predecessor.endDate
                  : predecessor.startDate,
                lag + (type === 'FS' ? 1 : 0),
              )
              offset = Math.max(
                offset,
                daysBetween(
                  type === 'FS' || type === 'SS'
                    ? planned.startDate
                    : planned.endDate,
                  threshold,
                ),
              )
            }
            if (offset > 0) {
              await apply(
                successor.id,
                shift(planned.startDate, offset),
                shift(planned.endDate, offset),
                planned,
              )
              if (candidates.has(successor.id)) changed = true
            }
          }
        }
        if (!changed) break
        if (pass === all.length) throw problem(422, 'dependency-cycle')
      }
      for (const [id, candidate] of candidates) {
        const before = await this.require('processes', id)
        const after = { ...before, ...candidate }
        if (
          before.resourceAllocations?.length &&
          (before.startDate !== after.startDate ||
            before.endDate !== after.endDate)
        )
          after.resourceAllocations = allocationDates.movedAllocations(
            before,
            after,
            keepDates,
          )
        if (JSON.stringify(before) !== JSON.stringify(after))
          diffs.push({ resource: 'processes', entityId: id, before, after })
      }
      return this.storePreview(
        input.projectId,
        input.baseVersion,
        'schedule',
        input.reason,
        diffs,
        exclusions,
      )
    })
  }
  private async idempotent<T>(
    key: string,
    body: unknown,
    operation: () => Promise<T>,
  ): Promise<T> {
    if (!key.trim()) throw problem(400, 'idempotency-key-required')
    const metadataKey = `operation:${this.user().id}:${key}`
    const fingerprint = stableJson(body)
    const stored = (await this.db.metadata.get(metadataKey))?.value as
      { fingerprint: string; result: T } | undefined
    if (stored) {
      if (
        stored.result &&
        typeof stored.result === 'object' &&
        'kind' in stored.result &&
        stored.result.kind === 'master' &&
        'diffs' in stored.result
      ) {
        const change = stored.result as unknown as Change
        if (!this.visible('changes', change)) throw problem(404, 'not-found')
        stored.result = this.changeForRead(change) as T
      }
      if (stored.fingerprint !== fingerprint)
        throw problem(409, 'idempotency-conflict')
      return stored.result
    }
    const result = await operation()
    await this.db.metadata.put({
      key: metadataKey,
      value: { fingerprint, result },
    })
    return result
  }
  async submitChange(input: SubmitChangeInput) {
    await this.gate(undefined, true)
    this.writable('processes')
    return this.write(() =>
      this.idempotent(
        input.idempotencyKey,
        { operation: 'submit', ...input },
        async () => {
          const preview = await this.require('changes', input.previewId)
          if (preview.status !== 'preview')
            throw problem(409, 'invalid-transition')
          if (preview.expiresAt < now()) throw problem(409, 'expired-preview')
          const release =
            preview.kind === 'actual-release'
              ? await this.require('processes', preview.diffs[0].entityId)
              : undefined
          const exception = release
            ? (
                await this.applicableExceptions(preview.projectId, release)
              ).find((exception) => exception.code === preview.exceptionCode)
            : undefined
          if (
            release &&
            (!exception ||
              (exception.roleIds.length &&
                !exception.roleIds.some((role) =>
                  [
                    ...this.user().roles,
                    ...(this.user().basicRoles ?? []),
                  ].includes(role as BasicRole),
                )))
          )
            throw problem(403, 'exception-not-permitted')
          if (!input.reason.trim() && (!exception || exception.reasonRequired))
            throw problem(422, 'validation-failed', { reason: ['required'] })
          await this.baseProject(preview.projectId, preview.baseVersion)
          if (!preview.diffs.length) throw problem(422, 'no-changes')
          const change: Change = touch({
            ...preview,
            status: 'pending' as const,
            reason: input.reason,
          })
          change.requestedAt = now()
          if (release && exception && !exception.approvalRequired) {
            const diff = preview.diffs[0]
            if (release.version !== diff.before?.version)
              throw problem(409, 'stale-change-set')
            const after = touch({
              ...(diff.after as Process),
              version: release.version,
            })
            await this.validate('processes', after)
            await this.db.put('processes', after)
            await this.linkProcess(release, after)
            await this.recordProcessHistory(
              release,
              after,
              'approval',
              input.reason,
            )
            change.status = 'approved'
            change.approvalRequired = false
            change.decidedBy = this.user().id
            change.decidedByName = this.user().name
            change.decidedAt = now()
            change.decisionReason = input.reason
          }
          await this.db.put('changes', change)
          if (change.status === 'approved')
            await this.snapshot(change.projectId, change.id, this.user().id)
          return change
        },
      ),
    )
  }
  async decideChange(input: DecideChangeInput) {
    await this.gate(undefined, true)
    if (!this.user().roles.includes('approver'))
      throw problem(403, 'approver-required')
    return this.write(async () => {
      const operation = async () => {
        // Repeat the access check in the transaction after any wait for a writer.
        await this.refreshAccess()
        const change = await this.require('changes', input.changeId)
        const { policy, delegation } = this.approvalFor(change)
        const approve = input.decision === 'approve'
        if (!(approve ? policy.canApprove : policy.canReturn))
          throw problem(403, 'approver-required')
        requireVersion(change, input.version)
        if (change.status !== 'pending')
          throw problem(409, 'invalid-transition')
        if (
          !input.reason.trim() &&
          (approve ? policy.approveReasonRequired : policy.returnReasonRequired)
        )
          throw problem(422, 'validation-failed', { reason: ['required'] })
        if (input.decision === 'approve') {
          // Schedule proposals carry versions for every affected process.
          // Other workflows (e.g. project restore) depend on the whole snapshot.
          if (change.kind === 'schedule')
            await this.checkScheduleApproval(
              change,
              input.confirmedProjectVersion,
            )
          else if (change.kind !== 'master')
            await this.baseProject(change.projectId, change.baseVersion)
          if (change.kind === 'actual-release') {
            const process = await this.require(
              'processes',
              change.diffs[0].entityId,
            )
            const exception = (
              await this.applicableExceptions(change.projectId, process)
            ).find((exception) => exception.code === change.exceptionCode)
            if (!exception) throw problem(403, 'exception-not-permitted')
          }
          if (change.kind === 'master') {
            const proposed = change.diffs.find(
              (diff) => diff.resource === 'resources',
            )?.after as Resource | undefined
            const master = change.diffs.find(
              (diff) => diff.resource === 'masters',
            )?.after as Master | undefined
            if (proposed && master) {
              const checked = await this.resourceFromMaster(master)
              if (checked.projectId !== proposed.projectId)
                throw problem(409, 'stale-change-set')
            }
          }
          const entries = change.diffs.filter(
            (diff) => diff.resource === 'processes',
          )
          if (entries.length)
            validateProposedEntries(
              entries,
              await this.db.all('processes'),
              processEntryPolicy(await this.db.all('masters')),
            )
          for (const diff of change.diffs) {
            const current = await this.db.read(diff.resource, diff.entityId)
            if (
              diff.before &&
              (!current || current.version !== diff.before.version)
            ) {
              if (change.kind === 'schedule' && diff.resource === 'processes') {
                const before = diff.before as Process
                throw problem(409, 'stale-change-set', {
                  process: [before.name],
                })
              }
              throw problem(409, 'stale-change-set')
            }
            if (!diff.before && current && !current.deletedAt)
              throw problem(409, 'stale-change-set')
            if (
              diff.resource === 'processes' &&
              current &&
              change.kind !== 'actual-release' &&
              ((current as Process).actualStartDate ||
                (current as Process).actualEndDate ||
                (current as Process).fixed)
            )
              throw problem(409, 'protected-process')
            if (diff.after) {
              const after = touch({
                ...diff.after,
                version: current?.version ?? 0,
              } as ResourceMap[ResourceName])
              if (diff.resource === 'masters' || diff.resource === 'resources')
                await this.validate(diff.resource, after as Master | Resource)
              if (change.kind === 'master' && diff.resource === 'resources')
                await this.db.putResourceMirror(after as Resource)
              else await this.db.put(diff.resource, after)
              if (diff.resource === 'processes')
                await this.recordProcessHistory(
                  current as Process | null,
                  after as Process,
                  'approval',
                  input.reason,
                )
            } else if (current) {
              const deleted = touch({ ...current, deletedAt: now() })
              await this.db.put(diff.resource, deleted)
              if (diff.resource === 'processes')
                await this.recordProcessHistory(
                  current as Process,
                  deleted as Process,
                  'approval',
                  input.reason,
                )
            }
          }
          for (const diff of change.diffs) {
            if (diff.resource === 'processes') {
              const after = await this.db.read('processes', diff.entityId)
              if (after)
                await this.linkProcess(diff.before as Process | null, after)
            }
            if (diff.resource === 'wbs' && diff.after)
              await this.syncWbsProcesses(
                diff.before as ResourceMap['wbs'] | null,
                diff.after as ResourceMap['wbs'],
              )
          }
          if (change.diffs.some((diff) => diff.resource === 'wbs'))
            await this.reconcileWbs(change.projectId)
        }
        for (const job of await this.db.all('jobs')) {
          if (!job.rows.some((row) => row.approvalId === change.id)) continue
          const rows = job.rows.map((row) =>
            row.approvalId === change.id
              ? {
                  ...row,
                  status:
                    input.decision === 'approve'
                      ? ('applied' as const)
                      : ('failed' as const),
                  errors:
                    input.decision === 'approve'
                      ? {}
                      : { approval: ['returned'] },
                }
              : row,
          )
          const status = rows.some((row) => row.status === 'pending')
            ? ('pending' as const)
            : rows.some((row) => row.status === 'failed')
              ? ('failed' as const)
              : ('completed' as const)
          await this.db.put('jobs', touch({ ...job, rows, status }))
        }
        const result = touch({
          ...change,
          status:
            input.decision === 'approve'
              ? ('approved' as const)
              : ('returned' as const),
          decidedBy: this.user().id,
          decidedByName: this.user().name,
          ...(delegation && { delegation }),
          decisionReason: input.reason,
          decidedAt: now(),
        })
        await this.db.put('changes', result)
        if (input.decision === 'approve' && change.kind !== 'master')
          await this.snapshot(change.projectId, change.id, this.user().id)
        if (change.kind === 'draft-promotion')
          for (const row of await this.db.metadata.toArray()) {
            if (!row.key.startsWith('draft:')) continue
            const draft = row.value as PlanDraft
            if (draft.promotionChangeId === change.id)
              await this.db.metadata.put({
                ...row,
                value: touch({
                  ...draft,
                  status:
                    input.decision === 'approve'
                      ? 'promoted'
                      : draft.sharedWith.length
                        ? 'shared'
                        : 'draft',
                  promotionChangeId:
                    input.decision === 'approve' ? change.id : null,
                }),
              })
          }
        return result
      }
      return input.idempotencyKey
        ? this.idempotent(
            input.idempotencyKey,
            { operation: 'decision', ...input },
            operation,
          )
        : operation()
    })
  }
  async previewWbsChange(
    input: Parameters<WorkspaceApi['previewWbsChange']>[0],
  ): Promise<Change> {
    await this.gate(undefined, true)
    this.writable('wbs')
    return this.write(async () => {
      const row = await this.require('wbs', input.wbsId)
      requireVersion(row, input.version)
      if (row.projectId !== input.projectId) throw problem(404, 'not-found')
      const project = await this.baseProject(input.projectId, input.baseVersion)
      const after = {
        ...row,
        ...input.patches,
        startDate: input.startDate,
        endDate: input.endDate,
      }
      if (
        input.patches?.name !== undefined &&
        input.patches.names === undefined
      )
        after.names = { ja: input.patches.name, en: input.patches.name }
      await this.validate('wbs', after)
      if (
        (await this.wbsConfiguration()).mode === 'same' &&
        row.processIds.length
      ) {
        if (
          !row.startDate ||
          !row.endDate ||
          !input.startDate ||
          !input.endDate
        )
          throw problem(422, 'mapped-date-required')
        const startDelta =
          (Date.parse(input.startDate) - Date.parse(row.startDate)) / 86400000
        const endDelta =
          (Date.parse(input.endDate) - Date.parse(row.endDate)) / 86400000
        const processes = await Promise.all(
          row.processIds.map((id) => this.require('processes', id)),
        )
        const preview = await this.previewChange({
          projectId: project.id,
          baseVersion: project.version,
          reason: input.reason,
          edits: processes.map((process) => ({
            processId: process.id,
            startDate: shift(process.startDate, startDelta),
            endDate: shift(process.endDate, endDelta),
          })),
        })
        if (
          input.patches &&
          'progress' in input.patches &&
          after.progress === null
        )
          throw problem(422, 'unknown-process-progress')
        const efforts =
          input.patches &&
          'effort' in input.patches &&
          typeof after.effort === 'number'
            ? allocateEffort(
                after.effort,
                processes.map(() => 1),
                null,
                'last',
              )
            : null
        for (const diff of preview.diffs) {
          if (diff.resource !== 'processes' || !diff.after) continue
          const index = processes.findIndex(
            (process) => process.id === diff.entityId,
          )
          if (index === -1) continue
          const candidate = diff.after as Process
          if (input.patches && 'progress' in input.patches)
            candidate.progress = after.progress!
          if (input.patches && 'effort' in input.patches)
            candidate.effort = efforts ? efforts[index].effort : null
          await this.validate('processes', candidate)
        }
        if (input.patches && Object.keys(input.patches).length)
          preview.diffs.push({
            resource: 'wbs',
            entityId: row.id,
            before: row,
            after,
          })
        await this.db.put('changes', preview)
        return preview
      }
      const protectedRow = Boolean(row.actualStartDate || row.actualEndDate)
      return this.storePreview(
        project.id,
        project.version,
        'schedule',
        input.reason,
        protectedRow
          ? []
          : [{ resource: 'wbs', entityId: row.id, before: row, after }],
        protectedRow ? [{ entityId: row.id, reason: 'actual-protected' }] : [],
      )
    })
  }
  async trialGeneration(input: GenerationInput) {
    await this.gate(undefined, true)
    this.writable('processes')
    return this.write(async () => {
      const project = await this.baseProject(input.projectId, input.baseVersion)
      const template = await this.require(
        'masters',
        input.templateId ?? 'template-standard',
      )
      if (
        !['formula', 'template'].includes(template.kind) ||
        template.status !== 'published'
      )
        throw problem(422, 'unpublished-template')
      if (
        input.templateVersion !== undefined &&
        input.templateVersion !== template.version
      )
        throw problem(409, 'template-version-conflict')
      const multiplier = input.effortMultiplier ?? 1
      if (!Number.isFinite(multiplier) || multiplier < 0)
        throw problem(422, 'validation-failed', {
          effortMultiplier: ['invalid-number'],
        })
      const storedProcesses = await this.db.all('processes')
      const all = storedProcesses.filter(
        (row) => row.projectId === project.id && !row.deletedAt,
      )
      const rules = await this.effectiveGenerationRules(project.id, template)
      const startDate =
        input.startDate ??
        (!rules.baseDateRequired &&
        template.values.baseDateSource === 'project-start'
          ? project.startDate
          : null)
      if (!dateValid(startDate))
        throw problem(422, 'validation-failed', {
          startDate: [
            rules.baseDateRequired && !input.startDate
              ? 'required'
              : 'invalid-date',
          ],
        })
      if (rules.overwritePolicyRequired && !input.policy)
        throw problem(422, 'validation-failed', { policy: ['required'] })
      const policy = input.policy ?? template.values.defaultOverwritePolicy
      if (!['preserve-manual', 'replace-generated'].includes(String(policy)))
        throw problem(422, 'invalid-generation-policy')
      const diffs: ChangeDiff[] = [],
        exclusions: Change['exclusions'] = []
      let names = [
        ['準備', 'Preparation'],
        ['製作', 'Manufacturing'],
        ['検証', 'Verification'],
      ]
      const allocation = (await this.db.all('masters')).find(
        (master) =>
          master.kind === 'allocation' &&
          master.status === 'published' &&
          !master.deletedAt,
      )
      const allocationValues = allocation?.values
      const baseEffort = template.values.baseEffort
      const duration = template.values.duration
      if (
        typeof baseEffort !== 'number' ||
        !Number.isFinite(baseEffort) ||
        baseEffort < 0 ||
        typeof duration !== 'number' ||
        !Number.isInteger(duration) ||
        duration < 1
      )
        throw problem(422, 'invalid-template')
      const conditions = {
        ...Object.fromEntries(
          (template.inputDefinitions ?? []).map((definition) => [
            definition.id,
            definition.defaultValue,
          ]),
        ),
        ...input.conditions,
      }
      for (const definition of template.inputDefinitions ?? []) {
        const value = conditions[definition.id]
        if (
          definition.required &&
          (value === null || value === undefined || value === '')
        )
          throw problem(422, 'validation-failed', {
            [definition.id]: ['required'],
          })
        if (
          value !== null &&
          value !== undefined &&
          ((definition.type === 'number' &&
            (typeof value !== 'number' || !Number.isFinite(value))) ||
            (['text', 'select', 'date'].includes(definition.type) &&
              typeof value !== 'string'))
        )
          throw problem(422, 'validation-failed', {
            [definition.id]: ['invalid-type'],
          })
      }
      const structure = template.children?.length
        ? expandTemplate(
            template,
            conditions,
            (await this.db.all('masters')).filter((master) =>
              this.visible('masters', master),
            ),
          )
        : null
      if (structure)
        names = structure.map((node) => [node.names.ja, node.names.en])
      const keyAt = (index: number) =>
        structure
          ? `${template.id}:node:${structure[index].path}`
          : `${template.id}:${index}`
      let parentEffort = baseEffort * multiplier
      const formula =
        typeof template.values.expression === 'string' &&
        template.values.expression.trim()
          ? template.values.expression
          : 'baseEffort * multiplier'
      if (formula !== 'baseEffort * multiplier') {
        try {
          parentEffort = evaluateArithmetic(
            formula,
            Object.fromEntries(
              Object.entries({ ...conditions, baseEffort, multiplier }).filter(
                (pair): pair is [string, number] => typeof pair[1] === 'number',
              ),
            ),
          )
        } catch {
          throw problem(422, 'invalid-expression')
        }
      }
      if (
        !Number.isFinite(parentEffort) ||
        parentEffort < 0 ||
        !allocationValues ||
        ![
          'equal',
          'ratio',
          'fixed',
          'manual',
          'duration',
          'quantity',
          'capacity',
        ].includes(String(allocationValues.method)) ||
        !['first', 'last'].includes(String(allocationValues.residualTarget)) ||
        (allocationValues.rounding !== null &&
          (typeof allocationValues.rounding !== 'number' ||
            !Number.isFinite(allocationValues.rounding) ||
            allocationValues.rounding <= 0)) ||
        typeof allocationValues.unit !== 'string' ||
        !allocationValues.unit.trim()
      )
        throw problem(422, 'invalid-allocation')
      const method = String(allocationValues.method)
      const weights = names.map((_, index) =>
        method === 'equal'
          ? 1
          : method === 'duration'
            ? (structure?.[index].duration ?? duration)
            : allocationValues[
                `${method === 'ratio' ? 'weight' : ['manual', 'fixed'].includes(method) ? 'effort' : method}${index + 1}`
              ],
      )
      if (
        weights.some(
          (weight) =>
            typeof weight !== 'number' ||
            !Number.isFinite(weight) ||
            weight < 0,
        ) ||
        (['fixed', 'manual'].includes(method) &&
          Math.abs(
            (weights as number[]).reduce((sum, weight) => sum + weight, 0) -
              parentEffort,
          ) > 1e-7)
      )
        throw problem(422, 'invalid-allocation')
      const existing = names.map((_, index) =>
        all.find((process) => process.generationKey === keyAt(index)),
      )
      const editable = existing.map(
        (process) =>
          !(
            process?.actualStartDate ||
            process?.actualEndDate ||
            process?.fixed ||
            (process?.source === 'manual' && policy === 'preserve-manual')
          ),
      )
      const candidateIds = existing.map(
        (process, index) =>
          process?.id ??
          (structure
            ? crypto.randomUUID()
            : `generated-${project.id}-${template.id}-${index}`),
      )
      const retainedEffort = existing.reduce(
        (sum, process, index) =>
          sum + (!editable[index] ? (process?.effort ?? 0) : 0),
        0,
      )
      if (
        retainedEffort > parentEffort + 1e-7 ||
        existing.some(
          (process, index) => !editable[index] && process?.effort === null,
        )
      )
        throw problem(422, 'protected-effort-not-allocatable')
      let allocated: { effort: number; residual: number }[] = []
      try {
        if (editable.some(Boolean))
          allocated = allocateEffort(
            parentEffort - retainedEffort,
            (weights as number[]).filter((_, index) => editable[index]),
            allocationValues.rounding as number | null,
            allocationValues.residualTarget as 'first' | 'last',
          )
      } catch {
        throw problem(422, 'invalid-allocation')
      }
      let allocatedIndex = 0
      const allocatedRows = existing.map((process, index) =>
        editable[index]
          ? allocated[allocatedIndex++]
          : { effort: process!.effort!, residual: 0 },
      )
      const validFrom =
        typeof template.values.validFrom === 'string' &&
        template.values.validFrom
          ? template.values.validFrom
          : null
      const validTo =
        typeof template.values.validTo === 'string' && template.values.validTo
          ? template.values.validTo
          : null
      if (
        (validFrom && (!dateValid(validFrom) || startDate! < validFrom)) ||
        (validTo && (!dateValid(validTo) || startDate! > validTo))
      )
        throw problem(422, 'template-outside-validity')
      const inherited = await this.inheritedAttributes(project)
      // Allocate only new numbers. A regenerated process keeps the code
      // already used by the workbook, even if earlier codes have freed up.
      const entryPolicy = processEntryPolicy(await this.db.all('masters'))
      const reserved = new Set(
        (entryPolicy.duplicateCode === 'all-projects' ? storedProcesses : all)
          .filter((row) => !row.deletedAt)
          .map((row) => row.code.trim()),
      )
      let nextCode = 1
      function generationCode() {
        while (reserved.has('GEN-' + nextCode)) nextCode++
        const code = 'GEN-' + nextCode++
        reserved.add(code)
        return code
      }
      names.forEach(([ja, en], i) => {
        const generationKey = keyAt(i),
          before = all.find((row) => row.generationKey === generationKey)
        if (before?.actualStartDate || before?.actualEndDate) {
          exclusions.push({ entityId: before.id, reason: 'actual-protected' })
          return
        }
        if (before?.fixed) {
          exclusions.push({ entityId: before.id, reason: 'fixed' })
          return
        }
        if (before?.source === 'manual' && policy === 'preserve-manual') {
          exclusions.push({ entityId: before.id, reason: 'manual-protected' })
          return
        }
        const after: Process = {
          ...(before ?? entityBase(candidateIds[i])),
          name: before?.name ?? ja,
          names: { ja, en },
          description: before?.description ?? '',
          projectId: project.id,
          code: before?.code.trim() || generationCode(),
          parentId:
            structure?.[i].parentIndex !== null &&
            structure?.[i].parentIndex !== undefined
              ? candidateIds[structure[i].parentIndex!]
              : null,
          wbsId: null,
          order: before?.order ?? all.length + i,
          status: 'not-started',
          startDate: shift(startDate!, i * (duration + 1)),
          endDate: shift(
            startDate!,
            i * (duration + 1) + (structure?.[i].duration ?? duration) - 1,
          ),
          actualStartDate: null,
          actualEndDate: null,
          fixed: false,
          progress: 0,
          effort: allocatedRows[i].effort,
          unit: allocationValues.unit as string,
          resourceIds: [],
          assigneeIds: [this.user().id],
          dependencies: [],
          milestone: false,
          calendarId: project.calendarId,
          attributes: {
            ...conditions,
            templateId: template.id,
            templateVersion: template.version,
            multiplier,
            baseEffort,
            orderNumber: input.orderNumber ?? conditions.orderNumber ?? null,
            productionNumber:
              input.productionNumber ?? conditions.productionNumber ?? null,
          },
          source: 'generated',
          generationKey,
        }
        if (structure)
          after.attributes = { ...after.attributes, ...structure[i].attributes }
        if (!before)
          after.attributes = withInheritedAttributes(
            inherited,
            after.attributes,
          )
        if (structure) {
          after.relationships =
            structure[i].referenceIndex !== null
              ? [
                  {
                    id: `template-reference:${structure[i].path}`,
                    kind: 'reference',
                    source: 'generated',
                    targetProcessId: candidateIds[structure[i].referenceIndex!],
                    targetVersionId: null,
                  },
                ]
              : []
        }
        diffs.push({
          resource: 'processes',
          entityId: after.id,
          before: before ?? null,
          after,
        })
      })
      const preview = await this.storePreview(
        project.id,
        project.version,
        'generation',
        '',
        diffs,
        exclusions,
      )
      preview.provenance = diffs.map((diff) => ({
        entityId: diff.entityId,
        source: structure
          ? `${structure[candidateIds.indexOf(diff.entityId)].templateId}@${structure[candidateIds.indexOf(diff.entityId)].templateVersion}`
          : `${template.id}@${template.version}`,
        field: 'effort',
        input: baseEffort,
        formula,
        coefficients: { multiplier },
        result: (diff.after as Process).effort,
      }))
      preview.generationDetails = {
        // Keep the field names valid for this request even after template edits.
        inputNames: Object.fromEntries(
          (template.inputDefinitions ?? template.definitions ?? []).map(
            ({ id, names }) => [id, names],
          ),
        ),
        templateId: template.id,
        templateVersion: template.version,
        validFrom,
        validTo,
        maxDepth:
          typeof template.values.maxDepth === 'number'
            ? template.values.maxDepth
            : null,
        allocation: {
          method,
          roundingUnit: allocationValues.rounding as number | null,
          residualTarget: allocationValues.residualTarget as string,
          unit: allocationValues.unit as string,
          parentEffort,
          allocatedEffort: allocatedRows.reduce(
            (sum, row) => sum + row.effort,
            0,
          ),
          rows: allocatedRows.map((row, index) => {
            const retained = !editable[index] && existing[index]
            return {
              entityId: candidateIds[index],
              retainedProcess: retained
                ? {
                    code: retained.code,
                    name: retained.name,
                    names: retained.names,
                  }
                : undefined,
              ...row,
            }
          }),
        },
      }
      await this.db.put('changes', preview)
      return preview
    })
  }
  async applyGeneration(input: SubmitChangeInput) {
    const preview = await this.get('changes', input.previewId)
    if (preview.kind !== 'generation')
      throw problem(422, 'invalid-preview-kind')
    return this.submitChange(input)
  }
  async previewRestore(input: RestoreInput) {
    await this.gate(undefined, true)
    this.writable('processes')
    return this.write(async () => {
      await this.baseProject(input.projectId, input.baseVersion)
      const version = await this.require('versions', input.versionId)
      if (version.projectId !== input.projectId) throw problem(404, 'not-found')
      const diffs: ChangeDiff[] = [],
        exclusions: Change['exclusions'] = []
      for (const resource of ['processes', 'wbs'] as const) {
        if (input.scope !== 'all' && input.scope !== resource) continue
        const current = (await this.db.all(resource)).filter(
          (row) => row.projectId === input.projectId,
        )
        const target = version.snapshot[resource]
        const ids = new Set([
          ...current.map((row) => row.id),
          ...target.map((row) => row.id),
        ])
        for (const id of ids) {
          const before = current.find((row) => row.id === id) ?? null,
            after = target.find((row) => row.id === id) ?? null
          if (
            resource === 'processes' &&
            before &&
            ((before as Process).actualStartDate ||
              (before as Process).actualEndDate ||
              (before as Process).fixed)
          ) {
            exclusions.push({
              entityId: id,
              reason: (before as Process).fixed ? 'fixed' : 'actual-protected',
            })
            continue
          }
          if (!after && before?.deletedAt) continue
          if (JSON.stringify(before) !== JSON.stringify(after))
            diffs.push({ resource, entityId: id, before, after })
        }
      }
      return this.storePreview(
        input.projectId,
        input.baseVersion,
        'restore',
        input.reason,
        diffs,
        exclusions,
      )
    })
  }
  async compareVersions(
    projectId: string,
    leftId: string,
    rightId: string,
  ): Promise<ChangeDiff[]> {
    await this.gate()
    const left = await this.require('versions', leftId),
      right = await this.require('versions', rightId)
    if (left.projectId !== projectId || right.projectId !== projectId)
      throw problem(404, 'not-found')
    const diffs: ChangeDiff[] = []
    for (const resource of ['processes', 'wbs'] as const) {
      const beforeRows = left.snapshot[resource],
        afterRows = right.snapshot[resource]
      for (const id of new Set([
        ...beforeRows.map((row) => row.id),
        ...afterRows.map((row) => row.id),
      ])) {
        const before = beforeRows.find((row) => row.id === id) ?? null,
          after = afterRows.find((row) => row.id === id) ?? null
        if (JSON.stringify(before) !== JSON.stringify(after))
          diffs.push({ resource, entityId: id, before, after })
      }
    }
    return diffs
  }
  async transitionAlert(
    id: string,
    version: number,
    status: ResourceMap['alerts']['status'],
  ) {
    const [alert] = await this.updateAlertResponses({
      targets: [{ id, version }],
      changes: { status },
    })
    return alert
  }
  async updateAlertResponses({
    targets,
    changes,
  }: Parameters<WorkspaceApi['updateAlertResponses']>[0]) {
    await this.gate(undefined, true)
    return this.write(async () => {
      await this.refreshAccess()
      this.writable('alerts')
      if (
        !targets.length ||
        new Set(targets.map((row) => row.id)).size !== targets.length
      )
        throw problem(422, 'invalid-alert-selection')
      const keys = Object.keys(changes)
      if (
        !keys.length ||
        keys.some(
          (key) => !['status', 'assigneeId', 'dueDate', 'note'].includes(key),
        )
      )
        throw problem(422, 'invalid-alert-response')
      if (
        'status' in changes &&
        (!changes.status || !alertStatuses.includes(changes.status))
      )
        throw problem(422, 'validation-failed', { status: ['invalid-value'] })
      if (
        'dueDate' in changes &&
        changes.dueDate !== null &&
        !dateValid(changes.dueDate)
      )
        throw problem(422, 'validation-failed', { dueDate: ['invalid-date'] })
      if ('note' in changes && typeof changes.note !== 'string')
        throw problem(422, 'validation-failed', { note: ['invalid-value'] })
      const user = this.user()
      const assignee = changes.assigneeId
      const person =
        assignee && assignee !== user.id
          ? this.runtimeResources.get(assignee)
          : null
      if (
        'assigneeId' in changes &&
        assignee !== null &&
        assignee !== user.id &&
        (!person ||
          person.kind !== 'user' ||
          person.deletedAt ||
          !this.visible('resources', person))
      )
        throw problem(422, 'invalid-alert-assignee')
      // Check the complete selection under one write lock. No other row
      // changes if an alert is stale, unavailable or outside the person's scope.
      const rows: ResourceMap['alerts'][] = []
      for (const target of targets) {
        const row = await this.require('alerts', target.id)
        requireVersion(row, target.version)
        if (person?.projectId && person.projectId !== row.projectId)
          throw problem(422, 'invalid-alert-assignee')
        rows.push(row)
      }
      const changedAt = now()
      const updated = rows.map((row) =>
        touch({
          ...row,
          ...changes,
          resolvedAt:
            changes.status === undefined
              ? row.resolvedAt
              : changes.status === 'resolved'
                ? (row.resolvedAt ?? changedAt)
                : null,
          responseHistory: [
            ...(row.responseHistory ?? []),
            {
              actorId: user.id,
              actorName: user.name,
              changedAt,
              changes: { ...changes },
            },
          ],
        }),
      )
      for (const row of updated) await this.db.put('alerts', row)
      return updated
    })
  }
  private importRows(
    rows: Record<string, AttributeValue>[],
    offset = 0,
  ): JobRow[] {
    return rows.map((values, index) => {
      let errors: Record<string, string[]> = {}
      try {
        if (values.action !== 'delete') {
          validateDates(values.startDate, values.endDate)
          if (typeof values.name !== 'string' || !values.name.trim())
            errors.name = ['required']
        }
        if (
          (typeof values.code !== 'string' || !values.code.trim()) &&
          typeof values.id !== 'string'
        )
          errors.code = ['required']
        if (
          values.effort !== undefined &&
          values.effort !== null &&
          (typeof values.effort !== 'number' ||
            !Number.isFinite(values.effort) ||
            values.effort < 0)
        )
          errors.effort = ['invalid-number']
        for (const key of [
          'resourceIds',
          'assigneeIds',
          'dependencies',
          'attributes',
        ]) {
          if (values[key] == null) continue
          try {
            if (typeof values[key] !== 'string') throw new Error()
            const parsed: unknown = JSON.parse(values[key] as string)
            if (
              key === 'attributes'
                ? !parsed || Array.isArray(parsed) || typeof parsed !== 'object'
                : !Array.isArray(parsed) ||
                  !parsed.every((item) => typeof item === 'string')
            )
              throw new Error()
          } catch {
            errors[key] = ['invalid-json-value']
          }
        }
      } catch (error) {
        errors = (error as ApiError).problem.errors ?? { row: ['invalid-row'] }
      }
      return {
        row: typeof values._row === 'number' ? values._row : index + offset + 1,
        values,
        errors,
        status: Object.keys(errors).length ? 'failed' : 'valid',
      }
    })
  }
  private async checkWorkbook(rows: JobRow[], project: Project) {
    const live = (await this.db.all('processes')).filter(
      (row) => !row.deletedAt && row.projectId === project.id,
    )
    checkImportColumns(rows, project, live)
    const rollup = await this.processRollup(live)
    const available = new Set(live.map((process) => process.id))
    for (const row of rows)
      if (
        row.status === 'valid' &&
        row.values.action === 'delete' &&
        row.before
      )
        available.delete(row.before.id)
    const calendars = new Set(
      (await this.db.all('masters'))
        .filter(
          (m) =>
            m.kind === 'calendar' && !m.deletedAt && m.status === 'published',
        )
        .map((m) => m.id),
    )
    for (const row of rows) {
      if (row.status !== 'valid' || row.values.action === 'delete') continue
      if (
        row.values.calendarId != null &&
        !calendars.has(String(row.values.calendarId))
      )
        row.errors.calendarId = ['not-found']
      const derived = row.before && rollup.get(row.before.id)
      if (derived) {
        if (
          row.values.status !== undefined &&
          row.values.status !== derived.status
        )
          row.errors.status = ['read-only']
        if (
          !derived.manual &&
          row.values.progress !== undefined &&
          row.values.progress !== derived.progress
        )
          row.errors.progress = ['read-only']
      }
      for (const key of ['parentId', 'dependencies'] as const) {
        const references =
          key === 'dependencies'
            ? row.values.dependencies
              ? (JSON.parse(String(row.values.dependencies)) as string[])
              : []
            : row.values.parentId
              ? [String(row.values.parentId)]
              : []
        if (
          references.some((id) => !available.has(id) || id === row.before?.id)
        )
          row.errors[key] = ['invalid-reference']
      }
      if (Object.keys(row.errors).length) row.status = 'failed'
    }
    checkImportedDeletes(rows, live)
    return live
  }
  async createImport(input: ImportInput) {
    await this.gate(undefined, true)
    this.writable('processes')
    return this.write(() =>
      this.idempotent(
        input.idempotencyKey,
        { operation: 'import', ...input },
        async () => {
          const project = await this.require('projects', input.projectId)
          const rows = this.importRows(input.rows)
          await this.checkWorkbook(rows, project)
          const job: Job = {
            ...entityBase(),
            projectId: project.id,
            kind: 'import',
            status: 'pending',
            name: input.name,
            format: input.format,
            progress: 0,
            rows,
            errors: [],
            content: null,
            fileName: null,
            mediaType: null,
            scanStatus: 'clean',
            createdBy: this.user().id,
            operationId: input.idempotencyKey,
            baseVersion: project.version,
          }
          await this.db.put('jobs', job)
          return job
        },
      ),
    )
  }
  async commitImport(id: string, version: number): Promise<Job> {
    await this.gate(undefined, true)
    this.writable('processes')
    return this.write(async () => {
      const job = await this.require('jobs', id)
      requireVersion(job, version)
      if (
        job.kind !== 'import' ||
        !job.projectId ||
        !['pending', 'failed'].includes(job.status)
      )
        throw problem(409, 'invalid-transition')
      const project = await this.require('projects', job.projectId)
      const rows = structuredClone(job.rows)
      const live = await this.checkWorkbook(rows, project)
      const derivedFields = await this.processRollup(live)
      const keepDates = allocationDates.keepsAllocationDates(
        await this.db.all('masters'),
      )
      let nextOrder = live.length
      const inherited = await this.inheritedAttributes(project)
      let applied = false
      const approvalDiffs: ChangeDiff[] = [],
        pendingRows: JobRow[] = []
      for (const row of rows) {
        if (row.status !== 'valid') continue
        const existing = row.before
        if (row.values.action === 'delete') continue
        const process = importedProcess(
          existing
            ? touch(existing)
            : {
                ...entityBase(),
                projectId: project.id,
                name: '',
                names: { ja: '', en: '' },
                code: '',
                description: '',
                parentId: null,
                wbsId: null,
                order: nextOrder++,
                status: 'not-started',
                startDate: '',
                endDate: '',
                actualStartDate: null,
                actualEndDate: null,
                fixed: false,
                progress: 0,
                effort: null,
                unit: 'h',
                resourceIds: [],
                assigneeIds: [],
                dependencies: [],
                milestone: false,
                calendarId: project.calendarId,
                attributes: { ...inherited },
                source: 'imported',
                generationKey: null,
              },
          row.values,
          keepDates,
        )
        const derived = existing && derivedFields.get(existing.id)
        if (existing && derived) {
          process.status = existing.status
          if (!derived.manual) process.progress = existing.progress
        }
        if (!existing)
          process.attributes = withInheritedAttributes(
            inherited,
            process.attributes,
          )
        try {
          await this.validate('processes', process, live)
          const index = live.findIndex((row) => row.id === process.id)
          if (index === -1) live.push(process)
          else live[index] = process
        } catch (error) {
          row.status = 'failed'
          row.errors = (error as ApiError).problem.errors ?? {
            row: [(error as ApiError).problem.code],
          }
          continue
        }
        row.action = existing ? 'update' : 'create'
        row.before = existing ?? null
        row.after = process
        if (
          existing &&
          (existing.startDate !== process.startDate ||
            existing.endDate !== process.endDate ||
            existing.fixed !== process.fixed ||
            existing.calendarId !== process.calendarId ||
            stableJson(existing.dependencies) !==
              stableJson(process.dependencies))
        ) {
          approvalDiffs.push({
            resource: 'processes',
            entityId: existing.id,
            before: existing,
            after: { ...process, version: existing.version },
          })
          row.status = 'pending'
          pendingRows.push(row)
          continue
        }
        await this.db.put('processes', process)
        await this.linkProcess(existing ?? null, process)
        await this.recordProcessHistory(
          existing ?? null,
          process,
          existing ? 'update' : 'create',
          job.name,
        )
        row.status = 'applied'
        row.errors = {}
        applied = true
      }
      // Recheck after applying the rows that passed full validation. A failed
      // attempt to unlink a successor must also stop the predecessor deletion.
      checkImportedDeletes(rows, live)
      for (const row of rows) {
        if (row.status !== 'valid' || row.values.action !== 'delete') continue
        const existing = row.before
        if (!existing) {
          row.status = 'failed'
          row.errors = { id: ['not-found'] }
          continue
        }
        approvalDiffs.push({
          resource: 'processes',
          entityId: existing.id,
          before: existing,
          after: null,
        })
        row.status = 'pending'
        row.action = 'delete'
        row.before = existing
        row.after = null
        pendingRows.push(row)
      }
      if (applied) await this.snapshot(project.id)
      if (approvalDiffs.length) {
        const currentProject = await this.require('projects', project.id)
        const preview = await this.storePreview(
          project.id,
          currentProject.version,
          'schedule',
          job.name,
          approvalDiffs,
          [],
        )
        const pending = touch({
          ...preview,
          status: 'pending' as const,
          requestedAt: now(),
        })
        await this.db.put('changes', pending)
        pendingRows.forEach((row) => {
          row.approvalId = pending.id
        })
      }
      const failed = rows.some((row) => row.status === 'failed')
      const result = touch({
        ...job,
        rows,
        status: pendingRows.length
          ? ('pending' as const)
          : failed
            ? ('failed' as const)
            : ('completed' as const),
        progress: 100,
        errors: failed ? ['row-errors'] : [],
        baseVersion: (await this.require('projects', project.id)).version,
      })
      await this.db.put('jobs', result)
      return result
    })
  }
  async createExport(input: ExportInput) {
    await this.gate(undefined, true)
    this.writable('jobs')
    return this.write(() =>
      this.idempotent(
        input.idempotencyKey,
        { operation: 'export', ...input },
        async () => {
          const project = await this.require('projects', input.projectId)
          const job: Job = {
            ...entityBase(),
            projectId: project.id,
            kind: 'export',
            status: 'pending',
            name: input.name,
            format: input.format,
            progress: 0,
            rows: [],
            errors: [],
            content: input.content,
            fileName: input.fileName,
            mediaType: input.mediaType,
            scanStatus: 'clean',
            createdBy: this.user().id,
            operationId: input.idempotencyKey,
            baseVersion: project.version,
            contentEncoding: input.contentEncoding ?? 'utf8',
            createdAt: now(),
            completedAt: null,
            rowCount: input.rowCount,
            conditions: input.conditions,
            exportColumns: input.exportColumns,
            exportScope: input.exportScope,
            exportView: input.exportView,
            locale: input.locale,
            calculatedAt: input.calculatedAt,
          }
          await this.db.put('jobs', job)
          await this.db.metadata.put({
            key: `job-ready:${job.id}`,
            value: Date.now() + 300,
          })
          return job
        },
      ),
    )
  }
  async retryJob(
    id: string,
    version: number,
    idempotencyKey: string,
    replacementRows?: Record<string, AttributeValue>[],
  ) {
    await this.gate(undefined, true)
    this.writable('jobs')
    return this.write(() =>
      this.idempotent(
        idempotencyKey,
        { operation: 'retry', id, version, replacementRows },
        async () => {
          const job = await this.require('jobs', id)
          requireVersion(job, version)
          if (
            job.status !== 'failed' &&
            job.status !== 'unknown' &&
            job.status !== 'held' &&
            !(
              job.kind === 'import' &&
              job.status === 'pending' &&
              job.rows.some((row) => row.status === 'failed') &&
              !job.rows.some((row) => row.status === 'pending')
            )
          )
            throw problem(409, 'invalid-transition')
          if (job.kind === 'export') {
            if (job.content === null) throw problem(422, 'content-unavailable')
            const retry = touch({
              ...job,
              status: 'pending' as const,
              errors: [],
              progress: 0,
              operationId: idempotencyKey,
            })
            await this.db.put('jobs', retry)
            await this.db.metadata.put({
              key: `job-ready:${job.id}`,
              value: Date.now() + 300,
            })
            return retry
          }
          if (job.kind === 'integration') {
            const integration = await this.require(
              'integrations',
              job.provenance?.sourceId ?? '',
            )
            if (integration.mappingVersion !== job.provenance?.mappingVersion)
              throw problem(409, 'mapping-version-conflict')
            const failed = job.rows.filter(
              (row) => row.status === 'failed' || row.status === 'held',
            )
            if (
              !failed.length ||
              (replacementRows && replacementRows.length !== failed.length)
            )
              throw problem(422, 'no-retryable-rows')
            const rows = structuredClone(job.rows)
            for (let index = 0; index < failed.length; index++) {
              const original = failed[index],
                source =
                  replacementRows?.find((row) => row._row === original.row) ??
                  replacementRows?.[index] ??
                  original.inputValues ??
                  original.values
              const mapped = await this.mapValues(integration, source)
              const position = rows.findIndex((row) => row.row === original.row)
              rows[position] = {
                row: original.row,
                values: Object.keys(mapped.errors).length
                  ? source
                  : mapped.values,
                errors: mapped.errors,
                status: Object.keys(mapped.errors).length
                  ? 'failed'
                  : 'applied',
              }
            }
            const result = touch({
              ...job,
              rows,
              status: rows.some((row) => row.status === 'failed')
                ? ('failed' as const)
                : ('completed' as const),
              progress: 100,
              errors: rows.some((row) => row.status === 'failed')
                ? ['row-errors']
                : [],
              operationId: idempotencyKey,
            })
            await this.db.put('jobs', result)
            return result
          }
          const rows = structuredClone(job.rows)
          const failed = rows.filter(
            (row) => row.status === 'failed' || row.status === 'held',
          )
          if (replacementRows && replacementRows.length !== failed.length)
            throw problem(422, 'row-count-mismatch')
          failed.forEach((row, index) => {
            const replacement = replacementRows?.some(
              (values) => typeof values._row === 'number',
            )
              ? replacementRows.find((values) => values._row === row.row)
              : replacementRows?.[index]
            if (replacementRows && !replacement)
              throw problem(422, 'row-identity-mismatch')
            const validated = this.importRows([replacement ?? row.values])[0]
            row.values = validated.values
            row.errors = validated.errors
            row.status = validated.status
          })
          if (job.kind === 'import' && job.projectId)
            await this.checkWorkbook(
              rows,
              await this.require('projects', job.projectId),
            )
          const retry = touch({
            ...job,
            rows,
            status: 'pending' as const,
            errors: [],
            progress: 0,
            operationId: idempotencyKey,
          })
          await this.db.put('jobs', retry)
          return retry
        },
      ),
    )
  }
  async downloadJob(id: string) {
    await this.gate()
    const job = await this.require('jobs', id)
    if (
      job.status !== 'completed' ||
      job.scanStatus !== 'clean' ||
      job.content === null ||
      !job.fileName ||
      !job.mediaType
    )
      throw problem(409, 'download-unavailable')
    return {
      content: job.content,
      fileName: job.fileName,
      mediaType: job.mediaType,
      contentEncoding: job.contentEncoding ?? 'utf8',
    }
  }
  async runIntegration(id: string, version: number, trial: boolean) {
    await this.gate(undefined, true)
    this.writable('integrations')
    return this.write(async () => {
      const integration = await this.require('integrations', id)
      requireVersion(integration, version)
      if (!trial && integration.status !== 'active')
        throw problem(422, 'integration-inactive')
      const tested = (await this.db.metadata.get(`mapping-test:${id}`))
        ?.value as
        { version: number; source: Record<string, AttributeValue> } | undefined
      const mapped =
        tested && tested.version === integration.mappingVersion
          ? await this.mapValues(integration, tested.source)
          : null
      const failed = !mapped || Object.keys(mapped.errors).length > 0
      const held = failed && integration.retryCount === 0
      const job: Job = {
        ...entityBase(),
        projectId: null,
        kind: 'integration',
        status: held ? 'held' : failed ? 'failed' : 'completed',
        name: integration.name,
        format: integration.method,
        progress: 100,
        rows: mapped
          ? [
              {
                row: 1,
                values: failed ? tested!.source : mapped.values,
                errors: mapped.errors,
                status: held ? 'held' : failed ? 'failed' : 'applied',
                inputValues: tested!.source,
                outputValues: mapped.values,
                provenance: {
                  sourceSystem: integration.code,
                  sourceLocation: String(
                    integration.configuration?.path ??
                      integration.configuration?.table ??
                      integration.endpoint,
                  ),
                  row: 1,
                  targetId:
                    typeof mapped.values.id === 'string'
                      ? mapped.values.id
                      : null,
                  importedAt: now(),
                },
              },
            ]
          : [],
        errors: !mapped
          ? ['source-unavailable']
          : failed
            ? ['mapping-errors']
            : [],
        content: null,
        fileName: null,
        mediaType: null,
        scanStatus: 'clean',
        createdBy: this.user().id,
        operationId: crypto.randomUUID(),
        baseVersion: integration.mappingVersion,
        createdAt: now(),
        completedAt: now(),
        provenance: {
          sourceId: id,
          mappingVersion: integration.mappingVersion,
          trial,
        },
      }
      await this.db.put('jobs', job)
      if (!trial)
        await this.db.put(
          'integrations',
          touch({ ...integration, lastRunAt: now() }),
        )
      return job
    })
  }
  async getCapacity(
    projectId: string,
    filters: ListFilters = {},
    signal?: AbortSignal,
  ): Promise<CapacityResult> {
    await this.gate(signal)
    const project = await this.require('projects', projectId)
    const start = filters.startDate ?? project.startDate,
      end = filters.endDate ?? project.endDate
    return this.calculateCapacity(new Set([projectId]), start, end, signal)
  }
  async getProjectCapacity(
    projectIds: readonly string[],
    period: { startDate: string; endDate: string },
    signal?: AbortSignal,
  ): Promise<CapacityResult> {
    await this.gate(signal)
    const scope = new Set(projectIds)
    const allowed = new Set(
      (await this.db.all('projects'))
        .filter(
          (project) => !project.deletedAt && this.visible('projects', project),
        )
        .map((project) => project.id),
    )
    if (!scope.size || projectIds.some((id) => !allowed.has(id)))
      throw problem(404, 'not-found')
    return this.calculateCapacity(
      scope,
      period.startDate,
      period.endDate,
      signal,
    )
  }
  private async calculateCapacity(
    projectIds: Set<string>,
    start: string,
    end: string,
    signal?: AbortSignal,
  ): Promise<CapacityResult> {
    validateDates(start, end)
    const resources = [...this.runtimeResources.values()].filter(
      (row) =>
        !row.deletedAt &&
        (!row.projectId || projectIds.has(row.projectId)) &&
        this.visible('resources', row),
    )
    // Determine leaf processes before clipping to the requested period.
    const live = (await this.db.all('processes')).filter(
      (row) =>
        !row.deletedAt &&
        projectIds.has(row.projectId) &&
        this.visible('processes', row),
    )
    const masters = await this.db.all('masters')
    const policy = masters.find(
      (master) =>
        master.kind === 'capacity-policy' &&
        master.status === 'published' &&
        !master.deletedAt,
    )
    const scope = policy?.values.capacityScope
    const excluded = new Set<string>()
    if (scope === 'unassigned') {
      const parents = new Map(live.map((row) => [row.id, row.parentId]))
      for (const row of live) {
        if (!row.resourceIds.length && !row.resourceAllocations?.length)
          continue
        // Stop when an already visited branch is reached. All of its
        // ancestors are already excluded, even for a deep hierarchy.
        let parent = row.parentId
        while (parent && !excluded.has(parent)) {
          excluded.add(parent)
          parent = parents.get(parent) ?? null
        }
      }
    } else if (scope !== 'all') {
      for (const row of live) if (row.parentId) excluded.add(row.parentId)
    }
    const processes = live.filter(
      (row) =>
        !excluded.has(row.id) && row.startDate <= end && row.endDate >= start,
    )
    // Index once instead of scanning every process for each resource and date.
    const assignments = new Map<string, Process[]>()
    for (const process of processes) {
      const ids = process.resourceAllocations?.length
        ? process.resourceAllocations.map((allocation) => allocation.resourceId)
        : process.resourceIds
      for (const id of new Set(ids)) {
        const group = assignments.get(id)
        if (group) group.push(process)
        else assignments.set(id, [process])
      }
    }
    // Leave affects a person's available hours, not the effort assigned to them.
    const calendars = new Map(
      masters
        .filter(
          (row) =>
            row.kind === 'calendar' &&
            row.status === 'published' &&
            !row.deletedAt,
        )
        .map((row) => {
          const leave = new Map<string, Set<string>>()
          for (const { resourceId, date } of row.calendarDetails?.leave ?? []) {
            const dates = leave.get(resourceId) ?? new Set<string>()
            dates.add(date)
            leave.set(resourceId, dates)
          }
          return [
            row.id,
            {
              working: workingDayPredicate(row),
              overtime: row.calendarDetails?.overtime,
              leave,
            },
          ] as const
        }),
    )
    const defaultWorking = workingDayPredicate(undefined)
    const working = (calendarId: string, date: string) =>
      (calendars.get(calendarId)?.working ?? defaultWorking)(date)
    const countDays = (process: Process) => {
      let count = 0
      for (
        let date = process.startDate;
        date <= process.endDate;
        date = shift(date, 1)
      )
        if (working(process.calendarId, date)) count++
      return count
    }
    const counts = new Map(
      processes.map((process) => [process.id, countDays(process)]),
    )
    const allocationCounts = new Map(
      processes.map((process) => [
        process.id,
        new Map(
          (process.resourceAllocations ?? []).map((allocation) => [
            allocation.id,
            countDays({
              ...process,
              startDate:
                allocation.effectiveStartDate &&
                allocation.effectiveStartDate > process.startDate
                  ? allocation.effectiveStartDate
                  : process.startDate,
              endDate:
                allocation.effectiveEndDate &&
                allocation.effectiveEndDate < process.endDate
                  ? allocation.effectiveEndDate
                  : process.endDate,
            }),
          ]),
        ),
      ]),
    )
    const items: CapacityResult['items'] = []
    for (const resource of resources) {
      const calendar = calendars.get(resource.calendarId)
      const leave = resource.kind === 'user' && calendar?.leave.get(resource.id)
      const overtime = resource.unit === 'h' ? calendar?.overtime : undefined
      const assigned = (assignments.get(resource.id) ?? []).filter(
        (process) =>
          !resource.projectId || resource.projectId === process.projectId,
      )
      for (let date = start; date <= end; date = shift(date, 1)) {
        signal?.throwIfAborted()
        const contributors = assigned.filter(
          (row) =>
            (row.resourceAllocations?.length
              ? row.resourceAllocations.some(
                  (allocation) =>
                    allocation.resourceId === resource.id &&
                    (!allocation.effectiveStartDate ||
                      allocation.effectiveStartDate <= date) &&
                    (!allocation.effectiveEndDate ||
                      allocation.effectiveEndDate >= date),
                )
              : row.resourceIds.includes(resource.id)) &&
            row.unit === resource.unit &&
            row.startDate <= date &&
            row.endDate >= date &&
            working(row.calendarId, date),
        )
        const contributions = contributors.map((row) => {
          const demands = row.resourceAllocations?.length
            ? row.resourceAllocations
                .filter(
                  (allocation) =>
                    allocation.resourceId === resource.id &&
                    (!allocation.effectiveStartDate ||
                      allocation.effectiveStartDate <= date) &&
                    (!allocation.effectiveEndDate ||
                      allocation.effectiveEndDate >= date),
                )
                .map((allocation) =>
                  allocation.plannedEffort === null || allocation.unit === null
                    ? null
                    : allocation.plannedEffort /
                      Math.max(
                        1,
                        allocationCounts.get(row.id)?.get(allocation.id) ?? 1,
                      ),
                )
            : [
                row.effort === null
                  ? null
                  : row.effort /
                    Math.max(1, counts.get(row.id) ?? 1) /
                    Math.max(1, row.resourceIds.length),
              ]
          const known = demands.filter((value) => value !== null)
          return {
            processId: row.id,
            demand: known.length
              ? known.reduce((sum, value) => sum + value, 0)
              : null,
            incomplete: known.length !== demands.length,
          }
        })
        const demand =
          contributions.length &&
          (contributions.every((item) => item.demand === null) ||
            (policy?.values.missingDemand === 'unknown-total' &&
              contributions.some((item) => item.incomplete)))
            ? null
            : contributions.reduce((sum, item) => sum + (item.demand ?? 0), 0)
        const capacity =
          resource.capacity === null
            ? null
            : !working(resource.calendarId, date) || (leave && leave.has(date))
              ? 0
              : resource.capacity + (overtime?.[date] ?? 0)
        items.push({
          resourceId: resource.id,
          date,
          capacity,
          demand,
          remaining:
            capacity === null || demand === null ? null : capacity - demand,
          contributions,
          ...(policy?.values.missingDemand === 'unknown-total' && {
            strictDemand: true,
          }),
          processIds: contributors.map((row) => row.id),
          unit: resource.unit,
        })
      }
    }
    return {
      items,
      calculatedAt: now(),
      policy: {
        warningThreshold: Number(policy?.values.warningThreshold ?? 90),
        overloadThreshold: Number(policy?.values.overloadThreshold ?? 100),
        weekStartsOn: 1,
      },
    }
  }
  async getPreferences(signal?: AbortSignal): Promise<Preferences> {
    await this.gate(signal)
    return structuredClone(
      (await this.db.metadata.get('preferences'))!.value as Preferences,
    )
  }
  async savePreferences(input: Preferences) {
    await this.gate(undefined, true)
    return this.write(async () => {
      const previous = (await this.db.metadata.get('preferences'))!
        .value as Preferences
      if (input.version !== previous.version)
        throw problem(412, 'version-conflict')
      if (
        (input.alertStart !== undefined &&
          !['unresolved', 'all', 'assigned-to-me'].includes(
            input.alertStart,
          )) ||
        !['ja', 'en'].includes(input.locale) ||
        !['light', 'dark', 'system'].includes(input.theme) ||
        !['HH:mm', 'h:mm a'].includes(input.timeFormat) ||
        (input.processSort !== undefined &&
          !['hierarchy', 'startDate', 'endDate'].includes(input.processSort)) ||
        (input.ganttOpening !== undefined &&
          !['today', 'start', 'previous'].includes(input.ganttOpening)) ||
        !['yyyy-MM-dd', 'dd/MM/yyyy', 'MM/dd/yyyy'].includes(
          input.dateFormat,
        ) ||
        !['ja', 'en'].includes(input.numberFormat) ||
        (input.progressFractionDigits !== undefined &&
          ![0, 1, 2].includes(input.progressFractionDigits)) ||
        (input.processMode !== undefined &&
          !['list', 'horizontal', 'vertical', 'gantt'].includes(
            input.processMode,
          )) ||
        (input.progressRounding !== undefined &&
          !['round', 'truncate'].includes(input.progressRounding)) ||
        (input.capacityChart !== undefined &&
          !['effort', 'ratio'].includes(input.capacityChart)) ||
        (input.capacityAxis !== undefined &&
          !['resource', 'shared'].includes(input.capacityAxis)) ||
        (input.capacityProjectId !== undefined &&
          (typeof input.capacityProjectId !== 'string' ||
            !input.capacityProjectId.trim())) ||
        !['compact', 'standard'].includes(input.density) ||
        ![0, 1].includes(input.weekStartsOn)
      )
        throw problem(422, 'invalid-preferences')
      try {
        new Intl.DateTimeFormat('en', { timeZone: input.timeZone })
      } catch {
        throw problem(422, 'validation-failed', {
          timeZone: ['invalid-time-zone'],
        })
      }
      if (
        input.capacityProjectId &&
        input.capacityProjectId !== previous.capacityProjectId
      )
        await this.require('projects', input.capacityProjectId)
      const preferences = { ...input, version: previous.version + 1 }
      await this.db.metadata.put({ key: 'preferences', value: preferences })
      return preferences
    })
  }
  private async inheritedAttributes(
    project: Project,
  ): Promise<Record<string, AttributeValue>> {
    const masters = await this.db.all('masters')
    return inheritedProcessAttributes(
      project.attributes ?? {},
      publishedAttributes(masters, 'project'),
      publishedAttributes(masters, 'process'),
    )
  }
  private async iconSettings(): Promise<ProcessIconSettings> {
    return (
      ((await this.db.metadata.get('process-icons'))?.value as
        ProcessIconSettings | undefined) ?? {
        version: 1,
        allowOverrides: false,
        colorMode: 'type',
        colors: {},
      }
    )
  }
  async getProcessIcons(signal?: AbortSignal) {
    await this.gate(signal)
    return {
      settings: await this.iconSettings(),
      processTypes: publishedProcessTypes(await this.db.all('masters')),
    }
  }
  async saveProcessIcons(input: ProcessIconSettings) {
    await this.gate(undefined, true)
    if (!this.user().roles.includes('admin'))
      throw problem(403, 'admin-required')
    return this.write(async () => {
      const current = await this.iconSettings()
      if (current.version !== input.version)
        throw problem(412, 'version-conflict')
      if (!validIconSettings(input)) throw problem(422, 'invalid-process-icons')
      const settings: ProcessIconSettings = {
        version: current.version + 1,
        allowOverrides: input.allowOverrides,
        colorMode: input.colorMode,
        colors: input.colors,
      }
      await recordSetting(
        this.db,
        this.user(),
        { kind: 'process-icons', id: 'process-icons' },
        current,
        settings,
      )
      await this.db.metadata.put({ key: 'process-icons', value: settings })
      return {
        settings,
        processTypes: publishedProcessTypes(await this.db.all('masters')),
      }
    })
  }
  private async terminology(): Promise<Terminology> {
    return structuredClone(
      ((await this.db.metadata.get('terminology'))?.value as
        Terminology | undefined) ?? defaultTerminology,
    )
  }
  async getTerminology(signal?: AbortSignal): Promise<Terminology> {
    await this.gate(signal)
    return this.terminology()
  }
  async saveTerminology(input: Terminology) {
    await this.gate(undefined, true)
    if (!this.user().roles.includes('admin'))
      throw problem(403, 'admin-required')
    return this.write(async () => {
      const previous = await this.terminology()
      if (input.version !== previous.version)
        throw problem(412, 'version-conflict')
      const term = (value: unknown) => {
        const text = typeof value === 'string' ? value.trim() : ''
        if (
          !text ||
          [...text].length > terminologyLimit ||
          /[{}\p{Cc}]/u.test(text)
        )
          throw problem(422, 'invalid-terminology')
        return text
      }
      const terminology: Terminology = {
        version: previous.version + 1,
        ja: { project: term(input.ja?.project) },
        en: {
          project: term(input.en?.project),
          projects: term(input.en?.projects),
        },
      }
      await recordSetting(
        this.db,
        this.user(),
        { kind: 'terminology', id: 'terminology' },
        previous,
        terminology,
      )
      await this.db.metadata.put({ key: 'terminology', value: terminology })
      return terminology
    })
  }
  async getSettingsHistory(signal?: AbortSignal): Promise<SettingEvent[]> {
    await this.gate(signal)
    const user = this.user()
    const policy =
      (await this.db.all('masters')).find(
        (row) =>
          row.kind === 'version-policy' &&
          row.status === 'published' &&
          !row.deletedAt,
      )?.values ?? {}
    if (!mayReadHistory(user, policy.auditMasterManagers !== false))
      throw problem(403, 'forbidden')
    const since = historyStart(policy)
    const events: SettingEvent[] = []
    const rows = await this.db.metadata
      .where('key')
      .startsWith(settingsPrefix)
      .toArray()
    for (const row of rows) {
      signal?.throwIfAborted()
      const { scopes, ...event } = row.value as RecordedEvent
      if (
        event.occurredAt < since ||
        !scopes.every((id) => user.projectIds.includes(id))
      )
        continue
      const { kind, id } = event.target
      if (
        kind === 'resource' &&
        this.resourceMasters.has(id) &&
        !this.canAccessScope(this.resourceMasterProjectId(id))
      )
        continue
      if (
        kind === 'resource-hierarchy' &&
        !this.masterCapabilities('resource').canRead
      )
        continue
      if (
        kind !== 'project' &&
        kind !== 'process-icons' &&
        kind !== 'terminology' &&
        kind !== 'resource-hierarchy' &&
        !this.masterCapabilities(kind).canRead
      )
        continue
      events.push(event)
    }
    return events.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
  }
  async getSession(signal?: AbortSignal): Promise<Session> {
    await this.ready
    signal?.throwIfAborted()
    this.masterPermissionRules = (await this.db.all('masters')).filter(
      (master) =>
        master.kind === 'master-permissions' &&
        master.status === 'published' &&
        !master.deletedAt,
    )
    this.discoveredProjectIds = (await this.db.all('projects'))
      .filter(
        (project) =>
          project.ownerId === syntheticUser.id ||
          project.memberIds.includes(syntheticUser.id),
      )
      .map((project) => project.id)
    const authenticated =
      !this.scenario.expired &&
      Boolean((await this.db.metadata.get('session'))?.value)
    return { authenticated, user: authenticated ? this.user() : null }
  }
  async signIn(): Promise<Session> {
    await this.ready
    if (this.scenario.failure === 'network')
      throw problem(503, 'sign-in-unavailable')
    if (this.scenario.expired) throw problem(403, 'account-unavailable')
    await this.write(async () => {
      await this.db.metadata.put({ key: 'session', value: true })
    })
    return { authenticated: true, user: this.user() }
  }
  async signOut() {
    await this.ready
    await this.write(async () => {
      await this.db.metadata.put({ key: 'session', value: false })
    })
  }
  async getProcessMetadata(projectId: string): Promise<ProcessMetadata> {
    await this.gate()
    const project = await this.require('projects', projectId)
    const canEdit =
      !this.user().roles.includes('guest') &&
      (this.user().roles.includes('employee') ||
        this.user().roles.includes('admin'))
    const masters = await this.db.all('masters')
    const roles = [
      ...this.user().roles,
      ...(this.user().basicRoles ?? []),
    ] as string[]
    const exceptions = (await this.applicableExceptions(projectId)).filter(
      (exception) =>
        exception.operation !== 'draft-promotion' &&
        (!exception.roleIds.length ||
          exception.roleIds.some((role) => roles.includes(role))),
    )
    const resources = (await this.db.all('resources')).filter(
      (resource) =>
        !resource.deletedAt &&
        (!resource.projectId || resource.projectId === projectId) &&
        this.visible('resources', resource),
    )
    const definition = (
      id: string,
      ja: string,
      en: string,
      type: FieldDefinition['type'],
      required = false,
    ): FieldDefinition => ({
      id,
      names: { ja, en },
      type,
      required,
      editable: canEdit,
      searchable: false,
      defaultValue: null,
    })
    const allocationRoles = [
      { code: 'main' as const, names: { ja: '主', en: 'Main' } },
      { code: 'sub' as const, names: { ja: '副', en: 'Sub' } },
    ]
    return {
      canEdit,
      canCreate: canEdit,
      canDelete: canEdit,
      entryPolicy: processEntryPolicy(masters),
      defaults: {
        status: 'not-started',
        progress: 0,
        unit: 'h',
        calendarId: project.calendarId,
        fixed: false,
        milestone: false,
        source: 'manual',
      },
      editableFields: canEdit
        ? [
            'name',
            'code',
            'status',
            'iconOverride',
            'typeCode',
            'typeId',
            'barColor',
            'responsibleId',
            'milestone',
            'parentId',
            'description',
            'progress',
            'effort',
            'assigneeIds',
            'resourceIds',
            'attributes',
            'dueDate',
            'actualStartDate',
            'actualEndDate',
            'relationships',
            'resourceAllocations',
          ]
        : [],
      assignees: [
        {
          id: this.user().id,
          names: { ja: this.user().name, en: this.user().name },
        },
        ...resources
          .filter((resource) => resource.kind === 'user')
          .map((resource) => ({
            id: resource.id,
            names: {
              ja: resource.names?.ja ?? resource.name,
              en: resource.names?.en ?? resource.name,
            },
          })),
      ],
      fields: [
        definition('dueDate', '期限', 'Due date', 'date'),
        definition(
          'actualStartDate',
          '実績開始日',
          'Actual start date',
          'date',
        ),
        definition('actualEndDate', '実績終了日', 'Actual end date', 'date'),
      ],
      relations: {
        canEdit,
        kinds: [
          ['baseline', '基準', 'Baseline'],
          ['reference', '参照', 'Reference'],
          ['derived', '派生', 'Derived'],
          ['successor', '後続', 'Successor'],
          ['related', '関連', 'Related'],
          ['upper', '上位', 'Upper'],
          ['lower', '下位', 'Lower'],
        ].map(([code, ja, en]) => ({
          code: code as ProcessRelationKind,
          names: { ja, en },
        })),
      },
      allocations: {
        keepDates: allocationDates.keepsAllocationDates(masters),
        canEdit,
        roles: allocationRoles,
        fields: [
          {
            ...definition('resourceId', 'リソース', 'Resource', 'select', true),
            options: resources.map((resource) => ({
              code: resource.id,
              names: resource.names,
            })),
          },
          {
            ...definition('role', '主・副', 'Allocation role', 'select', true),
            options: allocationRoles,
          },
          definition(
            'requiredPersons',
            '必要人数',
            'Required persons',
            'number',
          ),
          definition(
            'requiredMachines',
            '必要台数',
            'Required machines',
            'number',
          ),
          definition('plannedEffort', '予定工数', 'Planned effort', 'number'),
          definition('allocationRate', '割当率', 'Allocation rate', 'number'),
          definition(
            'effectiveStartDate',
            '有効開始日',
            'Effective start',
            'date',
          ),
          definition('effectiveEndDate', '有効終了日', 'Effective end', 'date'),
          {
            ...definition('unit', '単位', 'Unit', 'select'),
            options: [
              ...new Set(resources.map((resource) => resource.unit)),
            ].map((unit) => ({ code: unit, names: { ja: unit, en: unit } })),
          },
          definition('assigneeIds', '担当者', 'Assignees', 'text'),
          {
            ...definition('responsibleId', '責任者', 'Responsible', 'select'),
            options: [
              {
                code: this.user().id,
                names: { ja: this.user().name, en: this.user().name },
              },
            ],
          },
        ],
      },
      actualRelease: {
        canRequest: canEdit && exceptions.length > 0,
        approvalRequired: exceptions.some(
          (exception) => exception.approvalRequired,
        ),
        reasonRequired: exceptions.some(
          (exception) => exception.reasonRequired,
        ),
        exceptions,
      },
      attributes: masters
        .filter(
          (master) =>
            master.kind === 'attribute' && master.status === 'published',
        )
        .flatMap((master) => master.definitions ?? master.schema ?? [])
        .filter(
          (definition) =>
            (definition.target ?? 'process') === 'process' &&
            !collidesWithStandardField(definition),
        ),
      processTypes: publishedProcessTypes(masters),
    }
  }
  async getProjectSummary(
    projectId: string,
    signal?: AbortSignal,
  ): Promise<ProjectSummary> {
    await this.gate(signal)
    const project = await this.require('projects', projectId)
    const settings = await this.progressSettings()
    const rows = (await this.db.all('processes')).filter(
      (row) =>
        row.projectId === projectId &&
        !row.deletedAt &&
        this.visible('processes', row),
    )
    const rollup = await this.processRollup(rows, settings.aggregation)
    const processes = rows.map((row) =>
      this.applyRollup(row, rollup.get(row.id)),
    )
    const effort = summarizeLeafEffort(processes, settings.missingEffort)
    const wbs = (await this.db.all('wbs')).filter(
      (row) => row.projectId === projectId && !row.deletedAt,
    )
    const prefs = (await this.db.metadata.get('preferences'))!
      .value as Preferences
    const delayResolution = await this.delayResolution()
    const calculatedAt = now()
    const today = toDateOnly(new Date(calculatedAt), prefs.timeZone)
    const alerts = currentSummaryAlerts(
      (await this.db.all('alerts')).filter(
        (row) => row.projectId === projectId && this.visible('alerts', row),
      ),
      processes,
      today,
      delayResolution,
    )
    const progressDisplay = this.projectProgress(
      project,
      rows,
      rollup,
      settings,
    )
    return {
      project: { ...project, progressDisplay },
      delayResolution,
      calculatedAt,
      metrics: [
        {
          id: 'progress',
          names:
            progressDisplay.source === 'manual'
              ? { ja: '進捗（手入力）', en: 'Progress (manual)' }
              : { ja: '進捗', en: 'Progress' },
          value: progressDisplay.value,
          unit: '%',
        },
        {
          id: 'inquiry',
          names: { ja: '引き合い', en: 'Inquiries' },
          value: project.status === 'inquiry' ? 1 : 0,
          unit: null,
        },
        {
          id: 'ordered',
          names: { ja: '受注', en: 'Orders' },
          value: ['ordered', 'active', 'completed'].includes(project.status)
            ? 1
            : 0,
          unit: null,
        },
        {
          id: 'process-start',
          names: { ja: '工程開始', en: 'Processes started' },
          value: processes.filter((row) => row.actualStartDate).length,
          unit: null,
        },
        {
          id: 'planned-effort',
          names: { ja: '計画工数', en: 'Planned effort' },
          value: effort.planned,
          unit: 'h',
          missingCount: effort.missing,
        },
        {
          id: 'actual-effort',
          names: { ja: '実績工数', en: 'Actual effort' },
          value: null,
          unit: 'h',
        },
        {
          id: 'remaining-effort',
          names: { ja: '残工数', en: 'Remaining effort' },
          value: effort.remaining,
          unit: 'h',
          missingCount: effort.missing,
        },
        {
          id: 'completed',
          names: { ja: '完了工程', en: 'Completed processes' },
          value: processes.filter((row) => row.status === 'completed').length,
          unit: null,
        },
        {
          id: 'uncompleted',
          names: { ja: '未完了工程', en: 'Incomplete processes' },
          value: processes.filter((row) => row.status !== 'completed').length,
          unit: null,
        },
        {
          id: 'delayed',
          names: { ja: '遅延工程', en: 'Delayed processes' },
          value: processes.filter(
            (row) => currentDelayDays(row, today) !== null,
          ).length,
          unit: null,
        },
        {
          id: 'milestones',
          names: { ja: '節目', en: 'Milestones' },
          value: wbs.filter((row) => row.kind === 'milestone').length,
          unit: null,
        },
        {
          id: 'issues',
          names: { ja: '課題', en: 'Issues' },
          value: wbs.filter((row) => row.kind === 'issue').length,
          unit: null,
        },
        {
          id: 'alerts',
          names: { ja: '警告', en: 'Alerts' },
          value: alerts.length,
          unit: null,
        },
      ],
    }
  }
  async getOperationReceipt(idempotencyKey: string): Promise<OperationReceipt> {
    await this.ready
    if (!(await this.getSession()).authenticated)
      throw problem(401, 'unauthenticated')
    await this.refreshAccess()
    const stored = (
      await this.db.metadata.get(
        `operation:${this.user().id}:${idempotencyKey}`,
      )
    )?.value as { result: NonNullable<OperationReceipt['result']> } | undefined
    if (
      stored &&
      !this.visible(
        'snapshot' in stored.result
          ? 'versions'
          : 'projectId' in stored.result && 'diffs' in stored.result
            ? 'changes'
            : 'jobs',
        stored.result,
      )
    )
      throw problem(404, 'not-found')
    return stored
      ? {
          status: 'accepted',
          result:
            'diffs' in stored.result
              ? this.changeForRead(stored.result)
              : stored.result,
        }
      : {
          status: this.scenario.failure === 'unknown' ? 'unknown' : 'not-found',
          result: null,
        }
  }
  async duplicateProcess(input: DuplicateProcessInput): Promise<Process> {
    await this.gate(undefined, true)
    this.writable('processes')
    return this.write(async () => {
      const original = await this.require('processes', input.processId)
      requireVersion(original, input.version)
      if (!input.name.trim())
        throw problem(422, 'validation-failed', { name: ['required'] })
      if (input.copyActuals)
        throw problem(422, 'actual-copy-requires-exception')
      const target = await this.require(
        'projects',
        input.targetProjectId ?? original.projectId,
      )
      if (input.baseDate && !dateValid(input.baseDate))
        throw problem(422, 'invalid-date')
      const keepDates = allocationDates.keepsAllocationDates(
        await this.db.all('masters'),
      )
      const displacement = input.baseDate
        ? daysBetween(original.startDate, input.baseDate)
        : 0
      const all = (await this.db.all('processes')).filter(
        (row) => row.projectId === original.projectId && !row.deletedAt,
      )
      const copies = [original]
      if (input.includeChildren) {
        for (let index = 0; index < copies.length; index++)
          copies.push(...all.filter((row) => row.parentId === copies[index].id))
      }
      const ids = new Map(copies.map((row) => [row.id, crypto.randomUUID()]))
      const resources = await this.db.all('resources')
      let root: Process | undefined
      for (const row of copies) {
        const copy: Process = {
          ...row,
          ...entityBase(ids.get(row.id)),
          name: row.id === original.id ? input.name.trim() : row.name,
          names:
            row.id === original.id && input.name.trim() !== row.name
              ? { ja: input.name.trim(), en: input.name.trim() }
              : row.names,
          projectId: target.id,
          calendarId: target.calendarId,
          wbsId: target.id === original.projectId ? row.wbsId : null,
          code: `${row.code}-${ids.get(row.id)!.slice(0, 8)}`,
          parentId:
            ids.get(row.parentId ?? '') ??
            (target.id === original.projectId ? row.parentId : null),
          startDate: shift(row.startDate, displacement),
          endDate: shift(row.endDate, displacement),
          dueDate: row.dueDate ? shift(row.dueDate, displacement) : row.dueDate,
          actualStartDate: null,
          actualEndDate: null,
          fixed: false,
          progress: 0,
          status: 'not-started',
          resourceIds:
            input.copyResources !== false
              ? row.resourceIds.filter((id) => {
                  const resource = resources.find(
                    (resource) => resource.id === id,
                  )
                  if (resource?.projectId && resource.projectId !== target.id) {
                    if (input.copyResources)
                      throw problem(422, 'cross-project-resource')
                    return false
                  }
                  return true
                })
              : [],
          description: input.copyComments === false ? '' : row.description,
          attributes: {
            ...row.attributes,
            orderNumber:
              input.orderNumber ?? row.attributes.orderNumber ?? null,
            productionNumber:
              input.productionNumber ?? row.attributes.productionNumber ?? null,
          },
          dependencies:
            input.copyDependencies !== false
              ? row.dependencies
                  .map(
                    (key) =>
                      ids.get(key) ??
                      (target.id === original.projectId ? key : ''),
                  )
                  .filter(Boolean)
              : [],
          dependencyLinks:
            input.copyDependencies !== false
              ? (row.dependencyLinks ?? [])
                  .map((link) => ({
                    ...link,
                    processId:
                      ids.get(link.processId) ??
                      (target.id === original.projectId ? link.processId : ''),
                  }))
                  .filter((link) => link.processId)
              : [],
          source: 'manual',
          generationKey: null,
        }
        copy.resourceAllocations = (
          allocationDates.movedAllocations(row, copy, keepDates) ?? []
        )
          .filter((allocation) =>
            copy.resourceIds.includes(allocation.resourceId),
          )
          .map((allocation) => ({ ...allocation, id: crypto.randomUUID() }))
        await this.db.put('processes', copy)
        await this.linkProcess(null, copy)
        if (input.copyDocuments) {
          for (const attachment of await this.db.all('jobs')) {
            if (
              attachment.kind === 'attachment' &&
              attachment.processId === row.id
            ) {
              await this.db.put('jobs', {
                ...attachment,
                ...entityBase(),
                projectId: target.id,
                processId: copy.id,
                createdBy: this.user().id,
                operationId: crypto.randomUUID(),
              })
            }
          }
        }
        if (row.id === original.id) root = copy
      }
      await this.snapshot(target.id)
      return root!
    })
  }
  async trialMaster(
    id: string,
    version: number,
    values: Record<string, AttributeValue>,
  ): Promise<MasterTrial> {
    await this.gate(undefined, true)
    this.writable('masters')
    return this.write(async () => {
      const master = await this.require('masters', id)
      this.checkMaster(master.kind, 'canEdit')
      requireVersion(master, version)
      const candidate = {
        ...master.values,
        ...(master.draftValues ?? (master.kind === 'resource' ? {} : values)),
      }
      const errors: Record<string, string[]> = {}
      try {
        await this.validate('masters', {
          ...master,
          ...master.draft,
          values: candidate,
        })
        if (master.kind === 'resource')
          await this.resourceFromMaster({
            ...master,
            ...master.draft,
            values: candidate,
          })
      } catch (error) {
        if (!(error instanceof ApiError)) throw error
        Object.assign(
          errors,
          error.problem.errors ?? { configuration: [error.problem.code] },
        )
      }
      for (const definition of master.draft?.schema ?? master.schema ?? []) {
        // An older policy may not have a value for a newly added control.
        // Fill omitted settings only. Explicit empty values still fail validation.
        if (
          definition.includeInSavedSchema &&
          candidate[definition.id] === undefined
        )
          candidate[definition.id] = definition.defaultValue
        const value = candidate[definition.id]
        if (
          definition.required &&
          (value === null || value === undefined || value === '')
        )
          errors[definition.id] = ['required']
        if (
          value !== null &&
          value !== undefined &&
          definition.type === 'number' &&
          (typeof value !== 'number' || !Number.isFinite(value))
        )
          errors[definition.id] = ['invalid-number']
      }
      if (typeof candidate.baseEffort === 'number' && candidate.baseEffort < 0)
        errors.baseEffort = ['invalid-number']
      let effort: number | null = null
      try {
        const inputs = Object.fromEntries(
          Object.entries({ ...candidate, ...values }).filter(
            (pair): pair is [string, number] => typeof pair[1] === 'number',
          ),
        )
        effort =
          typeof candidate.expression === 'string' &&
          candidate.expression.trim()
            ? evaluateArithmetic(candidate.expression, inputs)
            : typeof candidate.baseEffort === 'number'
              ? candidate.baseEffort * Number(values.multiplier ?? 1)
              : null
        if (effort !== null && !Number.isFinite(effort)) throw new Error()
        if (
          typeof values.expectedEffort === 'number' &&
          effort !== values.expectedEffort
        )
          errors.expectedEffort = ['expectation-mismatch']
        if (
          typeof candidate.maxDepth === 'number' &&
          (!Number.isInteger(candidate.maxDepth) || candidate.maxDepth < 1)
        )
          errors.maxDepth = ['invalid-depth']
      } catch {
        errors.expression = ['invalid-expression']
      }
      const trial: MasterTrial = {
        id: crypto.randomUUID(),
        masterId: id,
        version,
        values: candidate,
        errors,
        results: {
          effort,
          expectedEffort: values.expectedEffort ?? null,
          difference:
            typeof values.expectedEffort === 'number' && effort !== null
              ? effort - values.expectedEffort
              : null,
        },
      }
      await this.db.metadata.put({
        key: `master-trial:${trial.id}`,
        value: trial,
      })
      return trial
    })
  }
  async requestMasterPublication(
    input: MasterPublicationInput,
  ): Promise<Change> {
    await this.gate(undefined, true)
    this.writable('masters')
    return this.write(() =>
      this.idempotent(
        input.idempotencyKey,
        { operation: 'master-publication', ...input },
        async () => {
          const master = this.withoutResourceChoices(
            await this.require('masters', input.masterId),
          )
          this.checkMaster(master.kind, 'canPublish')
          if (!this.canReadAllLeave(master))
            throw problem(403, 'master-permission-denied')
          requireVersion(master, input.version)
          const trial = (
            await this.db.metadata.get(`master-trial:${input.trialId}`)
          )?.value as MasterTrial | undefined
          if (
            !trial ||
            trial.masterId !== master.id ||
            trial.version !== master.version
          )
            throw problem(409, 'stale-trial')
          if (Object.keys(trial.errors).length)
            throw problem(422, 'trial-errors', trial.errors)
          if (!input.reason.trim())
            throw problem(422, 'validation-failed', { reason: ['required'] })
          const published: Master = {
            ...master,
            ...master.draft,
            values: trial.values,
            draft: undefined,
            draftValues: null,
            status: 'published',
          }
          const resource =
            published.kind === 'resource'
              ? await this.resourceFromMaster(published)
              : null
          if (resource)
            published.values = {
              ...published.values,
              projectId: resource.projectId,
            }
          const change = await this.storePreview(
            '',
            master.version,
            'master',
            input.reason,
            [
              {
                resource: 'masters',
                entityId: master.id,
                before: master,
                after: published,
              },
              ...(resource
                ? [
                    {
                      resource: 'resources' as const,
                      entityId: resource.id,
                      before:
                        (await this.db.read('resources', resource.id)) ?? null,
                      after: resource,
                    },
                  ]
                : []),
            ],
            [],
          )
          const pending = touch({ ...change, status: 'pending' as const })
          await this.db.put('changes', pending)
          return pending
        },
      ),
    )
  }
  private resourceKind(
    id: string,
    value: AttributeValue,
    hierarchy: ResourceHierarchy,
  ): ResourceKind {
    const existing = this.resourceMasters.get(id)
    if (
      isResourceKind(value) &&
      (value === 'machine' ||
        hierarchy.levels.some((level) => level.code === value) ||
        (hierarchy.retired.some((level) => level.code === value) &&
          [
            existing?.values,
            existing?.draft?.values,
            existing?.draftValues,
          ].some((values) => values?.resourceType === value)))
    )
      return value
    throw problem(422, 'validation-failed', {
      resourceType: ['invalid-option'],
    })
  }
  private async resourceFromMaster(master: Master): Promise<Resource> {
    const current = await this.db.read('resources', master.id)
    const hierarchy = await readHierarchy(this.db)
    const kind = this.resourceKind(
      master.id,
      master.values.resourceType,
      hierarchy,
    )
    const calendarId =
      typeof master.values.calendarId === 'string'
        ? master.values.calendarId
        : ''
    if (!calendarId)
      throw problem(422, 'validation-failed', { calendarId: ['required'] })
    if (
      master.values.capacity !== undefined &&
      master.values.capacity !== null &&
      (typeof master.values.capacity !== 'number' ||
        !Number.isFinite(master.values.capacity) ||
        master.values.capacity < 0)
    )
      throw problem(422, 'validation-failed', { capacity: ['invalid-number'] })
    const parentId =
      typeof master.values.parentId === 'string' && master.values.parentId
        ? master.values.parentId
        : null
    const parent = parentId
      ? await this.require('resources', parentId)
      : undefined
    const requested = master.values.projectId
    const projectId =
      current &&
      parent &&
      current.parentId !== parentId &&
      hierarchy.move === 'inherit'
        ? parent.projectId
        : typeof requested === 'string' && requested
          ? requested
          : requested === null
            ? null
            : current
              ? current.projectId
              : (parent?.projectId ?? null)
    if (current && projectId && current.projectId !== projectId) {
      if (
        (await this.db.all('processes')).some(
          (row) =>
            !row.deletedAt &&
            row.projectId !== projectId &&
            (row.resourceIds.includes(current.id) ||
              row.assigneeIds.includes(current.id) ||
              row.resourceAllocations?.some(
                (item) => item.resourceId === current.id,
              )),
        ) ||
        (await this.db.all('resources')).some(
          (row) =>
            !row.deletedAt &&
            row.parentId === current.id &&
            row.projectId !== projectId,
        )
      )
        throw problem(422, 'in-use')
    }
    const resource: Resource = {
      ...(current ?? entityBase(master.id)),
      name: master.name,
      names: master.names,
      description: master.description,
      code: master.code,
      projectId,
      parentId,
      kind,
      unit:
        typeof master.values.unit === 'string'
          ? master.values.unit
          : (master.unit ?? ''),
      capacity:
        typeof master.values.capacity === 'number'
          ? master.values.capacity
          : null,
      calendarId,
      resourceRelations: master.resourceRelations ?? [],
    }
    if (!resource.unit.trim())
      throw problem(422, 'validation-failed', { unit: ['required'] })
    await this.validate('resources', resource)
    return resource
  }
  async uploadAttachment(input: AttachmentInput): Promise<Job> {
    await this.gate(undefined, true)
    this.writable('jobs')
    return this.write(() =>
      this.idempotent(
        input.idempotencyKey,
        { operation: 'attachment', ...input },
        async () => {
          const project = await this.require('projects', input.projectId)
          if (
            input.issuedAt !== undefined &&
            input.issuedAt !== null &&
            !dateValid(input.issuedAt)
          )
            throw problem(422, 'validation-failed', {
              issuedAt: ['invalid-date'],
            })
          if (
            input.processId &&
            (await this.require('processes', input.processId)).projectId !==
              project.id
          )
            throw problem(404, 'not-found')
          try {
            atob(input.content)
          } catch {
            throw problem(422, 'invalid-file-content')
          }
          const job: Job = {
            ...entityBase(),
            projectId: project.id,
            processId: input.processId ?? null,
            kind: 'attachment',
            status: 'pending',
            name: input.name,
            format: 'file',
            progress: 0,
            rows: [],
            errors: [],
            content: input.content,
            contentEncoding: 'base64',
            fileName: input.fileName,
            mediaType: input.mediaType,
            scanStatus: 'pending',
            createdBy: this.user().id,
            operationId: input.idempotencyKey,
            baseVersion: project.version,
            externalUrl: input.externalUrl ?? null,
            documentId: input.documentId ?? null,
            documentVersion: input.documentVersion,
            issuedAt: input.issuedAt ?? null,
            issueInfo: input.issueInfo ?? '',
            category: input.category ?? '',
            createdAt: now(),
            completedAt: null,
          }
          await this.db.put('jobs', job)
          await this.db.metadata.put({
            key: `attachment-inspection:${job.id}`,
            value: {
              readyAt: Date.now() + 300,
              outcome: this.scenario.attachmentScan ?? 'clean',
            },
          })
          return job
        },
      ),
    )
  }
  async setAttachmentScan(
    id: string,
    version: number,
    status: Job['scanStatus'],
  ): Promise<Job> {
    await this.gate(undefined, true)
    if (!this.user().roles.includes('admin'))
      throw problem(403, 'admin-required')
    return this.write(async () => {
      const job = await this.require('jobs', id)
      requireVersion(job, version)
      if (job.kind !== 'attachment') throw problem(422, 'invalid-job-kind')
      const result = touch({
        ...job,
        scanStatus: status,
        status:
          status === 'clean'
            ? ('completed' as const)
            : status === 'rejected'
              ? ('failed' as const)
              : ('pending' as const),
        errors: status === 'rejected' ? ['file-rejected'] : [],
        progress: status === 'pending' ? 0 : 100,
        completedAt: status === 'pending' ? null : now(),
      })
      await this.db.put('jobs', result)
      await this.db.metadata.put({
        key: `attachment-inspection:${job.id}`,
        value: { readyAt: Date.now(), outcome: status },
      })
      return result
    })
  }
  async resendNotification(
    id: string,
    version: number,
  ): Promise<ResourceMap['alerts']> {
    await this.gate(undefined, true)
    this.writable('alerts')
    return this.write(async () => {
      const alert = await this.require('alerts', id)
      requireVersion(alert, version)
      if (alert.status === 'resolved') throw problem(422, 'alert-resolved')
      const result = touch({ ...alert, notificationStatus: 'pending' as const })
      await this.db.put('alerts', result)
      return result
    })
  }
  async testConnection(
    id: string,
    version: number,
  ): Promise<{ success: boolean; errors: string[] }> {
    await this.gate()
    this.writable('integrations')
    const integration = await this.require('integrations', id)
    requireVersion(integration, version)
    // No external endpoint is contacted by the browser-local adapter.
    const errors =
      integration.method !== 'file' && !integration.endpoint
        ? ['endpoint-required']
        : []
    return { success: !errors.length, errors }
  }
  async testMapping(
    id: string,
    version: number,
    values: Record<string, AttributeValue>,
  ) {
    await this.gate()
    this.writable('integrations')
    const integration = await this.require('integrations', id)
    requireVersion(integration, version)
    const { values: result, errors } = await this.mapValues(integration, values)
    await this.write(async () => {
      await this.db.metadata.put({
        key: `mapping-test:${id}`,
        value: {
          version: integration.mappingVersion,
          source: values,
          result,
          errors,
        },
      })
    })
    return { values: result, errors }
  }
  private async mapValues(
    integration: ResourceMap['integrations'],
    values: Record<string, AttributeValue>,
  ) {
    const result: Record<string, AttributeValue> = {},
      errors: Record<string, string[]> = {}
    const columns =
      integration.mappingColumns ??
      Object.entries(integration.mapping).map(([source, target]) => ({
        source,
        target,
        type: 'text' as const,
        defaultValue: null,
      }))
    for (const column of columns) {
      let value = Object.hasOwn(values, column.source)
        ? values[column.source]
        : column.defaultValue
      if (value === null || value === undefined) {
        result[column.target] = null
        continue
      }
      try {
        if (column.type === 'number') {
          if (
            typeof value !== 'number' &&
            (typeof value !== 'string' || !value.trim())
          )
            throw new Error()
          value = Number(value)
          if (!Number.isFinite(value)) throw new Error()
        } else if (column.type === 'date') {
          if (!dateValid(value)) throw new Error()
        } else if (column.type === 'boolean') {
          if (typeof value === 'boolean') {
            /* already typed */
          } else if (value === 'true' || value === '1' || value === 1)
            value = true
          else if (value === 'false' || value === '0' || value === 0)
            value = false
          else throw new Error()
        } else value = String(value)
        if ('expression' in column && column.expression) {
          const numeric = Object.fromEntries(
            Object.entries(values).filter(
              (pair): pair is [string, number] => typeof pair[1] === 'number',
            ),
          )
          value = evaluateArithmetic(column.expression, {
            ...numeric,
            value: Number(value),
          })
        }
        if ('referenceMasterId' in column && column.referenceMasterId) {
          const master = await this.require('masters', column.referenceMasterId)
          if (!(String(value) in master.values)) throw new Error()
          value = master.values[String(value)]
        }
        result[column.target] = value
      } catch {
        errors[column.source] = ['conversion-failed']
      }
    }
    return { values: result, errors }
  }
  async saveIntegrationSecret(id: string, version: number, secret: string) {
    await this.gate(undefined, true)
    this.writable('integrations')
    return this.write(async () => {
      const integration = await this.require('integrations', id)
      requireVersion(integration, version)
      if (!secret) throw problem(422, 'secret-required')
      // The local scenario stores only the presence flag, never the submitted secret.
      const result = touch({ ...integration, hasSecret: true })
      await this.db.put('integrations', result)
      return result
    })
  }
  async saveResourceHierarchy(input: ResourceHierarchy) {
    await this.gate(undefined, true)
    if (!this.user().roles.includes('admin'))
      throw problem(403, 'admin-required')
    this.checkMaster('resource', 'canEdit')
    return this.write(async () => {
      const before = await readHierarchy(this.db)
      const after = await saveHierarchy(this.db, input, (row) =>
        this.visible('masters', row),
      )
      await recordSetting(
        this.db,
        this.user(),
        { kind: 'resource-hierarchy', id: 'resource-hierarchy' },
        before,
        after,
      )
      return after
    })
  }
  async getMasterDefinitions(): Promise<MasterDefinition[]> {
    await this.gate()
    const hierarchy = await readHierarchy(this.db)
    const masters = await this.db.all('masters')
    const exception = masters
      .filter(
        (master) =>
          master.kind === 'approval' &&
          master.status === 'published' &&
          !master.deletedAt,
      )
      .flatMap((master) => master.exceptions ?? [])[0]
    const resources = [...this.runtimeResources.values()].filter(
      (row) => !row.deletedAt && this.visible('resources', row),
    )
    const people = [
      {
        code: this.user().id,
        names: { ja: this.user().name, en: this.user().name },
      },
      ...resources
        .filter((row) => row.kind === 'user')
        .map((row) => ({ code: row.id, names: row.names })),
    ]
    return masterDefinitions(await this.terminology())
      .map((definition) => ({
        ...definition,
        capabilities: this.masterCapabilities(definition.kind),
        ...(definition.kind === 'resource' && {
          resourceHierarchy: hierarchy,
          canConfigureHierarchy:
            this.user().roles.includes('admin') &&
            this.masterCapabilities('resource').canEdit,
          defaults: {
            ...definition.defaults,
            resourceType: hierarchy.levels[0].code,
          },
        }),
        basicRoles: basicRoleDefinitions,
        users: [{ id: this.user().id, name: this.user().name }],
        exceptionDefaults: exception
          ? {
              operation: exception.operation,
              enabled: exception.enabled,
              approvalRequired: exception.approvalRequired,
              reasonRequired: exception.reasonRequired,
            }
          : undefined,
        fields: definition.fields
          .filter(
            (field) =>
              ![
                'children',
                'resourceRelations',
                'exceptions',
                'members',
                'dualAssignments',
                'childDefinitions',
              ].includes(field.id) &&
              !(
                definition.kind === 'resource' &&
                [
                  'containedResourceIds',
                  'concurrentMemberships',
                  'userIds',
                ].includes(field.id)
              ),
          )
          .map((field) =>
            definition.kind === 'approval' &&
            ['approverId', 'delegateId'].includes(field.id)
              ? { ...field, options: people }
              : definition.kind === 'calendar' && field.id === 'resourceId'
                ? {
                    ...field,
                    options: resources.map((row) => ({
                      code: row.id,
                      names: row.names,
                    })),
                  }
                : definition.kind === 'resource' && field.id === 'resourceType'
                  ? {
                      ...field,
                      options: [...hierarchy.levels, machine],
                      defaultValue: hierarchy.levels[0].code,
                    }
                  : definition.kind === 'resource' && field.id === 'calendarId'
                    ? {
                        ...field,
                        type: 'select' as const,
                        required: true,
                        options: masters
                          .filter(
                            (master) =>
                              master.kind === 'calendar' &&
                              master.status === 'published' &&
                              !master.deletedAt &&
                              this.visible('masters', master),
                          )
                          .map((master) => ({
                            code: master.id,
                            names: master.names,
                          })),
                      }
                    : field,
          ),
      }))
      .filter((definition) => definition.capabilities.canRead)
  }
  async getWbsMetadata(projectId: string): Promise<WbsMetadata> {
    await this.gate()
    await this.require('projects', projectId)
    const configuration = await this.wbsConfiguration()
    return {
      mode: configuration.mode,
      progressAggregationDefaults: configuration.aggregation,
      progressAggregationOptions: {
        zeroWeight: ['unset', 'simple-average', 'manual'],
        missingWeight: ['exclude', 'unset', 'zero'],
        roundingModes: ['round', 'floor', 'ceil'],
      },
      issueKinds: [
        { code: 'issue', names: { ja: '課題', en: 'Issue' } },
        { code: 'risk', names: { ja: 'リスク', en: 'Risk' } },
        { code: 'decision', names: { ja: '判断', en: 'Decision' } },
      ],
      issueStatuses: [
        { code: 'open', names: { ja: '未解決', en: 'Open' } },
        { code: 'resolved', names: { ja: '解決済み', en: 'Resolved' } },
      ],
      defaults: {
        kind: 'task',
        status: 'open',
        progress: null,
        numberingPolicy: 'preserve',
        progressPolicy: 'manual',
      },
      kinds: [
        { code: 'task', names: { ja: 'タスク', en: 'Task' } },
        { code: 'milestone', names: { ja: '節目', en: 'Milestone' } },
        { code: 'deliverable', names: { ja: '成果物', en: 'Deliverable' } },
        { code: 'issue', names: { ja: '課題', en: 'Issue' } },
      ],
      assignees: [{ id: this.user().id, name: this.user().name }],
    }
  }
  async getIntegrationDefinition(): Promise<IntegrationDefinition> {
    await this.gate()
    this.writable('integrations')
    const fields: IntegrationDefinition['fields'] = [
      {
        id: 'endpoint',
        names: { ja: '接続先', en: 'Endpoint' },
        type: 'text' as const,
        defaultValue: '',
      },
      {
        id: 'timeoutSeconds',
        names: { ja: 'タイムアウト秒', en: 'Timeout seconds' },
        type: 'number' as const,
        defaultValue: 30,
      },
      {
        id: 'retryCount',
        names: { ja: '再試行回数', en: 'Retry count' },
        type: 'number' as const,
        defaultValue: 3,
      },
    ].map((field) => ({
      ...field,
      required: false,
      editable: true,
      searchable: false,
    }))
    const add = (
      id: string,
      ja: string,
      en: string,
      type: IntegrationDefinition['fields'][number]['type'] = 'text',
      defaultValue: AttributeValue = null,
      options?: string[],
    ) => {
      fields.push({
        id,
        names: { ja, en },
        type,
        required: false,
        editable: true,
        searchable: false,
        defaultValue,
        options: options?.map((code) => ({
          code,
          names: { ja: code, en: code },
        })),
      })
    }
    add('databaseEngine', 'DB種別', 'Database engine', 'select', 'postgresql', [
      'sqlserver',
      'oracle',
      'postgresql',
    ])
    add('table', 'テーブル', 'Table')
    add('primaryKey', '主キー', 'Primary key')
    add('updatedAtColumn', '更新日時列', 'Updated timestamp column')
    add('tieBreakColumn', '同値順キー', 'Tie-break column')
    add('filter', '参照条件', 'Read filter')
    add('deltaFilter', '差分条件', 'Delta filter')
    add('path', 'ファイルパス', 'File path')
    add('transport', '経路', 'Transport', 'select', 'shared-folder', [
      'shared-folder',
      'sftp',
    ])
    add('fileFormat', '形式', 'File format', 'select', 'csv', [
      'csv',
      'tsv',
      'fixed',
      'xlsx',
      'json',
      'xml',
    ])
    add('encoding', '文字コード', 'Encoding', 'select', 'UTF-8', [
      'UTF-8',
      'Shift_JIS',
      'UTF-16',
    ])
    add('delimiter', '区切り', 'Delimiter', 'text', ',')
    add('header', 'ヘッダー', 'Header', 'boolean', true)
    add('quote', '引用符', 'Quote', 'text', '"')
    add('newline', '改行', 'Newline', 'select', 'CRLF', ['CRLF', 'LF'])
    add('sheet', 'シート', 'Sheet')
    add('startRow', '開始行', 'Start row', 'number', 1)
    add('endRow', '終了行', 'End row', 'number')
    add('dateFormat', '日付形式', 'Date format', 'text', 'yyyy-MM-dd')
    add('numberFormat', '数値形式', 'Number format')
    add('httpMethod', 'HTTP方式', 'HTTP method', 'select', 'GET', [
      'GET',
      'POST',
    ])
    add('authentication', '認証方式', 'Authentication', 'select', 'none', [
      'none',
      'token',
      'basic',
    ])
    add('trigger', '起動条件', 'Trigger', 'select', 'interval', [
      'manual',
      'interval',
      'file-arrival',
      'api',
      'predecessor',
      'event',
    ])
    add('intervalMinutes', '定期間隔分', 'Interval minutes', 'number', 60)
    add('event', 'イベント条件', 'Event condition')
    add('predecessorJobId', '先行ジョブ', 'Predecessor job')
    add('retryMinutes', '再試行間隔分', 'Retry intervals', 'text', '1,5,15')
    add('allowWriteback', '書戻し可', 'Allow writeback', 'boolean', false)
    add('writebackField', '書戻し項目', 'Writeback field')
    return {
      fields,
      defaults: {
        ...Object.fromEntries(
          fields.map((field) => [field.id, field.defaultValue]),
        ),
        method: 'rest',
        frequency: 'daily',
        mappingVersion: 1,
      },
      methods: [
        { code: 'file', names: { ja: 'ファイル', en: 'File' } },
        { code: 'rest', names: { ja: 'REST API', en: 'REST API' } },
        { code: 'database', names: { ja: 'データベース', en: 'Database' } },
      ],
      methodFields: {
        database: [
          'databaseEngine',
          'table',
          'primaryKey',
          'updatedAtColumn',
          'tieBreakColumn',
          'filter',
          'deltaFilter',
        ],
        file: [
          'path',
          'transport',
          'fileFormat',
          'encoding',
          'delimiter',
          'header',
          'quote',
          'newline',
          'sheet',
          'startRow',
          'endRow',
          'dateFormat',
          'numberFormat',
        ],
        rest: ['httpMethod', 'authentication'],
      },
    }
  }
  private async advanceJobs(id?: string) {
    const rows = id
      ? [await this.db.read('jobs', id)].filter((row): row is Job =>
          Boolean(row),
        )
      : await this.db.all('jobs')
    const candidates = rows.filter(
      (row) =>
        this.visible('jobs', row) &&
        !row.deletedAt &&
        ['pending', 'running'].includes(row.status) &&
        (row.kind === 'export' ||
          (row.kind === 'attachment' && row.scanStatus === 'pending')),
    )
    if (!candidates.length) return
    const operation = async () => {
      for (const job of candidates) {
        if (job.kind === 'attachment') {
          const key = `attachment-inspection:${job.id}`
          let inspection = (await this.db.metadata.get(key))?.value as
            { readyAt: number; outcome: string } | undefined
          if (!inspection) {
            const createdAt = job.createdAt ? Date.parse(job.createdAt) : NaN
            inspection = {
              readyAt: Number.isFinite(createdAt)
                ? createdAt + 300
                : Date.now() + 300,
              outcome: this.scenario.attachmentScan ?? 'clean',
            }
            await this.db.metadata.put({ key, value: inspection })
          }
          if (
            inspection.outcome === 'pending' ||
            Date.now() < inspection.readyAt
          )
            continue
          const clean =
            inspection.outcome === 'clean' &&
            Boolean(job.content && job.fileName && job.mediaType)
          await this.db.put(
            'jobs',
            touch({
              ...job,
              status: clean ? 'completed' : 'failed',
              scanStatus: clean ? 'clean' : 'rejected',
              progress: 100,
              errors: clean
                ? []
                : [
                    inspection.outcome === 'rejected'
                      ? 'file-rejected'
                      : 'inspection-failed',
                  ],
              completedAt: now(),
            }),
          )
          await this.db.metadata.delete(key)
          continue
        }
        const readyAt = (await this.db.metadata.get(`job-ready:${job.id}`))
          ?.value as number | undefined
        if (readyAt === undefined) continue
        const completed = Date.now() >= readyAt
        if (!completed && job.status === 'running') continue
        await this.db.put(
          'jobs',
          touch({
            ...job,
            status: completed ? 'completed' : 'running',
            progress: completed ? 100 : 50,
            completedAt: completed ? now() : null,
          }),
        )
        if (completed) await this.db.metadata.delete(`job-ready:${job.id}`)
      }
    }
    if (this.db.isOpen()) await this.write(operation)
  }
}
export function createStubApi(options: StubOptions = {}): StubApi {
  return new PersistentWorkspaceApi(options)
}
