import type { Terminology } from '../i18n/terminology'

export type DateOnly = string
export type Locale = 'ja' | 'en'
export type LocalizedName = { ja: string; en: string }
export type AttributeValue = string | number | boolean | null
export interface Entity {
  id: string
  version: number
  updatedAt: string
  deletedAt?: string | null
}
export interface NamedEntity extends Entity {
  name: string
  names: LocalizedName
  description: string
}
export interface ProjectRisk {
  delayedCount: number
  maxDelayDays: number
  openAlertCount: number
  nextMilestone: {
    source: 'wbs' | 'processes'
    id: string
    names: LocalizedName
    date: DateOnly
  } | null
  atRisk: boolean
}
export interface Project extends NamedEntity {
  /** Read-only snapshot for the project list when includeRisk is requested. */
  risk?: ProjectRisk
  /** Display-only. The stored progress is retained for manual entry. */
  progressDisplay?: {
    value: number | null
    source: 'processes' | 'manual'
    reason?: 'no-processes' | 'not-calculable'
  }
  code: string
  status: 'inquiry' | 'ordered' | 'active' | 'completed'
  customer: string
  startDate: DateOnly
  endDate: DateOnly
  ownerId: string
  memberIds: string[]
  progress: number
  calendarId: string
  tags: string[]
  attributes: Record<string, AttributeValue>
  department?: string | null
  orderNumbers?: string[]
  productionNumbers?: string[]
}
export interface Process extends NamedEntity {
  projectId: string
  code: string
  parentId: string | null
  wbsId: string | null
  order: number
  status: 'not-started' | 'in-progress' | 'completed' | 'blocked'
  startDate: DateOnly
  endDate: DateOnly
  actualStartDate: DateOnly | null
  actualEndDate: DateOnly | null
  fixed: boolean
  progress: number
  effort: number | null
  unit: string
  resourceIds: string[]
  assigneeIds: string[]
  dependencies: string[]
  milestone: boolean
  calendarId: string
  attributes: Record<string, AttributeValue>
  source: 'manual' | 'generated' | 'imported'
  generationKey: string | null
  permissions?: {
    canEdit: boolean
    canDelete: boolean
    canSchedule: boolean
    editableFields: string[]
  }
  dependencyLinks?: {
    processId: string
    type: 'FS' | 'SS' | 'FF' | 'SF'
    lag: number
  }[]
  iconOverride?: string | null
  typeCode?: string
  defaultBarColor?: string
  typeId?: string
  barColor?: string | null
  responsibleId?: string | null
  dueDate?: DateOnly | null
  relationships?: ProcessRelation[]
  resourceAllocations?: ProcessResourceAllocation[]
  plannedApportionedEffort?: number | null
  /** True when progress and status are aggregated from child processes. */
  aggregated?: boolean
  /** True when the zero-weight `manual` policy keeps the parent progress editable. */
  manualProgress?: boolean
  /** True when the progress policy leaves the aggregated progress unset. */
  progressUnset?: boolean
  keyPlans?: {
    id: string
    names: LocalizedName
    source: 'generated' | 'manual'
    processId: string
    versionId: string | null
    startDate: DateOnly
    endDate: DateOnly
  }[]
}
export type ProcessRelationKind =
  | 'baseline'
  | 'reference'
  | 'derived'
  | 'successor'
  | 'related'
  | 'upper'
  | 'lower'
