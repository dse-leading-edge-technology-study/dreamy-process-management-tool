import {
  Square,
  Circle,
  Flag,
  Triangle,
  Diamond,
  Star,
  Target,
  Calendar,
  Clock,
  Timer,
  Pause,
  Check,
  DraftingCompass,
  Ruler,
  FileText,
  ClipboardList,
  Search,
  Microscope,
  FlaskConical,
  ShoppingCart,
  Boxes,
  Factory,
  Cog,
  Hammer,
  Wrench,
  CircuitBoard,
  Cpu,
  HardHat,
  Users,
  Package,
  Truck,
  Handshake,
  type LucideIcon,
} from 'lucide-react'
import type { Process, ProcessIconCatalog } from '../../shared/api'
import {
  isProcessIcon,
  processIconNames,
  type ProcessIconId,
} from '../../shared/api/processIcons'
import { registerNamespace, useTranslation } from '../../shared/i18n'
import { SelectField, type SelectFieldProps } from '../../shared/ui'
import styles from './processes.module.css'

const icons: Record<ProcessIconId, LucideIcon> = {
  square: Square,
  circle: Circle,
  flag: Flag,
  triangle: Triangle,
  diamond: Diamond,
  star: Star,
  target: Target,
  calendar: Calendar,
  clock: Clock,
  timer: Timer,
  pause: Pause,
  check: Check,
  drawing: DraftingCompass,
  ruler: Ruler,
  file: FileText,
  list: ClipboardList,
  search: Search,
  microscope: Microscope,
  flask: FlaskConical,
  cart: ShoppingCart,
  boxes: Boxes,
  factory: Factory,
  cog: Cog,
  hammer: Hammer,
  wrench: Wrench,
  circuit: CircuitBoard,
  cpu: Cpu,
  worker: HardHat,
  team: Users,
  package: Package,
  truck: Truck,
  handover: Handshake,
}

registerNamespace('processIcons', {
  ja: {
    inherit: '工程種別に従う',
    unknown: '工程種別未設定',
    override: '{{type}}（工程ごとに上書き：{{icon}}）',
  },
  en: {
    inherit: 'Use process type',
    unknown: 'No process type',
    override: '{{type}} (process override: {{icon}})',
  },
})

function Glyph({ id }: { id: ProcessIconId }) {
  const Icon = icons[id]
  return (
    <Icon
      size={16}
      fill={['square', 'circle', 'flag'].includes(id) ? 'currentColor' : 'none'}
      aria-hidden="true"
    />
  )
}

export function ProcessIconField({
  inherit,
  colors,
  ...props
}: Omit<SelectFieldProps, 'options' | 'native'> & {
  inherit?: boolean
  colors?: Record<string, string>
}) {
  const { t, i18n } = useTranslation('processIcons')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  return (
    <SelectField
      {...props}
      placeholder={inherit ? t('inherit') : undefined}
      options={[
        ...(inherit ? [{ value: '', label: t('inherit') }] : []),
        ...(Object.keys(icons) as ProcessIconId[]).map((id) => ({
          value: id,
          label: processIconNames[id][locale],
          icon: (
            <span className={styles.typeIcon} style={{ color: colors?.[id] }}>
              <Glyph id={id} />
            </span>
          ),
        })),
      ]}
    />
  )
}

export function ProcessIcon({
  process,
  catalog,
}: {
  process: Pick<Process, 'typeCode' | 'typeId' | 'iconOverride'>
  catalog?: ProcessIconCatalog
}) {
  const { t, i18n } = useTranslation('processIcons')
  if (!catalog) return null
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const { settings } = catalog
  const type = catalog.processTypes.find(
    (type) => type.id === (process.typeCode ?? process.typeId),
  )
  const override =
    settings.allowOverrides && isProcessIcon(process.iconOverride)
      ? process.iconOverride
      : null
  const id = override ?? (isProcessIcon(type?.icon) ? type.icon : 'square')
  const typeName = type?.names[locale] || type?.names.ja || t('unknown')
  const title = override
    ? t('override', { type: typeName, icon: processIconNames[id][locale] })
    : typeName
  const color =
    settings.colorMode === 'gray'
      ? 'var(--color-text-muted, var(--muted))'
      : (settings.colorMode === 'icon' ? settings.colors[id] : undefined) ||
        type?.color ||
        'var(--primary)'
  return (
    <span
      className={styles.typeIcon}
      role="img"
      aria-label={title}
      title={title}
      style={{ color }}
    >
      <Glyph id={id} />
    </span>
  )
}
