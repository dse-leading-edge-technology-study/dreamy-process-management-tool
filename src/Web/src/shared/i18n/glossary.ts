/**
 * Term table for UI messages (Issue #10). Message files must use the
 * preferred term and never the words listed in `avoid`; the glossary test
 * enforces this for every registered namespace. Keep this table in sync with
 * the glossary in docs/specifications/process-management/common.md.
 */
export type GlossaryEntry = {
  id: string
  ja: string
  en: string
  description: string
  avoid: { ja: (string | RegExp)[]; en: (string | RegExp)[] }
}

export const glossary: readonly GlossaryEntry[] = [
  {
    id: 'project',
    ja: '{{project}}',
    en: '{{Project}}',
    description:
      'Work unit name set by administrators for the whole company. Defaults to 案件 / Project; use the placeholder instead of a literal word.',
    avoid: { ja: ['案件', 'プロジェクト'], en: [/\bprojects?\b/i] },
  },
  {
    id: 'projectNumber',
    ja: '{{project}}番号',
    en: '{{Project}} number',
    description: 'Business number of the work unit; follows the project term.',
    avoid: { ja: ['案件コード'], en: [] },
  },
  {
    id: 'projectId',
    ja: '{{project}} ID',
    en: '{{Project}} ID',
    description:
      'System-assigned, read-only identifier of the work unit; distinct from its number.',
    avoid: { ja: [], en: [] },
  },
  {
    id: 'process',
    ja: '工程',
    en: 'Process',
    description: 'Scheduled unit of work inside a project.',
    avoid: { ja: [], en: [] },
  },
  {
    id: 'task',
    ja: 'タスク',
    en: 'Task',
    description: 'WBS item before it is detailed into processes.',
    avoid: { ja: [], en: [] },
  },
  {
    id: 'order',
    ja: '受注',
    en: 'Order',
    description: 'Customer order that a project or version is linked to.',
    avoid: { ja: [], en: [] },
  },
  {
    id: 'version',
    ja: '版',
    en: 'Version',
    description: 'Saved snapshot of a plan.',
    avoid: { ja: ['バージョン'], en: [] },
  },
  {
    id: 'baseline',
    ja: '基準版',
    en: 'Baseline',
    description: 'Version used as the reference for comparisons.',
    avoid: { ja: ['ベースライン', '基準計画'], en: [] },
  },
  {
    id: 'scale',
    ja: '表示単位',
    en: 'Scale',
    description: 'Day, week or month unit of a timeline.',
    avoid: { ja: ['尺度', '粒度'], en: [] },
  },
  {
    id: 'milestone',
    ja: 'マイルストーン',
    en: 'Milestone',
    description: 'Zero-length checkpoint shown as a point on a timeline.',
    avoid: { ja: ['節目'], en: [] },
  },
]