export interface ProcessRelation {
  id: string
  kind: ProcessRelationKind
  targetProcessId: string
  targetVersionId: string | null
  source?: 'generated' | 'manual'
}
export interface ProcessResourceAllocation {
  id: string
  resourceId: string
  role: 'main' | 'sub'
  requiredPersons: number | null
  requiredMachines: number | null
  plannedEffort: number | null
  allocationRate: number | null
  effectiveStartDate: DateOnly | null
  effectiveEndDate: DateOnly | null
  unit: string | null
  assigneeIds: string[]
  responsibleId: string | null
}
export interface ProcessHistory {
  id: string
  processId: string
  projectId: string
  actorId: string
  actorName: string
  occurredAt: string
  reason: string
  action: 'create' | 'update' | 'delete' | 'restore' | 'approval'
  version: number
  before: Process | null
  after: Process | null
}
export interface PlanDraft extends Entity {
  projectId: string
  ownerId: string
  name: string
  description: string
  baseVersion: number
  sharedWith: string[]
  status: 'draft' | 'shared' | 'promoted'
  processes: Process[]
  promotionChangeId: string | null
}
export interface PlanDraftPolicy {
  canCreate: boolean
  canShare: boolean
  canPromote: boolean
  promotion: 'approval' | 'direct'
  reasonRequired: boolean
  assignees: { id: string; name: string }[]
}
export interface Wbs extends NamedEntity {
  projectId: string
  code: string
  parentId: string | null
  order: number
  kind: 'task' | 'milestone' | 'deliverable' | 'issue'
  status: 'open' | 'in-progress' | 'completed'
  startDate: DateOnly | null
  endDate: DateOnly | null
  progress: number | null
  assigneeIds: string[]
  processIds: string[]
  progressBasis: string
  comments: string[]
  effort?: number | null
  remainingEffort?: number | null
  responsibleId?: string | null
  dependencies?: string[]
  actualStartDate?: DateOnly | null
  actualEndDate?: DateOnly | null
  deliverables?: string[]
  issues?: string[]
  evidence?: {
    actorId: string
    recordedAt: string
    comment: string
    documentId: string | null
  }[]
  numberingPolicy?: 'preserve' | 'renumber'
  progressPolicy?: 'manual' | 'effort-weighted'
  unit?: string
  actualValue?: number | null
  gate?: 'none' | 'pending' | 'approved' | 'returned'
  issueRecords?: {
    id: string
    title: string
    status: 'open' | 'resolved'
    responsibleId: string | null
    kind?: 'issue' | 'risk' | 'decision'
    dueDate?: DateOnly | null
    response?: string
    documentIds?: string[]
    relatedProcessIds?: string[]
  }[]
  warnings?: {
    code:
      | 'overdue-issue'
      | 'milestone-delay'
      | 'gate-unapproved'
      | 'predecessor-incomplete'
      | 'stale-progress'
    issueId?: string
    processId?: string
    names: LocalizedName
  }[]
  progressAggregation?: {
    zeroWeight: 'unset' | 'simple-average' | 'manual'
    missingWeight: 'exclude' | 'unset' | 'zero'
    rounding: { precision: number | null; mode: 'round' | 'floor' | 'ceil' }
  }
}
export type ResourceKind =
  | 'organization'
  | 'department'
  | 'group'
  | 'cell'
  | 'user'
  | 'machine'
  | `level-${string}`
