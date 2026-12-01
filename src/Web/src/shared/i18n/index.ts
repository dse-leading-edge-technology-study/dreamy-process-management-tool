import i18n, { type Resource } from 'i18next'
import { initReactI18next } from 'react-i18next'

const ja = {
  close: '閉じる',
  cancel: '取消',
  confirm: '確認',
  discard: '破棄',
  keepEditing: '編集を続ける',
  discardTitle: '変更を破棄しますか？',
  discardDescription: '保存していない変更は失われます。',
  empty: '該当するデータがありません',
  error: 'データを取得できませんでした',
  retry: '再試行',
  selectAll: 'すべて選択',
  selectRow: '{{label}}を選択',
  selection: '選択',
  timeline: 'ガント',
  menu: 'メニュー',
  projects: '案件一覧',
  myWork: '自分の作業',
  alerts: '警告',
  jobs: '取込・出力',
  approvals: '承認',
  admin: '管理',
  integrations: '連携管理',
  settings: '設定',
  overview: '概要',
  summary: 'サマリー',
  wbs: 'WBS',
  processes: '工程一覧',
  gantt: 'ガント',
  generation: '工程生成',
  capacity: '負荷・能力',
  versions: '版管理',
  navigation: 'メインナビゲーション',
  projectNavigation: '案件ナビゲーション',
  projectSelectionNavigation: '案件選択ナビゲーション',
  skip: '本文へ移動',
  account: 'アカウント',
  day: '日',
  week: '週',
  month: '月',
  move: '移動',
  resize: '期間変更',
  datePreview: '仮日程',
  milestone: '節目',
  statuses: {
    active: '進行中',
    planned: '予定',
    completed: '完了',
    pending: '待機中',
    approved: '承認済',
    rejected: '差し戻し',
    warning: '警告',
    error: 'エラー',
    success: '成功',
    info: '情報',
    draft: '下書き',
    deleted: '削除済',
    running: '実行中',
    failed: '失敗',
  },
}
const en = {
  close: 'Close',
  cancel: 'Cancel',
  confirm: 'Confirm',
  discard: 'Discard',
  keepEditing: 'Keep editing',
  discardTitle: 'Discard changes?',
  discardDescription: 'Unsaved changes will be lost.',
  empty: 'No matching data',
  error: 'Unable to load data',
  retry: 'Retry',
  selectAll: 'Select all',
  selectRow: 'Select {{label}}',
  selection: 'Selection',
  timeline: 'Timeline',
  menu: 'Menu',
  projects: 'Projects',
  myWork: 'My work',
  alerts: 'Alerts',
  jobs: 'Import / Export',
  approvals: 'Approvals',
  admin: 'Administration',
  integrations: 'Integrations',
  settings: 'Settings',
  overview: 'Overview',
  summary: 'Summary',
  wbs: 'WBS',
  processes: 'Processes',
  gantt: 'Gantt',
  generation: 'Generation',
  capacity: 'Capacity',
  versions: 'Versions',
  navigation: 'Main navigation',
  projectNavigation: 'Project navigation',
  projectSelectionNavigation: 'Project selection navigation',
  skip: 'Skip to content',
  account: 'Account',
  day: 'Day',
  week: 'Week',
  month: 'Month',
  move: 'Move',
  resize: 'Resize',
  datePreview: 'Proposed',
  milestone: 'Milestone',
  statuses: {
    active: 'Active',
    planned: 'Planned',
    completed: 'Completed',
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    warning: 'Warning',
    error: 'Error',
    success: 'Success',
    info: 'Information',
    draft: 'Draft',
    deleted: 'Deleted',
    running: 'Running',
    failed: 'Failed',
  },
}
type NamespaceMessages = {
  namespace: string
  ja: Record<string, unknown>
  en?: Record<string, unknown>
}
const resources: Resource = { ja: { common: ja }, en: { common: en } }
const messageModules = import.meta.glob<
  Partial<NamespaceMessages> & { default?: NamespaceMessages }
>(['../../pages/**/messages.ts', '../../features/**/messages.ts'], {
  eager: true,
})
Object.values(messageModules).forEach((module) => {
  const messages = module.default ?? module
  if (typeof messages.namespace !== 'string' || !messages.ja) return
  resources.ja[messages.namespace] = messages.ja
  if (messages.en) resources.en[messages.namespace] = messages.en
})

void i18n.use(initReactI18next).init({
  initAsync: false,
  lng: 'ja',
  fallbackLng: 'ja',
  supportedLngs: ['ja', 'en'],
  defaultNS: 'common',
  resources,
  interpolation: { escapeValue: false },
})
export { i18n }
export { useTranslation, Trans } from 'react-i18next'
export function getLocale(): string {
  return i18n.resolvedLanguage === 'en' ? 'en-US' : 'ja-JP'
}
export function registerNamespace(
  name: string,
  resources: { ja: Record<string, unknown>; en?: Record<string, unknown> },
): void {
  i18n.addResourceBundle('ja', name, resources.ja, true, true)
  if (resources.en) i18n.addResourceBundle('en', name, resources.en, true, true)
}
