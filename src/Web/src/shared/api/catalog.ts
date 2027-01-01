import { defaultProcessTypeColor, processIconNames } from './processIcons'
import { approvalTargets } from './approvalPolicy'
import { defaultHierarchy, machine } from './resourceLevels'
import { inspectionRules } from './planInspection'
import type {
  AttributeValue,
  FieldDefinition,
  MasterDefinition,
  MasterKind,
} from './types'
import {
  defaultTerminology,
  lowerFirst,
  type Terminology,
} from '../i18n/terminology'

export const basicRoleDefinitions = [
  {
    code: 'viewer',
    names: { ja: '閲覧者', en: 'Viewer' },
    initialPermissions: ['read'],
  },
  {
    code: 'contributor',
    names: { ja: '担当者', en: 'Contributor' },
    initialPermissions: ['update-assigned-actuals', 'update-assigned-progress'],
  },
  {
    code: 'planner',
    names: { ja: '計画者', en: 'Planner' },
    initialPermissions: ['plan-schedules', 'plan-resources'],
  },
  {
    code: 'department-manager',
    names: { ja: '部門管理者', en: 'Department manager' },
    initialPermissions: ['approve-department', 'grant-department-permissions'],
  },
  {
    code: 'master-manager',
    names: { ja: 'マスタ管理者', en: 'Master manager' },
    initialPermissions: ['manage-templates', 'manage-attributes'],
  },
  {
    code: 'version-manager',
    names: { ja: '版管理者', en: 'Version manager' },
    initialPermissions: ['finalize-versions', 'restore-versions'],
  },
  {
    code: 'system-admin',
    names: { ja: 'システム管理者', en: 'System administrator' },
    initialPermissions: ['configure-system'],
  },
] satisfies NonNullable<MasterDefinition['basicRoles']>

const alertLabels: Record<string, { ja: string; en: string }> = {
  start: { ja: '開始', en: 'Start' },
  end: { ja: '終了', en: 'End' },
  'work-due': { ja: '作業期限', en: 'Work due date' },
  drawing: { ja: '図面', en: 'Drawing' },
  'short-plan': { ja: '短期計画', en: 'Short-term plan' },
  parts: { ja: '部品', en: 'Parts' },
  specification: { ja: '仕様', en: 'Specification' },
  dependency: { ja: '先行関係', en: 'Dependency' },
  overload: { ja: '負荷超過', en: 'Overload' },
  progress: { ja: '進捗', en: 'Progress' },
  milestone: { ja: '節目', en: 'Milestone' },
}

function field(
  id: string,
  ja: string,
  en: string,
  type: FieldDefinition['type'] = 'text',
  defaultValue: AttributeValue = null,
  options?: string[],
): FieldDefinition {
  return {
    id,
    names: { ja, en },
    type,
    required: false,
    editable: true,
    searchable: true,
    defaultValue,
    options: options?.map((code) => ({
      code,
      names:
        id === 'event'
          ? (alertLabels[code] ?? { ja: code, en: code })
          : { ja: code, en: code },
    })),
  }
}
const text = (
  id: string,
  ja: string,
  en: string,
  value: AttributeValue = null,
) => field(id, ja, en, 'text', value)
const number = (
  id: string,
  ja: string,
  en: string,
  value: AttributeValue = null,
) => field(id, ja, en, 'number', value)
const bool = (id: string, ja: string, en: string, value = false) =>
  field(id, ja, en, 'boolean', value)