export interface ResourceLevel {
  code: Exclude<ResourceKind, 'machine'>
  names: LocalizedName
}
export interface ResourceHierarchy {
  version: number
  levels: ResourceLevel[]
  retired: ResourceLevel[]
  removal: 'reject' | 'promote' | 'keep'
  tree: 'shared' | 'separate'
  move: 'keep' | 'inherit'
}
export interface Resource extends NamedEntity {
  projectId: string | null
  code: string
  parentId: string | null
  kind: ResourceKind
  unit: string
  capacity: number | null
  calendarId: string
  resourceRelations?: MasterResourceRelation[]
}
export interface AlertResponseChanges {
  status?: Alert['status']
  assigneeId?: string | null
  dueDate?: DateOnly | null
  note?: string
}
export interface AlertResponseInput {
  targets: Pick<Alert, 'id' | 'version'>[]
  changes: AlertResponseChanges
}
export interface AlertResponseRecord {
  actorId: string
  actorName: string
  changedAt: string
  changes: AlertResponseChanges
}
export interface Alert extends Entity {
  assigneeId?: string | null
  dueDate?: DateOnly | null
  note?: string
  responseHistory?: AlertResponseRecord[]
  projectId: string
  processId: string | null
  type: 'delay' | 'overload' | 'dependency' | 'missing-data'
  severity: 'info' | 'warning' | 'critical'
  status: 'open' | 'acknowledged' | 'in-progress' | 'on-hold' | 'resolved'
  message: string
  names: LocalizedName
  notificationStatus: 'sent' | 'pending' | 'failed'
  condition?: string
  subject?: string
  recipientIds?: string[]
  occurredAt?: string
  resolvedAt?: string | null
}
export interface ScheduleEdit {
  processId: string
  startDate: DateOnly
  endDate: DateOnly
}
export interface ChangeDiff {
  resource: ResourceName
  entityId: string
  before: ResourceMap[ResourceName] | null
  after: ResourceMap[ResourceName] | null
}
export interface Exclusion {
  entityId: string
  reason: 'actual-protected' | 'fixed' | 'manual-protected' | 'completed'
}
export interface Change extends Entity {
  projectId: string
  kind:
    | 'schedule'
    | 'generation'
    | 'restore'
    | 'master'
    | 'actual-release'
    | 'draft-promotion'
  status: 'preview' | 'pending' | 'approved' | 'returned'
  baseVersion: number
  reason: string
  requestedBy: string
  decidedBy: string | null
  decisionReason: string | null
  diffs: ChangeDiff[]
  exclusions: Exclusion[]
  warnings: string[]
  expiresAt: string
  policy?: {
    approveReasonRequired: boolean
    returnReasonRequired: boolean
    canApprove: boolean
    canReturn: boolean
  }
  conflicts?: string[]
  externalImpact?: string[]
  requestedAt?: string | null
  decidedAt?: string | null
  decidedByName?: string
  delegation?: { principalId: string; principalName: string; policyId: string }
  provenance?: {
    entityId: string
    source: string
    field: string
    input: AttributeValue
    formula: string
    coefficients: Record<string, number>
    result: AttributeValue
  }[]
  generationDetails?: {
    inputNames?: Record<string, LocalizedName>
    templateId: string
    templateVersion: number
    validFrom: DateOnly | null
    validTo: DateOnly | null
    maxDepth: number | null
    allocation: {
      method: string
      roundingUnit: number | null
      residualTarget: string | null
      unit: string | null
      parentEffort: number | null
      allocatedEffort: number | null
      rows: {
        entityId: string
        // Protected processes keep their effort, but have no candidate diff.
        retainedProcess?: Pick<Process, 'code' | 'name' | 'names'>
        effort: number | null
        residual: number | null
      }[]
    } | null
  }
  subject?: LocalizedName | string
  requestedByName?: string
  exceptionCode?: string
  approvalRequired?: boolean
}
export interface VersionEdit {
  actorId: string
  actorName: string
  occurredAt: string
  resource: ResourceName
  entityId: string
  name: string
  code?: string
  action: 'create' | 'update' | 'delete' | 'restore'
  fields: string[]
  reason: string
  published?: boolean
  descriptionChange?: { before: string; after: string }
}
export interface Version extends NamedEntity {
  edit?: VersionEdit
  projectId: string
  number: number
  baseline: boolean
  tags: string[]
  changeId: string | null
  snapshot: { project: Project; processes: Process[]; wbs: Wbs[] }
  approvedBy: string | null
  approvedByName?: string
  policy?: {
    canSetBaseline: boolean
    canRename: boolean
    canTag: boolean
    canRestore: boolean
    restoreReasonRequired: boolean
    restoreScopes: ('all' | 'processes' | 'wbs')[]
    baselineNameRequired?: boolean
    finalizationUnit?: 'process' | 'order' | 'project'
  }
  approvedAt?: string | null
  finalization?: {
    unit: 'process' | 'order' | 'project'
    entityIds: string[]
    sourceVersionId: string
    finalizedBy: string
    finalizedAt: string
  }
}
export interface JobRow {
  row: number
  values: Record<string, AttributeValue>
  errors: Record<string, string[]>
  status: 'valid' | 'failed' | 'applied' | 'pending' | 'held'
  action?: 'create' | 'update' | 'delete'
  before?: Process | null
  after?: Process | null
  approvalId?: string
  inputValues?: Record<string, AttributeValue>
  outputValues?: Record<string, AttributeValue>
  provenance?: {
    sourceSystem: string
    sourceLocation: string
    row: number
    targetId: string | null
    importedAt: string
  }
}
export interface Job extends Entity {
  projectId: string | null
  kind: 'import' | 'export' | 'attachment' | 'integration'
  status: 'pending' | 'running' | 'completed' | 'failed' | 'unknown' | 'held'
  name: string
  format: string
  progress: number
  rows: JobRow[]
  errors: string[]
  content: string | null
  fileName: string | null
  mediaType: string | null
  scanStatus: 'pending' | 'clean' | 'rejected'
  createdBy: string
  operationId: string
  baseVersion: number | null
  processId?: string | null
  externalUrl?: string | null
  documentId?: string | null
  category?: string
  createdAt?: string
  completedAt?: string | null
  contentEncoding?: 'utf8' | 'base64'
  documentVersion?: string
  issuedAt?: DateOnly | null
  issueInfo?: string
  rowCount?: number
  conditions?: ListFilters
  exportColumns?: string[]
  exportScope?: 'template' | 'columns' | 'view'
  exportView?: ProcessExportLayout
  locale?: Locale
  calculatedAt?: string
  provenance?: { sourceId: string; mappingVersion: number; trial: boolean }
  counts?: {
    succeeded: number
    warning: number
    failed: number
    skipped: number
    held: number
  }
}
export interface Integration extends NamedEntity {
  code: string
  method: 'api' | 'rest' | 'file' | 'database'
  frequency: 'manual' | 'daily' | 'event'
  status: 'draft' | 'active' | 'paused'
  mappingVersion: number
  mapping: Record<string, string>
  endpoint: string
  hasSecret: boolean
  lastRunAt: string | null
  timeoutSeconds?: number
  retryCount?: number
  configuration?: Record<string, AttributeValue>
  mappingColumns?: {
    source: string
    target: string
    type: 'text' | 'number' | 'date' | 'boolean'
    defaultValue: AttributeValue
    expression?: string
    referenceMasterId?: string
  }[]
}
export interface FieldDefinition {
  id: string
  names: LocalizedName
  type: 'text' | 'number' | 'boolean' | 'date' | 'select'
  required: boolean
  editable: boolean
  searchable: boolean
  // New built-in policy controls may extend a previously saved master schema.
  includeInSavedSchema?: boolean
  precision?: number
  unit?: string
  options?: { code: string; names: LocalizedName }[]
  defaultValue: AttributeValue
  minimum?: number
  maximum?: number
  maxLength?: number
  validationExpression?: string
  referenceMasterId?: string
  validFrom?: DateOnly | null
  validTo?: DateOnly | null
  active?: boolean
  excelImportable?: boolean
  excelExportable?: boolean
  // Entity that owns the attribute. Omitted means a process attribute.
  target?: AttributeTarget
  // Project attributes only: copy the project's value into a process attribute
  // with the same ID when a process is created. Omitted means true.
  copyToProcess?: boolean
}
export type AttributeTarget = 'project' | 'process'
export interface ProcessIconSettings {
  version: number
  allowOverrides: boolean
  colorMode: 'type' | 'gray' | 'icon'
  colors: Record<string, string>
}
export interface ProcessIconCatalog {
  settings: ProcessIconSettings
  processTypes: ProcessMetadata['processTypes']
}
export interface ProcessEntryPolicy {
  duplicateCode: 'same-project' | 'all-projects' | 'warn-duplicate'
  blankCode: 'auto-code' | 'require-code' | 'allow-blank'
  progressSync: 'sync-status' | 'warn-status' | 'keep-status'
  completionDate: 'require-end' | 'recommend-end'
}
export interface ProcessMetadata {
  entryPolicy?: ProcessEntryPolicy
  attributes: FieldDefinition[]
  editableFields: string[]
  canEdit: boolean
  canCreate: boolean
  canDelete: boolean
  processTypes: {
    id: string
    names: LocalizedName
    color: string
    icon: string
  }[]
  assignees?: { id: string; names: LocalizedName }[]
  defaults?: Partial<CreateInput<'processes'>>
  relations?: {
    canEdit: boolean
    kinds: { code: ProcessRelationKind; names: LocalizedName }[]
  }
  allocations?: {
    keepDates?: boolean
    canEdit: boolean
    roles: { code: 'main' | 'sub'; names: LocalizedName }[]
    fields: FieldDefinition[]
  }
  fields?: FieldDefinition[]
  actualRelease?: {
    canRequest: boolean
    approvalRequired: boolean
    reasonRequired: boolean
    exceptions: ConfiguredException[]
  }
}
export type BasicRole =
  | 'viewer'
  | 'contributor'
  | 'planner'
  | 'department-manager'
  | 'master-manager'
  | 'version-manager'
  | 'system-admin'
