import type { ResourceHierarchy, ResourceLevel, ResourceKind } from './types'

export const defaultHierarchy: ResourceHierarchy = {
  version: 1,
  levels: [
    { code: 'organization', names: { ja: '会社', en: 'Company' } },
    { code: 'department', names: { ja: '部署', en: 'Department' } },
    { code: 'group', names: { ja: 'グループ', en: 'Group' } },
    { code: 'cell', names: { ja: 'セル', en: 'Cell' } },
    { code: 'user', names: { ja: '人', en: 'Person' } },
  ],
  retired: [],
  removal: 'reject',
  tree: 'shared',
  move: 'keep',
}

export const machine = {
  code: 'machine',
  names: { ja: '機械', en: 'Machine' },
} as const

export function isResourceKind(value: unknown): value is ResourceKind {
  return (
    value === machine.code ||
    defaultHierarchy.levels.some((level) => level.code === value) ||
    (typeof value === 'string' && /^level-[a-zA-Z0-9-]+$/.test(value))
  )
}

export function validLevels(levels: ResourceLevel[]) {
  return (
    levels.length > 0 &&
    new Set(levels.map((level) => level.code)).size === levels.length &&
    levels.every(
      (level) =>
        isResourceKind(level.code) &&
        String(level.code) !== 'machine' &&
        typeof level.names.ja === 'string' &&
        level.names.ja.trim() &&
        typeof level.names.en === 'string',
    )
  )
}