const select = (
  id: string,
  ja: string,
  en: string,
  options: string[],
  value = options[0],
) => field(id, ja, en, 'select', value, options)
// The first option is also the safe default for settings saved before
// the option was introduced. Existing choices are never overwritten.
function policyChoice(
  id: string,
  ja: string,
  en: string,
  options: [string, string, string][],
): FieldDefinition {
  return {
    ...field(id, ja, en, 'select', options[0][0]),
    required: true,
    includeInSavedSchema: true,
    options: options.map(([code, ja, en]) => ({ code, names: { ja, en } })),
  }
}
const dates = () => [
  field('validFrom', '有効開始', 'Valid from', 'date'),
  field('validTo', '有効終了', 'Valid to', 'date'),
]
function definition(
  kind: MasterKind,
  ja: string,
  en: string,
  fields: FieldDefinition[],
): MasterDefinition {
  return {
    kind,
    names: { ja, en },
    fields,
    defaults: Object.fromEntries(
      fields.map((item) => [item.id, item.defaultValue]),
    ),
  }
}
export function masterDefinitions(
  terms: Terminology = defaultTerminology,
): MasterDefinition[] {
  const definitions: MasterDefinition[] = [
    definition('process-type', '工程種別', 'Process types', [
      number('order', '並び順', 'Order', 0),
      number('maxDepth', '階層上限', 'Maximum depth', 10),
      select('dateMode', '日付形式', 'Date mode', ['date', 'datetime']),
      select('dayMode', '期間計算', 'Day calculation', ['working', 'calendar']),
      select('holidayAdjustment', '休日補正', 'Holiday adjustment', [
        'forward',
        'backward',
        'none',
      ]),
      select('parentSchedule', '親日程', 'Parent schedule', [
        'aggregate',
        'fixed',
      ]),
      text('color', '色', 'Color', defaultProcessTypeColor),
      {
        ...field('icon', 'アイコン', 'Icon', 'select', 'square'),
        required: true,
        options: Object.entries(processIconNames).map(([code, names]) => ({
          code,
          names,
        })),
      },
    ]),
    // The attribute definition itself is edited in the dedicated attribute
    // definition section, so the generic settings only keep the validity
    // period (#94).
    definition('attribute', '属性定義', 'Attributes', [...dates()]),
    definition('template', 'テンプレート', 'Templates', [
      text('templateId', 'テンプレートID', 'Template ID'),
      number('publicVersion', '公開版', 'Published version', 1),
      text('condition', '適合条件', 'Matching condition'),
      number('baseEffort', '基準工数', 'Base effort', 16),
      number('duration', '期間', 'Duration', 3),
      ...dates(),
    ]),
    definition('generation-structure', '生成構造', 'Generation structure', [
      select('relationship', '関連方式', 'Relationship', [
        'one-to-one',
        'one-to-many',
        'many-to-one',
        'many-to-many',
      ]),
      text('condition', '分岐条件', 'Branch condition'),
      number('repeatCount', '繰返し数', 'Repeat count', 1),
      number('maxDepth', '階層上限', 'Maximum depth', 10),
      text('machineType', '機種', 'Machine type'),
      bool('generateChildren', '子工程生成', 'Generate children', true),
    ]),
    definition('formula', '生成ルール', 'Generation rules', [
      select('ruleType', 'ルール種別', 'Rule type', [
        'schedule',
        'effort',
        'attribute',
        'children',
        'branch',
        'code',
        'resource',
      ]),
      text('expression', '式', 'Expression'),
      text('inputField', '入力項目', 'Input field'),
      text('coefficientId', '係数', 'Coefficient'),
      number('baseEffort', '基準工数', 'Base effort', 16),
      number('multiplier', '倍率', 'Multiplier', 1),
    ]),
    definition('coefficient', '係数', 'Coefficients', [
      number('baseEffort', '元工数', 'Base effort'),
      number('quantity', '台数', 'Quantity', 1),
      number('machineLength', '機長', 'Machine length'),
      number('difficulty', '難易度', 'Difficulty', 1),
      number('proficiency', '習熟', 'Proficiency', 1),
      text('machineType', '機種', 'Machine type'),
      text('factory', '工場', 'Factory'),
      text('productionType', '生産区分', 'Production type'),
      text('expression', '計算式', 'Expression'),
    ]),
    definition('allocation', '工数配分', 'Effort allocation', [
      select('method', '配分方式', 'Allocation method', [
        'equal',
        'fixed',
        'ratio',
        'capacity',
        'duration',
        'quantity',
        'manual',
      ]),
      number('rounding', '丸め単位', 'Rounding unit', 0.1),
      select('residualTarget', '残差割当先', 'Residual target', [
        'last',
        'first',
      ]),
      text('unit', '単位', 'Unit', 'h'),
    ]),
    definition('simulation', '試算設定', 'Simulation', [
      number('expectedCount', '期待件数', 'Expected count'),
      number('expectedEffort', '期待工数', 'Expected effort'),
      number('expectedDepth', '期待階層', 'Expected depth'),
      text('testInput', '試験入力', 'Test input'),
      bool(
        'rejectErrors',
        'エラー時公開拒否',
        'Reject publication on errors',
        true,
      ),
    ]),
    definition('resource', '資源', 'Resources', [
      {
        ...field(
          'resourceType',
          '資源種別',
          'Resource type',
          'select',
          'organization',
        ),
        required: true,
        options: [...defaultHierarchy.levels, machine],
      },
      text('parentId', '所属', 'Parent'),
      text('unit', '単位', 'Unit', 'h'),
      number('capacity', '有効工数', 'Capacity'),
      number('utilization', '稼働率', 'Utilization'),
      number('parallelism', '並列数', 'Parallelism'),
      text('startTime', '開始', 'Start time'),
      text('endTime', '終了', 'End time'),
      number('breakMinutes', '休憩', 'Break minutes'),
      ...dates(),
    ]),
    definition('calendar', 'カレンダー', 'Calendars', [
      field('date', '対象日', 'Date', 'date'),
      field('resourceId', '資源', 'Resource', 'select'),
      bool('working', '稼働', 'Working', true),
      text('startTime', '開始', 'Start time'),
      text('endTime', '終了', 'End time'),
      number('breakMinutes', '休憩', 'Break minutes'),
      number('capacity', '有効工数', 'Capacity'),
      number('overtime', '残業', 'Overtime'),
      number('downtime', '停止時間', 'Downtime'),
      policyChoice(
        'shiftUnit',
        '休日をスキップするときの移動日数',
        'Day shifts when skipping holidays',
        [
          ['working', '稼働日で数える', 'Count working days'],
          ['calendar', '暦の日数で数える', 'Count calendar days'],
        ],
      ),
      policyChoice(
        'shiftDuration',
        '休日をスキップするときの作業日数',
        'Duration when skipping holidays',
        [
          [
            'preserve-duration',
            '元の稼働日数を保つ',
            'Preserve working duration',
          ],
          [
            'adjust',
            '開始日と完了日を個別に調整',
            'Adjust start and end separately',
          ],
        ],
      ),
      text('reason', '停止理由', 'Downtime reason'),
      bool('leave', '休暇', 'Leave'),
      text('notes', '備考', 'Notes'),
    ]),
    definition('capacity-policy', '負荷方針', 'Capacity policy', [
      policyChoice(
        'allocationMove',
        '日程移動時の資源割当期間',
        'Allocation dates on rescheduling',
        [
          ['move', '工程と一緒に動かす', 'Move with the process'],
          [
            'keep',
            '日付を維持して注意を表示',
            'Keep original dates and show a warning',
          ],
        ],
      ),
      select('allocation', '按分', 'Allocation', [
        'working-equal',
        'calendar-equal',
      ]),
      text('unit', '単位', 'Unit', 'h'),
      number('warningThreshold', '超過閾値', 'Overload threshold'),
      bool('combineUnits', '異単位合算', 'Combine units'),
      policyChoice(
        'capacityScope',
        '負荷に含める工程',
        'Processes included in demand',
        [
          ['leaves', '末端工程のみ', 'Leaf processes only'],
          [
            'unassigned',
            '下位工程に割当がない親も含める',
            'Include parents without assigned descendants',
          ],
          ['all', 'すべての工程', 'All processes'],
        ],
      ),
      policyChoice(
        'missingDemand',
        '未入力工数の扱い',
        'Missing effort in demand',
        [
          [
            'partial',
            '入力済みの分を集計し、未入力を表示',
            'Show known demand and flag omissions',
          ],
          ['unknown-total', '合計を不明にする', 'Mark the total as unknown'],
        ],
      ),
    ]),
    definition('progress-policy', '進捗方針', 'Progress policy', [
      select('weight', '重み', 'Weight', ['planned-effort', 'equal', 'manual']),
      select('missing', '未入力', 'Missing values', [
        'unknown',
        'zero',
        'exclude',
      ]),
      number('rounding', '丸め単位', 'Rounding'),
      policyChoice(
        'projectProgress',
        terms.ja.project + 'の進捗',
        terms.en.project + ' progress',
        [
          ['processes', '工程から集計', 'Calculate from processes'],
          ['manual', '手入力', 'Manual entry'],
        ],
      ),
      select('wbsProgress', 'WBS進捗', 'WBS progress', ['same', 'separate']),
      select('numbering', '番号', 'Numbering', ['preserve', 'renumber']),
      policyChoice(
        'duplicateCode',
        '工程番号の重複',
        'Duplicate process codes',
        [
          [
            'same-project',
            '同じ' + terms.ja.project + '内で禁止',
            'Prevent within each ' + lowerFirst(terms.en.project),
          ],
          [
            'all-projects',
            'すべての' + terms.ja.project + 'で禁止',
            'Prevent across all ' + lowerFirst(terms.en.projects),
          ],
          ['warn-duplicate', '注意を表示', 'Show a warning'],
        ],
      ),
      policyChoice('blankCode', '工程番号が空欄のとき', 'Empty process code', [
        ['auto-code', '自動で採番', 'Assign automatically'],
        ['require-code', '入力を必須にする', 'Require a code'],
        ['allow-blank', '空欄を許可', 'Allow an empty code'],
      ]),
      policyChoice(
        'progressSync',
        '状態と進捗が一致しないとき',
        'Status and progress mismatch',
        [
          ['sync-status', '自動でそろえる', 'Keep in sync'],
          ['warn-status', '注意を表示', 'Show a warning'],
          ['keep-status', '入力のまま保存', 'Keep as entered'],
        ],
      ),
      policyChoice(
        'completionDate',
        '完了時の実績完了日',
        'Actual end date on completion',
        [
          ['require-end', '入力を必須にする', 'Require a date'],
          ['recommend-end', '未入力時に注意を表示', 'Warn when missing'],
        ],
      ),
    ]),
    definition('alert-rule', '警告ルール', 'Alert rules', [
      select('event', '種別', 'Event', [
        'start',
        'end',
        'work-due',
        'drawing',
        'short-plan',
        'parts',
        'specification',
        'dependency',
        'overload',
        'progress',
        'milestone',
      ]),
      text('condition', '条件', 'Condition'),
      policyChoice(
        'delayResolution',
        '遅れが解消した警告',
        'When a delay clears',
        [
          ['auto-resolve', '自動で対応完了にする', 'Resolve automatically'],
          [
            'manual-resolve',
            '担当者が閉じるまで残す',
            'Keep open until closed manually',
          ],
        ],
      ),
      text('target', '対象', 'Target'),
      number('threshold', '閾値', 'Threshold'),
      bool('enabled', '有効', 'Enabled', true),
    ]),
    definition('notifications', '通知設定', 'Notifications', [
      select('channel', 'チャネル', 'Channel', [
        'screen',
        'email',
        'teams',
        'webhook',
      ]),
      text('recipientId', '宛先', 'Recipient'),
      text('timing', '通知時期', 'Timing'),
      number('timeoutSeconds', 'タイムアウト秒', 'Timeout seconds', 30),
      number('retryCount', '再送回数', 'Retry count', 3),
      text('retryMinutes', '再送間隔分', 'Retry intervals', '1,5,15'),
      bool('suppressResolved', '解消済み抑止', 'Suppress resolved', true),
    ]),
    definition('presentation', '表示設定', 'Presentation', [
      {
        ...number(
          'riskDelayDays',
          `${terms.ja.project}を要確認とする遅れ日数`,
          `Days late to flag ${lowerFirst(terms.en.projects)}`,
          1,
        ),
        required: true,
        minimum: 1,
        precision: 0,
        includeInSavedSchema: true,
      },
      {
        ...bool(
          'riskOpenAlerts',
          `未確認の警告がある${terms.ja.project}を要確認とする`,
          `Flag ${lowerFirst(terms.en.projects)} with open alerts`,
          true,
        ),
        required: true,
        includeInSavedSchema: true,
      },
      {
        ...bool(
          'showCompletedProjects',
          `完了した${terms.ja.project}を初めから表示する`,
          `Show completed ${lowerFirst(terms.en.projects)} by default`,
        ),
        required: true,
        includeInSavedSchema: true,
      },
      text('state', '状態', 'State'),
      text('nextState', '遷移先', 'Next state'),
      text('icon', 'アイコン', 'Icon'),
      text('color', '色', 'Color'),
      text('condition', '色条件', 'Color condition'),
      bool('warningPriority', '警告優先', 'Warning priority', true),
    ]),
    definition('dictionary', '辞書', 'Dictionary', [
      text('code', 'コード', 'Code'),
      text('nameJa', '日本語名', 'Japanese name'),
      text('nameEn', '英語名', 'English name'),
      select('normalization', '検索正規化', 'Search normalization', [
        'NFKC',
        'NFC',
        'none',
      ]),
      bool('translateFreeText', '自由記述翻訳', 'Translate free text'),
    ]),
    definition('role', 'ロール', 'Roles', [
      text('roleCode', 'ロールコード', 'Role code'),
      bool('canRead', '閲覧', 'Read', true),
      bool('canEdit', '編集', 'Edit'),
      bool('canPlan', '計画', 'Plan'),
      bool('canApprove', '承認', 'Approve'),
      bool('canManageMasters', 'マスタ管理', 'Manage masters'),
    ]),
    definition('scope', 'データ範囲', 'Data scope', [
      text('department', '部署', 'Department'),
      text('factory', '工場', 'Factory'),
      text('orderNumber', '受注番号', 'Order number'),
      text('productionNumber', '生産番号', 'Production number'),
      text('productionType', '生産区分', 'Production type'),
      text('typeId', '種別', 'Type'),
      text('assigneeId', '担当', 'Assignee'),
      text('responsibleId', '責任者', 'Responsible'),
      text('projectId', terms.ja.project, terms.en.project),
      bool('explicitSharing', '明示共有', 'Explicit sharing', true),
    ]),
    definition('master-permissions', 'マスタ権限', 'Master permissions', [
      text('roleId', 'ロール', 'Role'),
      text('kind', '設定種別', 'Setting kind'),
      bool('canRead', '参照', 'Read'),
      bool('canEdit', '編集', 'Edit'),
      bool('canPublish', '公開', 'Publish'),
    ]),
    definition('approval', '承認方針', 'Approval policy', [
      {
        ...field('target', '承認対象', 'Approval target', 'select', 'all'),
        options: Object.entries(approvalTargets).map(([code, names]) => ({
          code,
          names,
        })),
      },
      field('approverId', '承認者', 'Approver', 'select'),
      field('delegateId', '代理', 'Delegate', 'select'),
      field('delegateFrom', '代理開始日', 'Delegate from', 'date'),
      field('delegateTo', '代理終了日', 'Delegate through', 'date'),
      policyChoice(
        'delegateAccess',
        '代理を指定できる人',
        'Who can assign a delegate',
        [
          ['principal-admin', '本人と管理者', 'Approver and administrators'],
          ['admin-only', '管理者だけ', 'Administrators only'],
        ],
      ),
      bool('allowReturn', '差戻し可', 'Allow return', true),
      bool(
        'actualReleaseApproval',
        '実績解除承認',
        'Actual release approval',
        true,
      ),
      policyChoice(
        'scheduleConflict',
        '申請外の工程が変わったとき',
        'Other processes changed after submission',
        [
          ['allow-approval', 'そのまま承認可能', 'Allow approval'],
          ['confirm-again', '注意を表示して再確認', 'Warn and confirm again'],
          ['stop-approval', '承認を止める', 'Block approval'],
        ],
      ),
      bool('reasonRequired', '理由必須', 'Reason required', true),
    ]),
    definition('version-policy', '版方針', 'Version policy', [
      select('unit', '確定単位', 'Snapshot unit', [
        'project',
        'process',
        'order',
      ]),
      {
        ...number(
          'auditRetentionYears',
          '監査履歴の保持年数',
          'Audit history retention (years)',
          10,
        ),
        required: true,
        includeInSavedSchema: true,
        minimum: 1,
        maximum: 9999,
        precision: 0,
      },
      {
        includeInSavedSchema: true,
        ...bool(
          'auditMasterManagers',
          'マスタ管理者に監査履歴の閲覧を許可',
          'Allow master managers to view audit history',
          true,
        ),
      },
      text('restoreRole', '復元ロール', 'Restore role'),
      number('restoreDays', '復元期間日', 'Restore period days'),
      bool('reasonRequired', '理由必須', 'Reason required', true),
      number('intervalDays', '保存間隔（日）', 'Snapshot interval (days)', 1),
      number(
        'intervalChanges',
        '保存間隔（件数、指定時は日数より優先）',
        'Snapshot interval (changes, overrides days)',
      ),
      bool(
        'publishEdits',
        '通常の編集も版一覧に表示',
        'List ordinary edits as versions',
      ),
      bool('shareDraft', '日程案共有', 'Share schedule draft'),
      bool('promoteDraft', '日程案昇格', 'Promote draft'),
    ]),
    definition('mapping', '連携マッピング', 'Integration mapping', [
      text('integrationId', '連携ID', 'Integration ID'),
      number('mappingVersion', 'マッピング版', 'Mapping version', 1),
      text('source', '入力項目', 'Source'),
      text('target', '工程属性', 'Target'),
      select('type', '変換型', 'Conversion type', [
        'text',
        'number',
        'date',
        'boolean',
      ]),
      text('expression', '変換式', 'Transformation'),
      text('defaultValue', '既定値', 'Default value'),
    ]),
  ]
  const additional: Partial<Record<MasterKind, FieldDefinition[]>> = {
    template: [
      bool('baseDateRequired', '基準日必須', 'Base date required', true),
      bool(
        'overwritePolicyRequired',
        '再生成時の上書き方針必須',
        'Overwrite choice required for regeneration',
        true,
      ),
      select('baseDateSource', '基準日の取得元', 'Base date source', [
        'requested',
        'project-start',
      ]),
      select(
        'defaultOverwritePolicy',
        '初回生成方針',
        'Initial generation policy',
        ['preserve-manual', 'replace-generated'],
      ),
      text('childDefinitions', '子工程定義', 'Child definitions'),
      text('selectionCondition', '選択条件', 'Selection condition'),
      text('branchCondition', '分岐条件', 'Branch condition'),
      text('iterationField', '繰返し項目', 'Iteration field'),
      text('createdBy', '作成者', 'Created by'),
      text('approvedBy', '承認者', 'Approved by'),
      field('publishedAt', '公開日', 'Published date', 'date'),
    ],
    'generation-structure': [
      text('childSelection', '選択子工程', 'Selected children'),
      text('quantityField', '台数項目', 'Quantity field'),
      text('sourceFields', '入力項目', 'Source fields'),
      text('targetFields', '出力項目', 'Target fields'),
    ],
    resource: [
      text('calendarId', 'カレンダー', 'Calendar'),
      text('containedResourceIds', '包含資源', 'Contained resources'),
      text('concurrentMemberships', '兼務所属', 'Concurrent memberships'),
      text('userIds', '所属利用者', 'Member users'),
    ],
    dictionary: [
      text('descriptionJa', '日本語説明', 'Japanese description'),
      text('descriptionEn', '英語説明', 'English description'),
      bool('normalizeCase', '大小文字正規化', 'Normalize case'),
      bool('normalizeWidth', '全半角正規化', 'Normalize width'),
      bool('normalizeKana', 'かな正規化', 'Normalize kana'),
      bool('normalizeAccents', 'アクセント正規化', 'Normalize accents'),
    ],
    role: [
      text('userIds', '所属利用者', 'Member users'),
      text(
        'projectIds',
        `共有${terms.ja.project}`,
        `Shared ${lowerFirst(terms.en.projects)}`,
      ),
    ],
    presentation: [
      text('viewId', 'ビューID', 'View ID'),
      text('columns', '表示列', 'Columns'),
      text('sortField', 'ソート項目', 'Sort field'),
      text('groupField', '集約項目', 'Grouping field'),
      text('typeId', '工程種別', 'Process type'),
    ],
    approval: [
      text('exceptions', '例外条件', 'Exception conditions'),
      bool(
        'returnReasonRequired',
        '差戻し理由必須',
        'Return reason required',
        true,
      ),
    ],
    'progress-policy': [
      select('zeroWeight', '重み合計ゼロ', 'Zero total weight', [
        'unset',
        'simple-average',
        'manual',
      ]),
      select('missingWeight', '一部未入力', 'Partially missing values', [
        'unset',
        'exclude',
        'zero',
      ]),
      number('roundingPrecision', '進捗小数桁', 'Progress decimal places'),
      select('roundingMode', '進捗丸め', 'Progress rounding', [
        'round',
        'floor',
        'ceil',
      ]),
      select(
        'missingEffort',
        '工数未設定の末端工程',
        'Leaf processes without effort',
        ['exclude', 'zero'],
      ),
    ],
    'version-policy': [
      ...inspectionRules.map(([id, ja, en, initial]) => ({
        ...field(
          id,
          '計画の検査・' + ja,
          'Plan check — ' + en,
          'select',
          initial,
        ),
        options: [
          { code: 'error', names: { ja: 'エラー', en: 'Error' } },
          { code: 'warning', names: { ja: '注意', en: 'Warning' } },
          { code: 'off', names: { ja: '検査しない', en: 'Off' } },
        ],
      })),
      bool(
        'allowFinalizeWithErrors',
        'エラーがあっても確認後に版の確定を許可',
        'Allow finalization after confirming errors',
        true,
      ),
      field(
        'allowDraftSharing',
        'ドラフト共有許可',
        'Allow draft sharing',
        'boolean',
      ),
      field(
        'allowDraftPromotion',
        'ドラフト昇格許可',
        'Allow draft promotion',
        'boolean',
      ),
      field(
        'draftPromotion',
        'ドラフト昇格方式',
        'Draft promotion',
        'select',
        null,
        ['approval', 'direct'],
      ),
      field(
        'draftReasonRequired',
        'ドラフト操作理由必須',
        'Draft reason required',
        'boolean',
      ),
      {
        ...select(
          'projectDeletion',
          '工程がある' + terms.ja.project + 'の削除',
          'Deleting a ' + lowerFirst(terms.en.project) + ' with processes',
          ['reject', 'cascade'],
        ),
        required: true,
        options: [
          {
            code: 'reject',
            names: { ja: '削除を断る', en: 'Prevent deletion' },
          },
          {
            code: 'cascade',
            names: {
              ja: '工程ごと削除済みにする',
              en: 'Delete together with processes',
            },
          },
        ],
      },
    ],
    allocation: [
      number('weight1', '配分重み1', 'Allocation weight 1'),
      number('weight2', '配分重み2', 'Allocation weight 2'),
      number('weight3', '配分重み3', 'Allocation weight 3'),
      number('effort1', '配分工数1', 'Allocated effort 1'),
      number('effort2', '配分工数2', 'Allocated effort 2'),
      number('effort3', '配分工数3', 'Allocated effort 3'),
      number('capacity1', '能力1', 'Capacity 1'),
      number('capacity2', '能力2', 'Capacity 2'),
      number('capacity3', '能力3', 'Capacity 3'),
      number('quantity1', '数量1', 'Quantity 1'),
      number('quantity2', '数量2', 'Quantity 2'),
      number('quantity3', '数量3', 'Quantity 3'),
    ],
    'alert-rule': [
      number('issueThresholdDays', '課題期限超過日数', 'Issue overdue days', 0),
      number(
        'milestoneThresholdDays',
        '節目遅延日数',
        'Milestone delay days',
        0,
      ),
      number('staleProgressDays', '進捗未更新日数', 'Stale progress days'),
      bool('gateWarning', '未承認ゲート警告', 'Unapproved gate warning', true),
      bool(
        'predecessorWarning',
        '未完了先行タスク警告',
        'Incomplete predecessor warning',
        true,
      ),
    ],
  }
  for (const definition of definitions) {
    definition.fields.push(...(additional[definition.kind] ?? []))
    definition.defaults = Object.fromEntries(
      definition.fields.map((item) => [item.id, item.defaultValue]),
    )
  }
  return definitions
}