export interface MasterCapabilities {
  canRead: boolean
  canCreate: boolean
  canEdit: boolean
  canPublish: boolean
}
export interface ConfiguredException {
  code: string
  names: LocalizedName
  operation: 'actual-release' | 'fixed-release' | 'draft-promotion'
  enabled: boolean
  approvalRequired: boolean
  reasonRequired: boolean
  roleIds: string[]
  projectIds: string[]
  processTypeIds: string[]
}
export interface TemplateChild {
  id: string
  templateId: string
  relationship: 'child' | 'reference'
  sourceField: string | null
  targetField: string | null
  quantity: number | null
}
export interface MasterResourceRelation {
  id: string
  kind: 'contains' | 'member' | 'concurrent'
  targetResourceId: string
  userId: string | null
}
export interface CalendarDetails {
  importHolidays: boolean
  holidayNames: Record<DateOnly, LocalizedName>
  workingDates: DateOnly[]
  /** Additional hours on explicit working dates, for resources measured in hours. */
  overtime: Record<DateOnly, number>
  leave: { date: DateOnly; resourceId: string; name: string }[]
}
export type MasterKind =
  | 'calendar'
  | 'attribute'
  | 'formula'
  | 'coefficient'
  | 'alert-rule'
  | 'dictionary'
  | 'role'
  | 'approval'
  | 'process-type'
  | 'template'
  | 'resource'
  | 'generation-structure'
  | 'allocation'
  | 'simulation'
  | 'capacity-policy'
  | 'progress-policy'
  | 'notifications'
  | 'presentation'
  | 'scope'
  | 'master-permissions'
  | 'version-policy'
  | 'mapping'
