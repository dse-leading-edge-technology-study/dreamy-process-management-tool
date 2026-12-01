import type {
  Entity,
  Preferences,
  ResourceMap,
  ResourceName,
  User,
} from './types'
import { masterDefinitions } from './catalog'

export const syntheticUser: User = {
  id: 'user-local',
  name: 'Workspace User',
  email: 'workspace@example.invalid',
  initials: 'WU',
  photoUrl: null,
  roles: ['employee', 'admin', 'approver'],
  projectIds: ['project-1', 'project-2', 'project-3'],
}
export const defaultPreferences: Preferences = {
  version: 1,
  locale: 'ja',
  theme: 'system',
  timeZone: 'Asia/Tokyo',
  dateFormat: 'yyyy-MM-dd',
  timeFormat: 'HH:mm',
  numberFormat: 'ja',
  weekStartsOn: 1,
  columns: {},
  summaryMetrics: ['progress', 'planned-effort', 'alerts'],
  summaryAlerts: ['delay', 'overload'],
  views: [],
}
export const resourceNames: ResourceName[] = [
  'projects',
  'processes',
  'wbs',
  'resources',
  'alerts',
  'changes',
  'versions',
  'jobs',
  'integrations',
  'masters',
  'activities',
]
export type SeedData = { [K in ResourceName]: ResourceMap[K][] }
export function seedData(): SeedData {
  const now = '2026-11-26T00:00:00.000Z'
  const base = (id: string): Entity => ({
    id,
    version: 1,
    updatedAt: now,
    deletedAt: null,
  })
  const named = (id: string, ja: string, en: string) => ({
    ...base(id),
    name: ja,
    names: { ja, en },
    description: '',
  })
  const data: SeedData = {
    projects: [],
    processes: [],
    wbs: [],
    resources: [],
    alerts: [],
    changes: [],
    versions: [],
    jobs: [],
    integrations: [],
    masters: [],
    activities: [],
  }
  const titles = [
    ['東工場 生産ライン更新', 'East plant production line renewal'],
    ['物流ライン構築', 'Logistics line installation'],
    ['検査装置開発', 'Inspection system development'],
  ]
  titles.forEach(([ja, en], index) => {
    const n = index + 1,
      projectId = `project-${n}`
    const project: ResourceMap['projects'] = {
      ...named(projectId, ja, en),
      code: `PJ-2026-00${n}`,
      status: n === 3 ? 'inquiry' : 'active',
      customer: `Customer ${n}`,
      startDate: '2026-11-02',
      endDate: '2026-12-25',
      ownerId: syntheticUser.id,
      memberIds: [syntheticUser.id],
      progress: 35,
      calendarId: 'calendar-standard',
      tags: ['2026'],
      attributes: { quantity: n, orderNumber: `0000${n}` },
    }
    data.projects.push(project)
    const steps = [
      ['設計', 'Design'],
      ['調達', 'Procurement'],
      ['組立', 'Assembly'],
      ['試験', 'Testing'],
      ['引渡し', 'Delivery'],
    ]
    steps.forEach(([stepJa, stepEn], i) => {
      const id = `process-${n}-${i + 1}`,
        wbsId = `wbs-${n}-${i + 1}`
      data.processes.push({
        ...named(id, stepJa, stepEn),
        projectId,
        code: `${project.code}-${i + 1}`,
        parentId: i === 0 ? null : `process-${n}-1`,
        wbsId,
        order: i,
        status: i === 0 ? 'in-progress' : 'not-started',
        startDate: `2026-11-${String(2 + i * 4).padStart(2, '0')}`,
        endDate:
          i === 0
            ? '2026-11-21'
            : `2026-11-${String(5 + i * 4).padStart(2, '0')}`,
        actualStartDate: i === 0 ? '2026-11-02' : null,
        actualEndDate: null,
        fixed: i === 1,
        progress: i === 0 ? 70 : 0,
        effort: i === 0 || i === 4 ? null : 16,
        unit: 'h',
        resourceIds: i === 0 || i === 4 ? [] : [`resource-${n}`],
        assigneeIds: [syntheticUser.id],
        dependencies: i > 1 ? [`process-${n}-${i}`] : [],
        milestone: i === 4,
        calendarId: 'calendar-standard',
        attributes: { barColor: null, quantity: n },
        source: 'manual',
        generationKey: null,
        typeCode: 'WORK',
        typeId: 'WORK',
        barColor: null,
        defaultBarColor: '#3b82f6',
        responsibleId: syntheticUser.id,
        dependencyLinks: [],
      })
      data.wbs.push({
        ...named(wbsId, stepJa, stepEn),
        projectId,
        code: `${i + 1}`,
        parentId: i === 0 ? null : `wbs-${n}-1`,
        order: i,
        kind: i === 4 ? 'milestone' : 'task',
        status: i === 0 ? 'in-progress' : 'open',
        startDate: `2026-11-${String(2 + i * 4).padStart(2, '0')}`,
        endDate:
          i === 0
            ? '2026-11-21'
            : `2026-11-${String(5 + i * 4).padStart(2, '0')}`,
        progress: i === 0 ? 70 : 0,
        assigneeIds: [syntheticUser.id],
        processIds: [id],
        progressBasis: '',
        comments: [],
        effort: 16,
        remainingEffort: i === 0 ? 4.8 : 16,
        responsibleId: syntheticUser.id,
        dependencies: [],
        actualStartDate: null,
        actualEndDate: null,
        deliverables: [],
        issues: [],
        evidence: [],
        numberingPolicy: 'preserve',
        progressPolicy: 'manual',
      })
    })
    data.resources.push({
      ...named(`resource-${n}`, `作業班 ${n}`, `Team ${n}`),
      projectId,
      code: `TEAM-${n}`,
      parentId: null,
      kind: 'team',
      capacity: n === 2 ? 0 : n === 3 ? null : 8,
      unit: 'h',
      calendarId: 'calendar-standard',
    })
    data.alerts.push({
      ...base(`alert-${n}`),
      projectId,
      processId: `process-${n}-3`,
      type: n === 2 ? 'overload' : 'delay',
      severity: 'warning',
      status: 'open',
      message: '',
      names: {
        ja: n === 2 ? '能力超過' : '日程の確認',
        en: n === 2 ? 'Capacity exceeded' : 'Schedule review',
      },
      notificationStatus: n === 3 ? 'failed' : 'sent',
      condition: n === 2 ? '負荷率 > 100%' : '完了予定日 < 本日',
      recipientIds: [syntheticUser.id],
      occurredAt: `2026-11-2${n}T00:00:00.000Z`,
    })
    data.versions.push({
      ...named(`version-${n}-1`, '初期計画', 'Initial plan'),
      projectId,
      number: 1,
      baseline: true,
      tags: ['initial'],
      changeId: null,
      approvedBy: syntheticUser.id,
      snapshot: {
        project: structuredClone(project),
        processes: structuredClone(
          data.processes.filter((p) => p.projectId === projectId),
        ),
        wbs: structuredClone(data.wbs.filter((w) => w.projectId === projectId)),
      },
    })
    ;['viewed', 'edited', 'draft'].forEach((kind, j) =>
      data.activities.push({
        ...base(`activity-${n}-${j}`),
        userId: syntheticUser.id,
        projectId,
        entityId: `process-${n}-3`,
        resource: 'processes',
        kind: kind as ResourceMap['activities']['kind'],
        title: titles[index][0],
        draft: kind === 'draft' ? { name: '作業メモ' } : null,
      }),
    )
  })
  data.masters.push({
    ...named('calendar-standard', '標準カレンダー', 'Standard calendar'),
    kind: 'calendar',
    code: 'STANDARD',
    status: 'published',
    values: {},
    holidays: ['2026-11-23', '2026-12-29', '2026-12-30', '2026-12-31'],
    workingWeekdays: [1, 2, 3, 4, 5],
    unit: null,
  })
  data.masters.push({
    ...named('template-standard', '標準工程', 'Standard process template'),
    kind: 'template',
    code: 'STANDARD-PROCESS',
    status: 'published',
    values: {
      baseEffort: 16,
      duration: 3,
      policyOptions: 'preserve-manual,replace-generated',
      baseDateRequired: true,
      overwritePolicyRequired: true,
      baseDateSource: 'requested',
      defaultOverwritePolicy: 'preserve-manual',
    },
    holidays: [],
    workingWeekdays: [],
    unit: 'h',
  })
  for (const [kind, ja, en] of [
    ['attribute', '数量', 'Quantity'],
    ['coefficient', '難易度', 'Difficulty'],
    ['alert-rule', '納期警告', 'Due-date alert'],
    ['dictionary', '工程状態', 'Process status'],
    ['role', '社員', 'Employee'],
    ['approval', '日程承認', 'Schedule approval'],
  ] as const) {
    data.masters.push({
      ...named(`master-${kind}`, ja, en),
      kind,
      code: kind.toUpperCase(),
      status: 'published',
      values: { enabled: true },
      holidays: [],
      workingWeekdays: [],
      unit: kind === 'coefficient' ? 'ratio' : null,
    })
  }
  data.integrations.push({
    ...named('integration-1', '受注データ連携', 'Order data exchange'),
    code: 'ORDERS',
    method: 'file',
    frequency: 'manual',
    status: 'active',
    mappingVersion: 1,
    mapping: { orderNumber: 'code' },
    endpoint: '',
    hasSecret: false,
    lastRunAt: null,
    timeoutSeconds: 30,
    retryCount: 3,
  })
  for (const definition of masterDefinitions()) {
    const existing = data.masters.find(
      (master) => master.kind === definition.kind,
    )
    if (existing) {
      existing.schema = definition.fields
      continue
    }
    data.masters.push({
      ...named(
        `master-${definition.kind}`,
        definition.kind === 'process-type' ? '作業' : definition.names.ja,
        definition.kind === 'process-type' ? 'Work' : definition.names.en,
      ),
      kind: definition.kind,
      code:
        definition.kind === 'process-type'
          ? 'WORK'
          : definition.kind.toUpperCase(),
      status: 'published',
      values: definition.defaults,
      holidays: [],
      workingWeekdays: [],
      unit: null,
      schema: definition.fields,
    })
  }
  const attribute = data.masters.find((master) => master.kind === 'attribute')!
  attribute.definitions = [
    {
      id: 'quantity',
      names: { ja: '数量', en: 'Quantity' },
      type: 'number',
      required: false,
      editable: true,
      searchable: true,
      precision: 0,
      defaultValue: null,
    },
    {
      id: 'barColor',
      names: { ja: 'バー色', en: 'Bar color' },
      type: 'text',
      required: false,
      editable: true,
      searchable: false,
      defaultValue: null,
    },
  ]
  const template = data.masters.find(
    (master) => master.id === 'template-standard',
  )!
  template.policyOptions = ['preserve-manual', 'replace-generated']
  template.inputDefinitions = [
    {
      id: 'quantity',
      names: { ja: '台数', en: 'Quantity' },
      type: 'number',
      required: true,
      editable: true,
      searchable: true,
      precision: 0,
      defaultValue: 1,
    },
    {
      id: 'machineType',
      names: { ja: '機種', en: 'Machine type' },
      type: 'text',
      required: false,
      editable: true,
      searchable: true,
      defaultValue: null,
    },
  ]
  for (const [id, ja, en] of [
    ['orderNumber', '受注番号', 'Order number'],
    ['productionNumber', '生産番号', 'Production number'],
    ['typeCode', '種類', 'Type'],
    ['factory', '工場', 'Factory'],
    ['productionType', '生産区分', 'Production type'],
    ['costCode', '原価コード', 'Cost code'],
    ['model', '機種', 'Model'],
    ['modelType', '型式', 'Model type'],
  ]) {
    template.inputDefinitions.push({
      id,
      names: { ja, en },
      type: 'text',
      required: false,
      editable: true,
      searchable: true,
      defaultValue: null,
    })
  }
  template.inputDefinitions.push({
    id: 'length',
    names: { ja: '機長', en: 'Machine length' },
    type: 'number',
    required: false,
    editable: true,
    searchable: true,
    defaultValue: null,
  })
  template.definitions = template.inputDefinitions
  const progressPolicy = data.masters.find(
    (master) => master.kind === 'progress-policy',
  )!
  progressPolicy.values = {
    ...progressPolicy.values,
    wbsProgress: 'separate',
    zeroWeight: 'unset',
    missingWeight: 'unset',
    roundingPrecision: null,
    roundingMode: 'round',
  }
  const warnings = data.masters.find((master) => master.kind === 'alert-rule')!
  warnings.values = {
    ...warnings.values,
    issueThresholdDays: 0,
    milestoneThresholdDays: 0,
    staleProgressDays: null,
    gateWarning: true,
    predecessorWarning: true,
  }
  const versionPolicy = data.masters.find(
    (master) => master.kind === 'version-policy',
  )!
  versionPolicy.values = {
    ...versionPolicy.values,
    allowDraftSharing: true,
    allowDraftPromotion: true,
    draftPromotion: 'approval',
    draftReasonRequired: true,
  }
  const approval = data.masters.find((master) => master.kind === 'approval')!
  approval.exceptions = [
    {
      code: 'actual-release-reviewed',
      names: { ja: '実績保護の解除', en: 'Release actual protection' },
      operation: 'actual-release',
      enabled: true,
      approvalRequired: true,
      reasonRequired: true,
      roleIds: ['employee', 'admin'],
      projectIds: [],
      processTypeIds: [],
    },
    {
      code: 'fixed-release-reviewed',
      names: { ja: '固定の解除', en: 'Release fixed schedule' },
      operation: 'fixed-release',
      enabled: true,
      approvalRequired: true,
      reasonRequired: true,
      roleIds: ['employee', 'admin'],
      projectIds: [],
      processTypeIds: [],
    },
  ]
  for (const [i, status] of [
    'completed',
    'failed',
    'pending',
    'unknown',
  ].entries()) {
    data.jobs.push({
      ...base(`job-${i + 1}`),
      projectId: 'project-1',
      kind: 'export',
      status: status as ResourceMap['jobs']['status'],
      name: '案件一覧出力',
      format: 'csv',
      progress: status === 'completed' ? 100 : 0,
      rows: [],
      rowCount: status === 'completed' ? 1 : 0,
      createdAt: now,
      completedAt: status === 'completed' || status === 'failed' ? now : null,
      errors: status === 'failed' ? ['output-failed'] : [],
      content:
        status === 'completed'
          ? 'code,name\nPJ-2026-001,東工場 生産ライン更新'
          : null,
      fileName: 'project.csv',
      mediaType: 'text/csv',
      scanStatus: 'clean',
      createdBy: syntheticUser.id,
      operationId: `seed-${i}`,
      baseVersion: 1,
    })
  }
  return data
}
