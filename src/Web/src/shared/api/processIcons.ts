import type { Master, ProcessIconSettings } from './types'

export const defaultProcessTypeColor = '#3b82f6'

// Public names and stable IDs, shared by master definitions and the editors.
export const processIconNames = {
  square: { ja: '四角', en: 'Square' },
  circle: { ja: '丸', en: 'Circle' },
  flag: { ja: '旗', en: 'Flag' },
  triangle: { ja: '三角', en: 'Triangle' },
  diamond: { ja: 'ひし形', en: 'Diamond' },
  star: { ja: '星', en: 'Star' },
  target: { ja: '目標', en: 'Target' },
  calendar: { ja: '日程', en: 'Calendar' },
  clock: { ja: '時間', en: 'Clock' },
  timer: { ja: '計測', en: 'Timer' },
  pause: { ja: '保留', en: 'Pause' },
  check: { ja: '完了', en: 'Complete' },
  drawing: { ja: '設計', en: 'Design' },
  ruler: { ja: '寸法', en: 'Ruler' },
  file: { ja: '文書', en: 'Document' },
  list: { ja: 'チェックリスト', en: 'Checklist' },
  search: { ja: '調査', en: 'Search' },
  microscope: { ja: '検査', en: 'Inspection' },
  flask: { ja: '試験', en: 'Test' },
  cart: { ja: '調達', en: 'Procurement' },
  boxes: { ja: '部品', en: 'Parts' },
  factory: { ja: '工場', en: 'Factory' },
  cog: { ja: '加工', en: 'Machining' },
  hammer: { ja: '製作', en: 'Fabrication' },
  wrench: { ja: '組立', en: 'Assembly' },
  circuit: { ja: '電気', en: 'Electrical' },
  cpu: { ja: '制御', en: 'Control' },
  worker: { ja: '作業者', en: 'Worker' },
  team: { ja: 'チーム', en: 'Team' },
  package: { ja: '梱包', en: 'Packing' },
  truck: { ja: '出荷', en: 'Shipping' },
  handover: { ja: '引渡し', en: 'Handover' },
}
export type ProcessIconId = keyof typeof processIconNames
export function isProcessIcon(id: unknown): id is ProcessIconId {
  return typeof id === 'string' && Object.hasOwn(processIconNames, id)
}
export function publishedProcessTypes(masters: Master[]) {
  return masters
    .filter(
      (master) =>
        master.kind === 'process-type' &&
        master.status === 'published' &&
        !master.deletedAt,
    )
    .map((master) => ({
      id: master.code,
      names: master.names,
      color: String(master.values.color ?? defaultProcessTypeColor),
      icon: isProcessIcon(master.values.icon) ? master.values.icon : 'square',
    }))
}

export function validIconSettings(input: ProcessIconSettings) {
  return (
    typeof input.allowOverrides === 'boolean' &&
    ['type', 'gray', 'icon'].includes(input.colorMode) &&
    !!input.colors &&
    typeof input.colors === 'object' &&
    !Array.isArray(input.colors) &&
    Object.entries(input.colors).every(
      ([id, color]) =>
        isProcessIcon(id) &&
        typeof color === 'string' &&
        /^#[\da-f]{6}$/i.test(color),
    )
  )
}