export interface Master extends NamedEntity {
  resourceProjectId?: string | null
  kind: MasterKind
  code: string
  status: 'draft' | 'published' | 'pending'
  values: Record<string, AttributeValue>
  holidays: DateOnly[]
  workingWeekdays: number[]
  calendarDetails?: CalendarDetails
  unit: string | null
  schema?: FieldDefinition[]
  definitions?: FieldDefinition[]
  publicationTrialId?: string | null
  draftValues?: Record<string, AttributeValue> | null
  draft?: Partial<
    Pick<
      Master,
      | 'name'
      | 'names'
      | 'description'
      | 'values'
      | 'schema'
      | 'definitions'
      | 'holidays'
      | 'workingWeekdays'
      | 'calendarDetails'
      | 'inputDefinitions'
      | 'code'
      | 'unit'
      | 'children'
      | 'resourceRelations'
      | 'exceptions'
    >
  >
  inputDefinitions?: FieldDefinition[]
  policyOptions?: NonNullable<GenerationInput['policy']>[]
  generationRules?: {
    baseDateRequired: boolean
    overwritePolicyRequired: boolean
  }
  children?: TemplateChild[]
  resourceRelations?: MasterResourceRelation[]
  exceptions?: ConfiguredException[]
}
export interface MasterDefinition {
  resourceHierarchy?: ResourceHierarchy
  canConfigureHierarchy?: boolean
  kind: MasterKind
  names: LocalizedName
  fields: FieldDefinition[]
  defaults: Record<string, AttributeValue>
  capabilities?: MasterCapabilities
  basicRoles?: {
    code: BasicRole
    names: LocalizedName
    initialPermissions: string[]
  }[]
  users?: { id: string; name: string }[]
  exceptionDefaults?: Pick<
    ConfiguredException,
    'operation' | 'enabled' | 'approvalRequired' | 'reasonRequired'
  >
}
export interface IntegrationDefinition {
  fields: FieldDefinition[]
  defaults: Record<string, AttributeValue>
  methods: { code: Integration['method']; names: LocalizedName }[]
  methodFields?: Record<string, string[]>
}
export interface WbsMetadata {
  defaults: {
    kind: Wbs['kind']
    status: Wbs['status']
    progress: number | null
    numberingPolicy: 'preserve' | 'renumber'
    progressPolicy: 'manual' | 'effort-weighted'
  }
  kinds: { code: Wbs['kind']; names: LocalizedName }[]
  assignees: { id: string; name: string }[]
  mode?: 'same' | 'separate'
  issueKinds?: { code: 'issue' | 'risk' | 'decision'; names: LocalizedName }[]
  issueStatuses?: { code: 'open' | 'resolved'; names: LocalizedName }[]
  progressAggregationOptions?: {
    zeroWeight: ('unset' | 'simple-average' | 'manual')[]
    missingWeight: ('exclude' | 'unset' | 'zero')[]
    roundingModes: ('round' | 'floor' | 'ceil')[]
  }
  progressAggregationDefaults?: Wbs['progressAggregation']
}
export interface Activity extends Entity {
  userId: string
  projectId: string
  entityId: string
  resource: ResourceName
  kind: 'viewed' | 'edited' | 'draft'
  title: string
  draft: Record<string, AttributeValue> | null
}
export interface ResourceMap {
  projects: Project
  processes: Process
  wbs: Wbs
  resources: Resource
  alerts: Alert
  changes: Change
  versions: Version
  jobs: Job
  integrations: Integration
  masters: Master
  activities: Activity
}
export type ResourceName = keyof ResourceMap
export type CreateInput<K extends ResourceName> = Omit<
  ResourceMap[K],
  keyof Entity
> & { id?: string }
export type UpdateInput<K extends ResourceName> = Partial<
  Omit<ResourceMap[K], keyof Entity>
> & { version: number; reason?: string }
export interface Collection<T> {
  items: T[]
  nextCursor: string | null
  total: number
  calculatedAt: string
}
export interface SearchCondition {
  field: string
  operator:
    'eq' | 'contains' | 'startsWith' | 'empty' | 'notEmpty' | 'gte' | 'lte'
  value: AttributeValue
}
export interface ListFilters {
  includeRisk?: boolean
  keyVersionsOnly?: boolean
  projectId?: string
  projectIds?: string[]
  processId?: string
  parentId?: string | null
  search?: string
  status?: string
  assigneeId?: string
  startDate?: DateOnly
  endDate?: DateOnly
  includeDeleted?: boolean
  sort?: string
  direction?: 'asc' | 'desc'
  cursor?: string
  limit?: number
  conditions?: SearchCondition[]
  conjunction?: 'and' | 'or'
  sorts?: { field: string; direction: 'asc' | 'desc' }[]
  baselineId?: string
  integrationId?: string
}
export interface User {
  id: string
  name: string
  email: string
  initials: string
  photoUrl: string | null
  roles: ('employee' | 'guest' | 'admin' | 'approver')[]
  projectIds: string[]
  basicRoles?: BasicRole[]
}
export interface Session {
  authenticated: boolean
  user: User | null
}
export type { Terminology }
export type MyViewPanel = 'processes' | 'warnings' | 'load' | 'contributors'
export interface MyView {
  id: string
  name: string
  panels: MyViewPanel[]
  columns: 1 | 2
  projectId: string
  startDate: DateOnly
  endDate: DateOnly
  resourceId: string
}

export interface Preferences {
  myViews?: { activeId: string; items: MyView[] }
  alertStart?: 'unresolved' | 'all' | 'assigned-to-me'
  version: number
  locale: Locale
  theme: 'light' | 'dark' | 'system'
  timeZone: string
  dateFormat: 'yyyy-MM-dd' | 'dd/MM/yyyy' | 'MM/dd/yyyy'
  timeFormat: 'HH:mm' | 'h:mm a'
  numberFormat: Locale
  progressFractionDigits?: 0 | 1 | 2
  progressRounding?: 'round' | 'truncate'
  density: 'compact' | 'standard'
  weekStartsOn: 0 | 1
  processSort?: 'hierarchy' | 'startDate' | 'endDate'
  ganttOpening?: 'today' | 'start' | 'previous'
  columns: Record<string, string[]>
  summaryMetrics: string[]
  summaryAlerts: string[]
  capacityProjectId?: string
  capacityChart?: 'effort' | 'ratio'
  capacityAxis?: 'resource' | 'shared'
  summaryLayout?: {
    sections: string[]
    orderFields: string[]
    inquiryFields: string[]
    processDepth: number
  }
  views: SavedView[]
  processMode?: 'list' | 'horizontal' | 'vertical' | 'gantt'
  timeline?: TimelineDisplaySettings
  // Column widths (px) the user changed by dragging, keyed by table and column.
  tableColumnWidths?: Record<string, Record<string, number>>
}
export interface TimelineDisplaySettings {
  labelWidth: number
  columns: string[]
}
export interface ProcessHierarchy {
  // One-based visible level count. No limit means expand all by default.
  levels?: number
  collapsedIds: string[]
}
export interface SavedView {
  id: string
  name: string
  resource: ResourceName
  filters: ListFilters
  columns: string[]
  mode: string
  groupBy?: string
  aggregate?: 'none' | 'effort' | 'progress' | 'count'
  expandedIds?: string[]
  hierarchy?: ProcessHierarchy
  columnWidths?: Record<string, number>
  sorts?: { field: string; direction: 'asc' | 'desc' }[]
  timeline?: TimelineDisplaySettings
}
export interface ProblemDetails {
  type: string
  title: string
  status: number
  code: string
  detail?: string
  errors?: Record<string, string[]>
  correlationId: string
}
export interface SchedulePreviewInput {
  projectId: string
  baseVersion: number
  edits: ScheduleEdit[]
  reason: string
  cascade?: boolean
  includeChildren?: boolean
  skipHolidays?: boolean
  /** Signed working-day displacement for relative moves only. */
  workingDays?: number
  dependencies?: {
    processId: string
    predecessorId: string
    type: 'FS' | 'SS' | 'FF' | 'SF'
    lag: number
  }[]
  excludeFixed?: boolean
  aggregateParent?: boolean
  patches?: {
    processId: string
    changes: Partial<
      Pick<
        Process,
        | 'status'
        | 'assigneeIds'
        | 'resourceIds'
        | 'responsibleId'
        | 'barColor'
        | 'attributes'
        | 'dueDate'
      >
    >
  }[]
}
export interface SubmitChangeInput {
  previewId: string
  reason: string
  idempotencyKey: string
}
export interface DecideChangeInput {
  changeId: string
  version: number
  decision: 'approve' | 'return'
  reason: string
  /** Project revision shown to the approver for unrelated schedule changes. */
  confirmedProjectVersion?: number
  idempotencyKey?: string
}
export interface GenerationInput {
  projectId: string
  baseVersion: number
  templateId?: string
  startDate?: DateOnly | null
  policy?: 'preserve-manual' | 'replace-generated'
  effortMultiplier?: number
  templateVersion?: number
  orderNumber?: string
  productionNumber?: string
  typeCode?: string
  conditions?: Record<string, AttributeValue>
}
export interface RestoreInput {
  projectId: string
  baseVersion: number
  versionId: string
  scope: 'all' | 'processes' | 'wbs'
  reason: string
}
export interface ImportInput {
  projectId: string
  name: string
  format: string
  rows: Record<string, AttributeValue>[]
  idempotencyKey: string
}
export interface ProcessExportLayout {
  columns: { key: string; label: string }[]
  expandedIds: string[]
  hierarchy?: ProcessHierarchy
  groupBy: string
}
export interface ExportInput {
  projectId: string
  name: string
  format: string
  content: string
  fileName: string
  mediaType: string
  idempotencyKey: string
  contentEncoding?: 'utf8' | 'base64'
  rowCount?: number
  conditions?: ListFilters
  exportColumns?: string[]
  exportScope?: 'template' | 'columns' | 'view'
  exportView?: ProcessExportLayout
  locale?: Locale
  calculatedAt?: string
}
export interface AttachmentInput {
  projectId: string
  processId?: string
  name: string
  content: string
  fileName: string
  mediaType: string
  contentEncoding: 'base64'
  idempotencyKey: string
  externalUrl?: string
  documentId?: string
  category?: string
  documentVersion?: string
  issuedAt?: DateOnly | null
  issueInfo?: string
}
export interface DuplicateProcessInput {
  processId: string
  version: number
  includeChildren: boolean
  name: string
  targetProjectId?: string
  baseDate?: DateOnly
  copyDependencies?: boolean
  copyResources?: boolean
  copyDocuments?: boolean
  copyComments?: boolean
  copyActuals?: boolean
  orderNumber?: string
  productionNumber?: string
}
export interface OperationReceipt {
  status: 'not-found' | 'accepted' | 'unknown'
  result: Change | Job | Version | null
}
export interface DelegatePeriod {
  userId: string
  from: DateOnly
  through: DateOnly
}
export interface MyApprovalRule {
  id: string
  version: number
  names: LocalizedName
  targetNames: LocalizedName
  delegate: DelegatePeriod | null
  locked: 'admin-only' | 'draft' | 'unavailable' | null
}
export interface MyApprovalDelegations {
  rules: MyApprovalRule[]
  candidates: { id: string; names: LocalizedName }[]
}
export interface MasterTrial {
  id: string
  masterId: string
  version: number
  values: Record<string, AttributeValue>
  errors: Record<string, string[]>
  results: Record<string, AttributeValue>
}
export interface MasterPublicationInput {
  masterId: string
  version: number
  trialId: string
  reason: string
  idempotencyKey: string
}
export interface SummaryMetric {
  id: string
  names: LocalizedName
  value: number | null
  unit: string | null
  /** Number of leaf processes excluded from the value because effort is unset. */
  missingCount?: number
}
export interface ProjectSummary {
  delayResolution?: 'auto-resolve' | 'manual-resolve'
  project: Project
  metrics: SummaryMetric[]
  calculatedAt: string
}
export interface ProjectMetadata {
  showCompletedProjects?: boolean
  projectProgress?: 'processes' | 'manual'
  fields: FieldDefinition[]
  // Published custom attributes whose target is the project.
  attributes?: FieldDefinition[]
  statuses: { code: Project['status']; names: LocalizedName }[]
  assignees: { id: string; name: string; names?: LocalizedName }[]
  calendars: { id: string; names: LocalizedName }[]
  defaults: Partial<CreateInput<'projects'>>
  canCreate: boolean
  canEdit: boolean
}
export interface FinalizeVersionInput {
  confirmedPlanErrors?: string[]
  projectId: string
  sourceVersionId: string
  version: number
  baseVersion: number
  name: string
  tags: string[]
  description: string
  baseline: boolean
  idempotencyKey: string
  processIds?: string[]
  orderNumber?: string
}
export interface CapacityRow {
  // Carry the published rule through weekly, cross-project and resource rollups.
  strictDemand?: boolean
  /** Known effort in this bucket, with any missing allocations flagged separately. */
  contributions?: {
    processId: string
    demand: number | null
    incomplete: boolean
  }[]
  resourceId: string
  date: DateOnly
  capacity: number | null
  demand: number | null
  remaining: number | null
  processIds: string[]
  unit: string
}
export interface CapacityResult {
  items: CapacityRow[]
  calculatedAt: string
  policy?: {
    warningThreshold: number
    overloadThreshold: number
    weekStartsOn?: 0 | 1
  }
}
export interface SearchTarget {
  resource: 'projects' | 'processes' | 'jobs' | 'resources'
  id: string
}
export interface WorkspaceSearchInput {
  keyword: string
  recent?: SearchTarget[]
  limit?: number
}
export interface WorkspaceSearchItem extends SearchTarget {
  names: LocalizedName
  code: string
  project?: Pick<Project, 'id' | 'code' | 'names'>
  match?: {
    field: 'customer' | 'orderNumber' | 'productionNumber'
    value: string
  }
}
export interface WorkspaceSearchGroup {
  kind: SearchTarget['resource'] | 'recent'
  total: number
  items: WorkspaceSearchItem[]
}
export interface WorkspaceApi {
  searchWorkspace(
    input: WorkspaceSearchInput,
    signal?: AbortSignal,
  ): Promise<WorkspaceSearchGroup[]>
  list<K extends ResourceName>(
    resource: K,
    filters?: ListFilters,
    signal?: AbortSignal,
  ): Promise<Collection<ResourceMap[K]>>
  get<K extends ResourceName>(
    resource: K,
    id: string,
    signal?: AbortSignal,
  ): Promise<ResourceMap[K]>
  create<K extends ResourceName>(
    resource: K,
    input: CreateInput<K>,
  ): Promise<ResourceMap[K]>
  update<K extends ResourceName>(
    resource: K,
    id: string,
    input: UpdateInput<K>,
  ): Promise<ResourceMap[K]>
  getDeletionImpact(
    resource: 'projects' | 'wbs',
    id: string,
    signal?: AbortSignal,
  ): Promise<import('./deletionImpact').DeletionImpact>
  delete<K extends ResourceName>(
    resource: K,
    id: string,
    version: number,
  ): Promise<ResourceMap[K]>
  restore<K extends ResourceName>(
    resource: K,
    id: string,
    version: number,
  ): Promise<ResourceMap[K]>
  previewChange(input: SchedulePreviewInput): Promise<Change>
  previewWbsChange(input: {
    projectId: string
    baseVersion: number
    wbsId: string
    version: number
    startDate: DateOnly | null
    endDate: DateOnly | null
    reason: string
    patches?: Partial<
      Omit<
        Wbs,
        | 'id'
        | 'version'
        | 'updatedAt'
        | 'deletedAt'
        | 'projectId'
        | 'startDate'
        | 'endDate'
      >
    >
  }): Promise<Change>
  submitChange(input: SubmitChangeInput): Promise<Change>
  decideChange(input: DecideChangeInput): Promise<Change>
  trialGeneration(input: GenerationInput): Promise<Change>
  applyGeneration(input: SubmitChangeInput): Promise<Change>
  previewRestore(input: RestoreInput): Promise<Change>
  inspectPlan(
    projectId: string,
    sourceVersionId?: string,
    signal?: AbortSignal,
  ): Promise<import('./planInspection').PlanInspection>
  finalizeVersion(input: FinalizeVersionInput): Promise<Version>
  compareVersions(
    projectId: string,
    leftId: string,
    rightId: string,
  ): Promise<ChangeDiff[]>
  updateAlertResponses(input: AlertResponseInput): Promise<Alert[]>
  transitionAlert(
    id: string,
    version: number,
    status: Alert['status'],
  ): Promise<Alert>
  createImport(input: ImportInput): Promise<Job>
  commitImport(id: string, version: number): Promise<Job>
  createExport(input: ExportInput): Promise<Job>
  retryJob(
    id: string,
    version: number,
    idempotencyKey: string,
    rows?: Record<string, AttributeValue>[],
  ): Promise<Job>
  downloadJob(id: string): Promise<{
    content: string
    fileName: string
    mediaType: string
    contentEncoding?: 'utf8' | 'base64'
  }>
  runIntegration(id: string, version: number, trial: boolean): Promise<Job>
  testConnection(
    id: string,
    version: number,
  ): Promise<{ success: boolean; errors: string[] }>
  testMapping(
    id: string,
    version: number,
    values: Record<string, AttributeValue>,
  ): Promise<{
    values: Record<string, AttributeValue>
    errors: Record<string, string[]>
  }>
  saveIntegrationSecret(
    id: string,
    version: number,
    secret: string,
  ): Promise<Integration>
  trialMaster(
    id: string,
    version: number,
    values: Record<string, AttributeValue>,
  ): Promise<MasterTrial>
  getMyApprovalDelegations(signal?: AbortSignal): Promise<MyApprovalDelegations>
  setMyApprovalDelegate(input: {
    policyId: string
    version: number
    delegate: DelegatePeriod | null
  }): Promise<{ id: string; version: number }>
  requestMasterPublication(input: MasterPublicationInput): Promise<Change>
  uploadAttachment(input: AttachmentInput): Promise<Job>
  setAttachmentScan(
    id: string,
    version: number,
    status: Job['scanStatus'],
  ): Promise<Job>
  resendNotification(id: string, version: number): Promise<Alert>
  duplicateProcess(input: DuplicateProcessInput): Promise<Process>
  getOperationReceipt(idempotencyKey: string): Promise<OperationReceipt>
  getProjectSummary(
    projectId: string,
    signal?: AbortSignal,
  ): Promise<ProjectSummary>
  getProcessMetadata(projectId: string): Promise<ProcessMetadata>
  saveResourceHierarchy(input: ResourceHierarchy): Promise<ResourceHierarchy>
  getMasterDefinitions(): Promise<MasterDefinition[]>
  getWbsMetadata(projectId: string): Promise<WbsMetadata>
  getIntegrationDefinition(): Promise<IntegrationDefinition>
  getProjectCapacity?(
    projectIds: readonly string[],
    period: { startDate: string; endDate: string },
    signal?: AbortSignal,
  ): Promise<CapacityResult>
  getCapacity(
    projectId: string,
    filters?: ListFilters,
    signal?: AbortSignal,
  ): Promise<CapacityResult>
  getPreferences(signal?: AbortSignal): Promise<Preferences>
  getProjectMetadata(projectId?: string): Promise<ProjectMetadata>
  getGenerationRules(
    projectId: string,
    templateId: string,
  ): Promise<{ baseDateRequired: boolean; overwritePolicyRequired: boolean }>
  getProcessHistory(processId: string): Promise<ProcessHistory[]>
  previewActualRelease(input: {
    projectId: string
    processId: string
    version: number
    baseVersion: number
    reason: string
    exceptionCode?: string
  }): Promise<Change>
  getPlanDraftPolicy(projectId: string): Promise<PlanDraftPolicy>
  listPlanDrafts(projectId: string): Promise<PlanDraft[]>
  createPlanDraft(input: {
    projectId: string
    baseVersion: number
    name: string
    description: string
  }): Promise<PlanDraft>
  updatePlanDraft(input: {
    draftId: string
    version: number
    name?: string
    description?: string
    processes?: Process[]
  }): Promise<PlanDraft>
  sharePlanDraft(input: {
    draftId: string
    version: number
    userIds: string[]
    reason: string
  }): Promise<PlanDraft>
  promotePlanDraft(input: {
    draftId: string
    version: number
    reason: string
    idempotencyKey: string
  }): Promise<Change>
  savePreferences(input: Preferences): Promise<Preferences>
  getProcessIcons(signal?: AbortSignal): Promise<ProcessIconCatalog>
  saveProcessIcons(input: ProcessIconSettings): Promise<ProcessIconCatalog>
  getTerminology(signal?: AbortSignal): Promise<Terminology>
  saveTerminology(input: Terminology): Promise<Terminology>
  getSettingsHistory(
    signal?: AbortSignal,
  ): Promise<import('./settingsHistory').SettingEvent[]>
  getSession(signal?: AbortSignal): Promise<Session>
  signIn(): Promise<Session>
  signOut(): Promise<void>
}
