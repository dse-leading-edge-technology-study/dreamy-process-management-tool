import { ProcessIcon } from '../../features/processes/ProcessIcon'
import { DeletedProcesses } from './DeletedProcesses'
import { PendingGeneration } from './PendingGeneration'
import { ProcessViewExport } from '../../features/jobs/ProcessViewExport'
import {
  groupProcessRows,
  processColumnText,
} from '../../features/processes/tableValues'
import { processProgressText } from '../../features/processes/progressText'
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react'
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Hourglass } from 'lucide-react'
import { Menu, MenuItem } from 'react-aria-components'
import {
  useApi,
  useProcessIcons,
  useCollection,
  useCollectionPages,
  useEntity,
  usePreferences,
  usePreferenceSaveQueue,
  useSession,
} from '../../shared/api'
import { workingDayPredicate } from '../../shared/api/schedule'
import type {
  Process,
  Change,
  ScheduleEdit,
  SavedView,
  ListFilters,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  CheckboxField,
  ColumnPicker,
  SaveStatus,
  ColumnWidthsContext,
  columnMinWidth,
  DataTable,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  FilterBar,
  ListPageHeader,
  MoreMenu,
  SegmentedControl,
  SelectField,
  StatusBadge,
  Timeline,
  Toolbar,
  minColumnWidth,
  timelineHeaderHeight,
} from '../../shared/ui'
import type {
  Column,
  ColumnWidths,
  TableSort,
  TimelineScale,
  WeekLabelMode,
} from '../../shared/ui'
import { addDays, toDateOnly } from '../../shared/lib/dateOnly'
import { useTimelineNavigation } from '../../shared/hooks/useTimelineNavigation'
import { useDisplayPreferences, useMediaQuery } from '../../shared/hooks'
import { PlanDrafts } from '../../features/processes/PlanDrafts'
import { ProcessTabContext } from '../../features/processes/tabMemory'
import { usePlanDrafts } from '../../features/processes/planQueries'
import {
  initialWorkspace,
  workspaceReducer,
  getVisibleTree,
  getProcessDepths,
  hasHierarchy,
  expansionState,
  validateDates,
  readSearchFilters,
  writeSearchFilters,
  resolveBarColor,
  isBaselineCondition,
  summarizeGroup,
} from '../../features/processes/workspace'
import type { WorkspaceMode } from '../../features/processes/workspace'
import { SearchDrawer } from '../../features/processes/SearchDrawer'
import { useMatchingSelection } from './useMatchingSelection'
import { getOptionalColumns } from '../../features/processes/columns'
import type { DisplaySettings } from '../../features/processes/SearchDrawer'
import { ProcessDetail } from '../../features/processes/ProcessDetail'
import {
  useProcessDetail,
  useProcessOptions,
} from '../../features/processes/queries'
import { ProcessEditor } from '../../features/processes/ProcessEditor'
import { ChangeDialog } from '../../features/processes/ChangeDialog'
import { InlineProcessEdit } from '../../features/processes/InlineProcessEdit'
import { ScheduleOverlay } from '../../features/processes/ScheduleOverlay'
import { ApiFeedback } from '../../features/processes/ApiFeedback'
import { AggregatedMark } from '../../features/processes/AggregatedMark'
import { ColumnWidthField } from '../../features/processes/ColumnWidthField'
import styles from '../../features/processes/processes.module.css'

const detailPanelInset = 24
const timelineColumnIds = ['code', 'name', 'progress', 'assignees']
const defaultTimelineColumns = ['code', 'name', 'progress']
const detailPanelWidth = 520
const detailPanelTop = 130
const hierarchyBatchSize = 20
const processIndentStep = 16
const minListPaneRatio = 20
const maxListPaneRatio = 80
const minListPaneWidth = 240
const minGanttPaneWidth = 320
const paneSplitterWidth = 12
// Matches the breakpoint where processes.module.css stacks the panes.
const narrowPanesQuery = '(max-width: 760px)'
// Below 1280px the default columns fit the tablet width without horizontal scroll.
const tabletColumnsQuery = '(max-width: 1279px)'
// The grid's minmax() minimums win over the ratio on narrow containers, so the reachable range depends on the width.
function listPaneRange(width: number) {
  const available = width - paneSplitterWidth
  if (available <= minListPaneWidth + minGanttPaneWidth)
    return { min: minListPaneRatio, max: maxListPaneRatio }
  return {
    min: Math.max(
      minListPaneRatio,
      Math.ceil((minListPaneWidth / available) * 100),
    ),
    max: Math.min(
      maxListPaneRatio,
      Math.floor((1 - minGanttPaneWidth / available) * 100),
    ),
  }
}
const clampListPaneRatio = (
  value: number,
  range: { min: number; max: number },
) => Math.round(Math.max(range.min, Math.min(range.max, value)))

function detailPanelPosition(event?: MouseEvent<HTMLElement>): CSSProperties {
  const position: CSSProperties = {
    top: detailPanelTop,
    right: detailPanelInset,
    bottom: detailPanelInset,
    width: `min(${detailPanelWidth}px, calc(100vw - ${2 * detailPanelInset}px))`,
  }
  if (!event || event.detail === 0) return position

  const { clientX, clientY } = event
  const width = document.documentElement.clientWidth || window.innerWidth
  const height = document.documentElement.clientHeight || window.innerHeight
  const right = width - detailPanelInset
  const left =
    right - Math.min(detailPanelWidth, window.innerWidth - 2 * detailPanelInset)
  const clearance = 8
  if (
    clientX < left - clearance ||
    clientX > right + clearance ||
    clientY < detailPanelTop - clearance ||
    clientY > height - detailPanelInset + clearance
  )
    return position

  // Keep the panel on the right, but leave the initiating point clickable.
  return clientY <= height / 2
    ? { ...position, top: Math.max(detailPanelTop, clientY + clearance) }
    : {
        ...position,
        top: detailPanelInset,
        bottom: Math.max(detailPanelInset, height - clientY + clearance),
      }
}

const modes: WorkspaceMode[] = ['horizontal', 'vertical', 'list', 'gantt']
export default function ProcessesPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation(),
    navigate = useNavigate(),
    [search, setSearch] = useSearchParams()
  const { t, i18n } = useTranslation('processes')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const icons = useProcessIcons()
  const api = useApi()
  const preferences = usePreferences()
  const cross = location.pathname.startsWith('/cross-projects/')
  const projectIds = useMemo(
    () =>
      cross
        ? (search.get('projects') ?? '').split(',').filter(Boolean)
        : id
          ? [id]
          : [],
    [cross, id, search],
  )
  const primaryProject = projectIds[0] ?? ''
  const display = useDisplayPreferences()
  const today = toDateOnly(new Date(), display.timeZone)
  const plans = usePlanDrafts(primaryProject)
  const [selectedPlanIds, setSelectedPlanIds] = useState<string[]>([])
  const [showKeyPlans, setShowKeyPlans] = useState(true)
  const tabs = useContext(ProcessTabContext)
  const url = location.pathname + location.search
  const [restored] = useState(() => {
    const previous = !cross && id ? tabs?.byProject.get(id) : undefined
    return previous?.url === url ? previous : undefined
  })
  const explicitMode = modes.find((mode) => mode === search.get('mode'))
  const ganttRoute = location.pathname.endsWith('/gantt')
  const [workspace, dispatch] = useReducer(workspaceReducer, undefined, () => {
    const initial = initialWorkspace(
      explicitMode ?? (ganttRoute ? 'gantt' : 'list'),
      search.get('from') ?? addDays(today, -7),
      search.get('to') ?? addDays(today, 35),
    )
    initial.filters = readSearchFilters(search)
    return { ...initial, ...restored?.workspace }
  })
  // The user preference loads asynchronously. Explicit links, restored tabs
  // and the cross-project workspace always keep their own mode.
  const preferredMode = modes.find(
    (mode) => mode === preferences.data?.processMode,
  )
  const state = useMemo(
    () =>
      !cross && !restored && !explicitMode && !ganttRoute && preferredMode
        ? { ...workspace, mode: preferredMode }
        : workspace,
    [cross, restored, explicitMode, ganttRoute, preferredMode, workspace],
  )
  // Only fields the user changed on this screen; the rest follow the saved
  // preferences and the width-dependent default columns.
  const [settingsOverride, setSettingsOverride] = useState<
    Partial<DisplaySettings>
  >(restored?.settings ?? {})
  const columnWidthStore = useContext(ColumnWidthsContext)
  const savedColumnWidths = columnWidthStore?.get('processes')
  const tabletColumns = useMediaQuery(tabletColumnsQuery)
  const defaultColumns = useMemo(
    () =>
      tabletColumns
        ? ['status', 'endDate']
        : ['status', 'progress', 'startDate', 'endDate'],
    [tabletColumns],
  )
  const preferredSort = preferences.data?.processSort
  const settings = useMemo<DisplaySettings>(
    () => ({
      columns: preferences.data?.columns.processes ?? defaultColumns,
      columnWidths: savedColumnWidths ?? {},
      timeline: preferences.data?.timeline,
      groupBy: '',
      aggregate: 'none',
      sorts:
        preferredSort && preferredSort !== 'hierarchy'
          ? [{ field: preferredSort, direction: 'asc' }]
          : [],
      expandedIds: [],
      ...settingsOverride,
    }),
    [
      settingsOverride,
      preferredSort,
      preferences.data?.columns,
      preferences.data?.timeline,
      defaultColumns,
      savedColumnWidths,
    ],
  )
  // Widths typed in the display settings and widths dragged in the table share
  // one saved value.
  function changeColumnWidths(columnWidths: ColumnWidths) {
    setSettingsOverride((current) => ({ ...current, columnWidths }))
    columnWidthStore?.set(
      'processes',
      Object.keys(columnWidths).length ? columnWidths : undefined,
    )
  }
  const [showDeleted, setShowDeleted] = useState(false)
  const [columnPicker, setColumnPicker] = useState(false)
  const viewMenu = useRef<HTMLDetailsElement>(null)
  const viewOptions = useRef<HTMLDivElement>(null)
  const [viewOpen, setViewOpen] = useState(false)
  useLayoutEffect(() => {
    const panel = viewOptions.current
    if (!viewOpen || !panel) return
    const fit = () => {
      const available =
        window.innerHeight - panel.getBoundingClientRect().top - 8
      panel.style.setProperty(
        '--view-available',
        `${Math.max(120, available)}px`,
      )
    }
    fit()
    const observer = new ResizeObserver(fit)
    if (panel.offsetParent) observer.observe(panel.offsetParent)
    window.addEventListener('resize', fit)
    window.addEventListener('scroll', fit, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', fit)
      window.removeEventListener('scroll', fit, true)
    }
  }, [viewOpen])
  useEffect(() => {
    function dismissOnOutsideClick(event: globalThis.MouseEvent) {
      const menu = viewMenu.current
      if (
        menu?.open &&
        event.target instanceof Node &&
        !menu.contains(event.target)
      )
        menu.open = false
    }
    function dismissOnEscape(event: KeyboardEvent) {
      const menu = viewMenu.current
      if (menu?.open && event.key === 'Escape' && !event.defaultPrevented) {
        menu.open = false
        menu.querySelector('summary')?.focus()
        event.preventDefault()
      }
    }
    document.addEventListener('click', dismissOnOutsideClick)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('click', dismissOnOutsideClick)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [])
  const [scale, setScale] = useState<TimelineScale>(restored?.scale ?? 'week')
  const [weekLabelMode, setWeekLabelMode] = useState<WeekLabelMode>(
    restored?.weekLabelMode ?? 'start',
  )
  const [listPaneRatio, setListPaneRatio] = useState(
    restored?.listPaneRatio ?? 50,
  )
  const [panes, setPanes] = useState<HTMLDivElement | null>(null)
  const [panesWidth, setPanesWidth] = useState(0)
  const listPaneId = useId()
  const narrowPanes = useMediaQuery(narrowPanesQuery)
  useLayoutEffect(() => {
    if (!panes) return
    const measure = () => setPanesWidth(panes.getBoundingClientRect().width)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(panes)
    return () => observer.disconnect()
  }, [panes])
  const listPaneLimits = listPaneRange(panesWidth)
  const shownListPaneRatio = clampListPaneRatio(listPaneRatio, listPaneLimits)
  const [compress, setCompress] = useState(restored?.compress ?? false)
  const [assigned, setAssigned] = useState(restored?.assigned ?? false)
  const [showDependencies, setShowDependencies] = useState(
    restored?.showDependencies ?? true,
  )
  const [dependenciesOpen, setDependenciesOpen] = useState(false)
  const [baselineId, setBaselineId] = useState(restored?.baselineId ?? '')
  useLayoutEffect(() => {
    if (cross || !id || !tabs) return
    const {
      mode,
      filters,
      startDate,
      endDate,
      scroll,
      expandedIds,
      hierarchy,
    } = state
    tabs.byProject.set(id, {
      url,
      workspace: {
        mode,
        filters,
        startDate,
        endDate,
        scroll,
        expandedIds,
        hierarchy,
      },
      settings: settingsOverride,
      scale,
      weekLabelMode,
      listPaneRatio,
      compress,
      assigned,
      showDependencies,
      baselineId,
    })
  }, [
    cross,
    id,
    tabs,
    url,
    state,
    settingsOverride,
    scale,
    weekLabelMode,
    listPaneRatio,
    compress,
    assigned,
    showDependencies,
    baselineId,
  ])
  const [draftIds, setDraftIds] = useState<string[]>([])
  const [detailId, setDetailId] = useState<string>()
  const [directDetail, setDirectDetail] = useState(false)
  const [detailPosition, setDetailPosition] = useState(() =>
    detailPanelPosition(),
  )
  const [detailAction, setDetailAction] = useState<{
    kind: 'edit' | 'duplicate' | 'delete'
    revision: number
  }>()
  const [contextId, setContextId] = useState<string>()
  const detailOpener = useRef<HTMLElement>(null)
  const detailPanel = useRef<HTMLElement>(null)
  const [creating, setCreating] = useState(false)
  const [changing, setChanging] = useState<{
    processes: Process[]
    edits?: ScheduleEdit[]
    initialDependency?: boolean
    initialMethod?: 'attributes'
  }>()
  const [inline, setInline] = useState<{ id: string; field?: string }>()
  const [inlineDirty, setInlineDirty] = useState(false)
  const [accepted, setAccepted] = useState<Change>()
  const fallbackFocus = useRef<HTMLButtonElement>(null)
  const session = useSession()
  const timelineSettings = settings.timeline ?? {
    labelWidth: 460,
    columns: defaultTimelineColumns,
  }
  // The process name column is required, even when a saved setting omits it.
  const timelineColumns = timelineSettings.columns.includes('name')
    ? timelineSettings.columns
    : [...timelineSettings.columns, 'name']
  // All preference saves send the same version, so they wait for each other
  // (otherwise the later one fails with 412). Separate queues so a pending
  // column save and a pending Gantt save both run.
  const columnQueue = usePreferenceSaveQueue('process-columns')
  const timelineQueue = usePreferenceSaveQueue('process-gantt')
  const modeQueue = usePreferenceSaveQueue('process-mode')
  const preferencesReason = !preferences.data
    ? t('common:disabledReasons.loading')
    : undefined
  // Column choices and order apply to the table at once and are saved per user.
  function saveProcessColumns(columns: string[]) {
    setSettingsOverride((current) => ({ ...current, columns }))
    // Saves requested while another preference save runs (including retries
    // and the layout dialog) wait for it instead of being dropped.
    columnQueue.run({
      build: (saved) => {
        const others = { ...saved.columns }
        delete others.processes
        // Choosing the width-dependent default clears the saved columns, so
        // the default keeps following the screen width.
        return {
          ...saved,
          columns:
            columns.join() === defaultColumns.join()
              ? others
              : { ...others, processes: columns },
        }
      },
      // Once saved, the columns follow the saved preferences again (unless a
      // later choice is still waiting to be saved).
      onSuccess: () =>
        setSettingsOverride((current) => {
          if (current.columns !== columns) return current
          const next = { ...current }
          delete next.columns
          return next
        }),
      onError: () =>
        setSettingsOverride((current) => {
          if (current.columns !== columns) return current
          const next = { ...current }
          delete next.columns
          return next
        }),
    })
  }
  function moveProcessColumn(id: string, offset: -1 | 1) {
    const columns = [...settings.columns],
      index = columns.indexOf(id)
    ;[columns[index + offset], columns[index]] = [
      columns[index],
      columns[index + offset],
    ]
    setSettingsOverride((current) => ({ ...current, columns }))
  }
  function saveTimelineSettings(next: typeof timelineSettings) {
    setSettingsOverride((current) => ({ ...current, timeline: next }))
    timelineQueue.run({ build: (saved) => ({ ...saved, timeline: next }) })
  }
  const projects = useCollection('projects')
  const resources = useProcessOptions(
    'resources',
    cross ? { projectIds } : { projectId: primaryProject },
  )
  const project = useEntity('projects', cross ? undefined : primaryProject)
  const metadata = useQuery({
    queryKey: ['process-metadata', primaryProject],
    enabled: Boolean(primaryProject),
    queryFn: () => api.getProcessMetadata(primaryProject),
  })
  const versions = useCollection(
    'versions',
    cross ? { projectIds } : { projectId: primaryProject },
  )
  const changes = useCollection(
    'changes',
    cross ? { projectIds } : { projectId: primaryProject },
  )
  const alerts = useCollection(
    'alerts',
    cross ? { projectIds } : { projectId: primaryProject },
  )
  const calendars = useCollectionPages('masters', {
    conditions: [{ field: 'kind', operator: 'eq', value: 'calendar' }],
  })
  const detail = useProcessDetail(primaryProject, detailId)
  useEffect(() => {
    if (directDetail && !detailAction)
      detailPanel.current?.focus({ preventScroll: true })
  }, [directDetail, detailId, detailAction])
  const ganttVisible = state.mode !== 'list'
  const assignedGantt = ganttVisible && assigned
  const activeBaselineId = ganttVisible ? baselineId || undefined : undefined
  const hierarchyActive = hasHierarchy(state)
  const filters: ListFilters = useMemo(
    () => ({
      ...state.filters,
      projectIds: cross ? projectIds : undefined,
      projectId: cross ? undefined : primaryProject,
      startDate: ganttVisible
        ? state.startDate || undefined
        : state.filters.startDate,
      endDate: ganttVisible
        ? state.endDate || undefined
        : state.filters.endDate,
      baselineId: activeBaselineId,
      conditions: activeBaselineId
        ? state.filters.conditions
        : state.filters.conditions?.filter(
            (condition) => !isBaselineCondition(condition),
          ),
      assigneeId: assignedGantt
        ? session.data?.user?.id
        : state.filters.assigneeId,
      sort: hierarchyActive ? undefined : settings.sorts[0]?.field,
      direction: hierarchyActive ? undefined : settings.sorts[0]?.direction,
      sorts:
        hierarchyActive || !settings.sorts.length ? undefined : settings.sorts,
      limit: 60,
    }),
    [
      state.filters,
      state.startDate,
      state.endDate,
      hierarchyActive,
      settings.sorts,
      projectIds,
      cross,
      primaryProject,
      ganttVisible,
      assignedGantt,
      activeBaselineId,
      session.data?.user?.id,
    ],
  )
  const collection = useInfiniteQuery({
    queryKey: ['workspace', 'processes', 'visible', filters],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      api.list('processes', { ...filters, cursor: pageParam }, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled:
      projectIds.length > 0 && (!assignedGantt || Boolean(session.data?.user)),
  })
  const rows = useMemo(
    () => collection.data?.pages.flatMap((page) => page.items) ?? [],
    [collection.data],
  )
  const visible = useMemo(
    () =>
      hierarchyActive
        ? getVisibleTree(rows, state.expandedIds, state.hierarchy)
        : rows,
    [hierarchyActive, rows, state.expandedIds, state.hierarchy],
  )
  const primarySort = filters.sorts?.[0]
  // When rows are sorted independently, adjacent rows no longer form a tree.
  const depths = useMemo(
    () => (primarySort ? new Map<string, number>() : getProcessDepths(rows)),
    [primarySort, rows],
  )
  const maxDepth = useMemo(() => {
    let max = 0
    for (const depth of depths.values()) max = Math.max(max, depth)
    return max
  }, [depths])
  const loadedParents = new Set(
    rows
      .map((process) => process.parentId)
      .filter((parentId): parentId is string => parentId !== null),
  )
  const parentIds = new Set(loadedParents)
  const nameMinWidth =
    columnMinWidth({ kind: 'name' }) + maxDepth * processIndentStep
  const sideBySide = state.mode === 'horizontal' && !narrowPanes
  // Give the width saved by the row menu to the name after the tree icons.
  const listNameMinWidth = sideBySide ? nameMinWidth + 72 : nameMinWidth
  const { isExpanded, expanded, collapsed } = expansionState(state)
  const customLevels = expanded.size > 0 || collapsed.size > 0
  function showLevels(levels?: number) {
    dispatch({
      type: 'expand',
      ids: [],
      hierarchy: levels ? { levels, collapsedIds: [] } : undefined,
    })
  }
  function treeControl(row: Process) {
    if (primarySort) return null
    const depth = depths.get(row.id) ?? 0
    const expanded = isExpanded(row.id, depth)
    return (
      <span
        className={styles.treeToggle}
        style={{ marginInlineStart: depth * processIndentStep }}
      >
        {loadedParents.has(row.id) && (
          <Button
            variant="ghost"
            size="compact"
            aria-expanded={expanded}
            aria-label={t(expanded ? 'collapseRow' : 'expandRow', {
              name: row.name,
            })}
            onClick={() => dispatch({ type: 'toggleRow', id: row.id, depth })}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </Button>
        )}
      </span>
    )
  }
  const hierarchyBatches =
    state.mode === 'gantt'
      ? []
      : (collection.data?.pages ?? []).flatMap((page) => {
          const batches: string[][] = []
          const knownParents = new Set(
            page.items.map((row) => row.parentId).filter((id) => id !== null),
          )
          const candidates = page.items
            .filter((row) => !knownParents.has(row.id))
            .map((row) => row.id)
          for (let i = 0; i < candidates.length; i += hierarchyBatchSize) {
            batches.push(candidates.slice(i, i + hierarchyBatchSize))
          }
          return batches
        })
  const hierarchyQueries = useQueries({
    queries: hierarchyBatches.map((ids) => ({
      queryKey: ['workspace', 'processes', 'parent-batch', projectIds, ids],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const found = new Set<string>()
        const remaining = new Set(ids)
        const scope = cross ? { projectIds } : { projectId: primaryProject }
        while (remaining.size) {
          const conditions = [...remaining].map((id) => ({
            field: 'parentId',
            operator: 'eq' as const,
            value: id,
          }))
          const page = await api.list(
            'processes',
            { ...scope, conditions, conjunction: 'or', limit: 1 },
            signal,
          )
          if (page.items.length > 1 || (!page.items.length && page.nextCursor))
            throw new Error('Invalid parent hierarchy response')
          if (!page.items.length) break
          const parentId = page.items[0].parentId
          if (!parentId || !remaining.delete(parentId)) {
            throw new Error('Invalid parent hierarchy response')
          }
          found.add(parentId)
        }
        return [...found]
      },
    })),
  })
  hierarchyQueries.forEach((query) => {
    query.data?.forEach((id) => parentIds.add(id))
  })
  const hierarchyError = hierarchyQueries.find((query) => query.error)?.error
  const selection = useMatchingSelection(filters, state.selectedIds)
  const total = collection.data?.pages[0]?.total
  const selectedIds = new Set(state.selectedIds)
  const selected = rows.filter((row) => selectedIds.has(row.id))
  const selectAllMatches = () =>
    selection.selectAll(
      collection.data?.pages ?? [],
      async () => {
        const next = await collection.fetchNextPage({
          cancelRefetch: false,
          throwOnError: true,
        })
        return next.data?.pages ?? []
      },
      (ids) => dispatch({ type: 'select', ids }),
    )
  const selectedProcess = selected[0]
  const canEdit = !cross && Boolean(metadata.data?.canEdit)
  const canCreate = !cross && Boolean(metadata.data?.canCreate)
  const pendingIds = new Set(
    (changes.data?.items ?? [])
      .filter((change) => change.status === 'pending')
      .flatMap((change) => change.diffs.map((diff) => diff.entityId)),
  )
  if (accepted) accepted.diffs.forEach((diff) => pendingIds.add(diff.entityId))
  useEffect(() => {
    if (!cross || !projects.data) return
    const permitted = projects.data.items.filter((project) =>
      projectIds.includes(project.id),
    )
    if (permitted.length < 2) navigate('/projects', { replace: true })
  }, [cross, projects.data, projectIds, navigate])
  const periodInitialized = useRef(
    Boolean(restored) || search.has('from') || search.has('to'),
  )
  const initialPeriod = useRef({
    startDate: state.startDate,
    endDate: state.endDate,
  })
  useEffect(() => {
    if (periodInitialized.current) return
    // Respect a period the user already changed before project data arrived.
    if (
      state.startDate !== initialPeriod.current.startDate ||
      state.endDate !== initialPeriod.current.endDate
    ) {
      periodInitialized.current = true
      return
    }
    const scoped = cross
      ? (projects.data?.items ?? []).filter((item) =>
          projectIds.includes(item.id),
        )
      : project.data
        ? [project.data]
        : []
    if (!scoped.length) return
    periodInitialized.current = true
    const starts = scoped
      .map((item) => item.startDate)
      .filter(Boolean)
      .sort()
    const ends = scoped
      .map((item) => item.endDate)
      .filter(Boolean)
      .sort()
    if (!starts.length || !ends.length) return
    // Without an explicit period, show the whole project instead of a window around today.
    dispatch({
      type: 'period',
      startDate: addDays(starts[0], -7),
      endDate: addDays(ends[ends.length - 1], 7),
    })
  }, [
    cross,
    projects.data,
    project.data,
    projectIds,
    state.startDate,
    state.endDate,
  ])
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = collection
  const visibleRange = useCallback(
    (_start: number, end: number) => {
      if (end >= visible.length - 10 && hasNextPage && !isFetchingNextPage)
        void fetchNextPage()
    },
    [visible.length, hasNextPage, isFetchingNextPage, fetchNextPage],
  )
  function apply(filters: ListFilters, display: DisplaySettings) {
    dispatch({ type: 'apply', filters })
    dispatch({
      type: 'expand',
      ids: display.expandedIds,
      hierarchy: display.hierarchy,
    })
    setSettingsOverride(display)
    setSearch(writeSearchFilters(search, filters), { replace: true })
  }
  function changeMode(mode: WorkspaceMode, next = new URLSearchParams(search)) {
    dispatch({ type: 'mode', mode })
    next.set('mode', mode)
    setSearch(next, { replace: true })
    if (!cross)
      modeQueue.run({ build: (saved) => ({ ...saved, processMode: mode }) })
  }
  function loadView(view: SavedView) {
    setBaselineId(view.filters.baselineId ?? '')
    setAssigned(false)
    const next = writeSearchFilters(search, view.filters)
    const mode = modes.find((mode) => mode === view.mode)
    if (mode) changeMode(mode, next)
    else setSearch(next, { replace: true })
    dispatch({ type: 'apply', filters: view.filters })
    dispatch({
      type: 'expand',
      ids: view.expandedIds ?? [],
      hierarchy: view.hierarchy,
    })
    setSettingsOverride({
      columns: view.columns,
      groupBy: view.groupBy ?? '',
      aggregate: view.aggregate ?? 'none',
      columnWidths: view.columnWidths ?? {},
      timeline: view.timeline ?? preferences.data?.timeline,
      expandedIds: view.expandedIds ?? [],
      sorts:
        view.sorts ??
        view.filters.sorts ??
        (view.filters.sort
          ? [
              {
                field: view.filters.sort,
                direction: view.filters.direction ?? 'asc',
              },
            ]
          : []),
    })
  }
  function changePeriod(startDate: string, endDate: string) {
    dispatch({ type: 'period', startDate, endDate })
    if (!startDate || !endDate || !validateDates(startDate, endDate)) return
    const next = new URLSearchParams(search)
    next.set('from', startDate)
    next.set('to', endDate)
    setSearch(next, { replace: true })
  }
  function closeDetail() {
    const missing =
      detail.data?.deletedAt || !rows.some((row) => row.id === detailId)
    setDetailId(undefined)
    setDetailAction(undefined)
    setDirectDetail(false)
    if (directDetail || missing)
      requestAnimationFrame(() => {
        const opener = detailOpener.current
        if (directDetail && !missing && opener?.isConnected)
          opener.focus({ preventScroll: true })
        else fallbackFocus.current?.focus()
      })
  }
  function scrollPane(pane: 'list' | 'gantt', left: number, top: number) {
    dispatch({ type: 'scroll', pane, left, top })
    if (state.mode === 'horizontal' || state.mode === 'vertical') {
      const other = pane === 'list' ? 'gantt' : 'list'
      if (state.scroll[other].top !== top)
        dispatch({
          type: 'scroll',
          pane: other,
          left: state.scroll[other].left,
          top,
        })
    }
  }
  function openChange(
    rowIds = state.selectedIds,
    options: {
      edits?: ScheduleEdit[]
      initialDependency?: boolean
      initialMethod?: 'attributes'
    } = {},
  ) {
    const processes = rows.filter((row) => rowIds.includes(row.id))
    if (cross || !processes.length) return
    setChanging({ processes, ...options })
  }
  function editDate(processId: string, startDate: string, endDate: string) {
    const process = rows.find((row) => row.id === processId)
    if (
      !process ||
      cross ||
      !canEdit ||
      !process.permissions?.canSchedule ||
      process.fixed ||
      process.actualStartDate ||
      process.actualEndDate
    )
      return
    openChange([processId], { edits: [{ processId, startDate, endDate }] })
  }
  function openDirectDetail(
    id: string,
    action?: 'edit' | 'duplicate' | 'delete',
    event?: MouseEvent<HTMLElement>,
  ) {
    if (!action || !directDetail || id !== detailId)
      setDetailPosition(detailPanelPosition(event))
    if (!contextId && (!action || !directDetail || id !== detailId)) {
      const active = document.activeElement
      detailOpener.current =
        event?.currentTarget instanceof HTMLButtonElement
          ? event.currentTarget
          : active instanceof HTMLElement &&
              active !== document.body &&
              !detailPanel.current?.contains(active)
            ? active
            : null
    }
    setDetailAction((previous) =>
      action
        ? { kind: action, revision: (previous?.revision ?? 0) + 1 }
        : undefined,
    )
    setDirectDetail(true)
    setDetailId(id)
  }
  function openModalDetail(id: string) {
    setDetailAction(undefined)
    setDirectDetail(false)
    setDetailId(id)
  }
  function openContext(id: string) {
    detailOpener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    setContextId(id)
  }
  function toggleRow(id: string) {
    dispatch({
      type: 'select',
      ids: state.selectedIds.includes(id)
        ? state.selectedIds.filter((selected) => selected !== id)
        : [...state.selectedIds, id],
    })
  }
  const optional = getOptionalColumns(metadata.data?.attributes ?? [])
  // Shown optional columns in display order, for the order and width dialog.
  const layoutColumns = settings.columns.flatMap((id) => {
    const column = optional.find((item) => item.id === id)
    return column ? [column] : []
  })
  const attributeTypes = new Map(
    metadata.data?.attributes.map((attribute) => [
      `attributes.${attribute.id}`,
      attribute.type,
    ]),
  )
  const tableDisplay = {
    display,
    t,
    locale,
    metadata: metadata.data,
    resources: resources.data?.items,
    pendingIds,
  } as const
  function changeSort(sort?: TableSort) {
    setSettingsOverride((current) => ({
      ...current,
      sorts: sort
        ? [
            {
              field: sort.key,
              direction: sort.direction === 'ascending' ? 'asc' : 'desc',
            },
          ]
        : [],
      ...(!sort && { groupBy: '' }),
    }))
  }
  const columns: Column<Process>[] = [
    {
      key: 'code',
      sortable: !hierarchyActive,
      label: t('code'),
      kind: 'code',
      width: 110,
      render: (row) => (
        <Button
          variant="ghost"
          data-parent={parentIds.has(row.id)}
          onClick={() => toggleRow(row.id)}
        >
          {row.code}
        </Button>
      ),
    },
    {
      key: 'name',
      sortable: !hierarchyActive,
      label: t('name'),
      kind: 'name',
      width: 180,
      minWidth: listNameMinWidth,
      grow: true,
      pinned: true,
      render: (row) => {
        const depth = depths.get(row.id) ?? 0
        return (
          <div
            className={styles.treeName}
            style={{ '--tree-depth': depth } as CSSProperties}
          >
            {treeControl(row)}
            <ProcessIcon process={row} catalog={icons.data} />
            <Button
              variant="ghost"
              style={{ flex: '1 1 52px', minWidth: 52 }}
              title={row.name}
              data-parent={parentIds.has(row.id)}
              onClick={(event) => openDirectDetail(row.id, undefined, event)}
              onDoubleClick={() => {
                if (canEdit && row.permissions?.canEdit)
                  openDirectDetail(row.id, 'edit')
              }}
            >
              <span>{row.name}</span>
            </Button>
          </div>
        )
      },
    },
    ...settings.columns
      .filter((key) => optional.some((column) => column.id === key))
      .map((key): Column<Process> => ({
        key,
        sortable:
          !hierarchyActive &&
          ([
            'status',
            'progress',
            'effort',
            'startDate',
            'endDate',
            'dueDate',
            'actualStartDate',
            'actualEndDate',
            'plannedApportionedEffort',
            'barColor',
          ].includes(key) ||
            !!metadata.data?.attributes.some(
              (attribute) =>
                key === 'attributes.' + attribute.id && attribute.searchable,
            )),
        label:
          optional.find((column) => column.id === key)?.names?.[locale] ||
          t(key),
        kind:
          key === 'status'
            ? 'status'
            : ['progress', 'effort', 'plannedApportionedEffort'].includes(
                  key,
                ) || attributeTypes.get(key) === 'number'
              ? 'number'
              : [
                    'startDate',
                    'endDate',
                    'dueDate',
                    'actualStartDate',
                    'actualEndDate',
                  ].includes(key) || attributeTypes.get(key) === 'date'
                ? 'date'
                : 'name',
        width: 140,
        render: (row) => {
          switch (key) {
            case 'status':
              return (
                <>
                  <StatusBadge
                    status={pendingIds.has(row.id) ? 'pending' : row.status}
                    label={processColumnText(row, key, tableDisplay)}
                  />
                  {row.aggregated && !pendingIds.has(row.id) && (
                    <AggregatedMark label={t('aggregated')} />
                  )}
                </>
              )
            case 'progress':
              return (
                <>
                  {processColumnText(row, key, tableDisplay)}
                  {row.aggregated && <AggregatedMark label={t('aggregated')} />}
                </>
              )
            default:
              return processColumnText(row, key, tableDisplay)
          }
        },
      })),
    {
      key: sideBySide ? 'menu' : 'actions',
      label: t(sideBySide ? 'actions' : 'detail'),
      kind: 'actions',
      render: (row) => {
        const detail = (
          <Button size="sm" onClick={() => openModalDetail(row.id)}>
            {t('detail')}
          </Button>
        )
        const edit = canEdit && row.permissions?.canEdit && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setInline({ id: row.id })}
          >
            {t('inline')}
          </Button>
        )
        return (
          <div className={styles.rowActions}>
            {!sideBySide && detail}
            {sideBySide || (tabletColumns && edit) ? (
              <MoreMenu label={t('rowActions', { name: row.name })}>
                {sideBySide && detail}
                {edit}
              </MoreMenu>
            ) : (
              edit
            )}
          </div>
        )
      },
    },
  ]
  const { navigation, showToday, needsMoreRows } = useTimelineNavigation({
    hasNextPage,
    screen: 'processes',
    userId: session.data?.user?.id,
    projectId: cross ? JSON.stringify(projectIds) : primaryProject,
    project: cross ? state : project.data,
    rows: visible,
    today,
    period: state,
    preference: preferences.data?.ganttOpening,
    ready:
      ganttVisible &&
      !preferences.isPending &&
      !collection.isPending &&
      !!session.data &&
      (cross ||
        (!!project.data &&
          (search.has('from') ||
            search.has('to') ||
            (state.startDate <= project.data.startDate &&
              state.endDate >= project.data.endDate)))),
    // Explicit date links and a restored project tab already have a position.
    skipOpening:
      cross ||
      search.has('from') ||
      search.has('to') ||
      state.scroll.gantt.positioned,
  })
  useEffect(() => {
    if (
      needsMoreRows &&
      !isFetchingNextPage &&
      !collection.isFetchNextPageError
    )
      void fetchNextPage()
  }, [
    needsMoreRows,
    isFetchingNextPage,
    collection.isFetchNextPageError,
    fetchNextPage,
  ])
  const processTimelineRows = visible.map((row) => {
    const type = metadata.data?.processTypes.find(
      (type) => type.id === row.typeCode,
    )
    const warning = alerts.data?.items.some(
      (alert) => alert.processId === row.id && alert.status !== 'resolved',
    )
    const condition =
      row.status === 'blocked'
        ? 'var(--color-danger-text, var(--danger))'
        : undefined
    const color = resolveBarColor({
      warning: warning ? 'var(--color-warning-text, var(--warning))' : null,
      row: row.barColor || String(row.attributes.barColor ?? ''),
      condition,
      type: type?.color,
    })
    return {
      id: row.id,
      label: `${row.code} ${row.name} · ${processProgressText(row, display)}${row.effort == null ? '' : ` · ${display.formatNumber(row.effort)} ${row.unit}`}${row.plannedApportionedEffort == null ? '' : ` · ${t('plannedApportionedEffort')}: ${display.formatNumber(row.plannedApportionedEffort)} ${row.unit}`}`,
      barLabel: row.name,
      labelPrefix: treeControl(row),
      parent: parentIds.has(row.id) || row.aggregated,
      labelIcon: <ProcessIcon process={row} catalog={icons.data} />,
      labelValues: {
        code: row.code,
        name: row.name,
        progress: processProgressText(row, display),
        assignees:
          row.assigneeIds
            .map((id) => {
              const person =
                metadata.data?.assignees?.find(
                  (candidate) => candidate.id === id,
                ) ??
                resources.data?.items.find(
                  (resource) => resource.id === id && resource.kind === 'user',
                )
              return person?.names[locale] || person?.names.ja || id
            })
            .join(', ') || '—',
      },
      start: row.startDate || null,
      end: row.endDate || null,
      status: pendingIds.has(row.id) ? 'pending' : row.status,
      color,
      progress: row.progressUnset ? undefined : row.progress,
      disabled:
        cross ||
        !canEdit ||
        !row.permissions?.canSchedule ||
        row.fixed ||
        !!row.actualStartDate ||
        !!row.actualEndDate,
    }
  })
  const publishedCalendars = calendars.data?.filter(
    (calendar) => calendar.status === 'published',
  )
  const displayCalendar =
    publishedCalendars?.find(
      (calendar) => calendar.id === project.data?.calendarId,
    ) ?? publishedCalendars?.[0]
  const permittedProjects =
    projects.data?.items.filter((project) => projectIds.includes(project.id)) ??
    []
  const timelineRows = cross
    ? permittedProjects.flatMap((project) => [
        {
          id: project.id,
          label: `${project.code} ${project.names[locale] || project.names.ja}`,
          start: null,
          end: null,
          group: true,
        },
        ...processTimelineRows.filter(
          (row) =>
            visible.find((process) => process.id === row.id)?.projectId ===
            project.id,
        ),
      ])
    : processTimelineRows
  const groupedRows = hierarchyActive
    ? undefined
    : groupProcessRows(visible, settings.groupBy)
  const groupAggregate = (groupRows: Process[]) => {
    if (settings.aggregate === 'count')
      return ` · ${display.formatNumber(groupRows.length)}`
    const summary = summarizeGroup(groupRows)
    if (settings.aggregate === 'progress')
      return ` · ${processProgressText(
        {
          progress: summary.progress ?? 0,
          progressUnset: summary.progress === null,
        },
        display,
      )}`
    if (settings.aggregate === 'effort')
      return summary.effort.size
        ? [...summary.effort]
            .map(
              ([unit, effort]) => ` · ${display.formatNumber(effort)} ${unit}`,
            )
            .join('')
        : ' · —'
    return ''
  }
  // Side by side (unless stacked on narrow screens), the list already shows each row, so the Gantt shows bars only and both panes share one row grid.
  const alignedPanes = sideBySide && !cross && !groupedRows
  // Leave the header mounted so keyboard focus survives a fresh sort query.
  const keepSortHeader = primarySort && state.mode !== 'gantt' && !groupedRows
  const table = (tableRows: Process[]) => (
    <DataTable
      tableId="processes"
      sort={
        primarySort && {
          key: primarySort.field,
          direction:
            primarySort.direction === 'asc' ? 'ascending' : 'descending',
        }
      }
      onSortChange={changeSort}
      loading={collection.isPending}
      fill={alignedPanes}
      columns={columns}
      rows={tableRows}
      rowKey={(row) => row.id}
      rowLabel={(row) => `${row.code} ${row.name}`}
      selectedIds={state.selectedIds}
      onRowActivate={(row, event) => openDirectDetail(row.id, undefined, event)}
      onRowDoubleClick={(row) => {
        if (canEdit && row.permissions?.canEdit)
          openDirectDetail(row.id, 'edit')
      }}
      onRowContextMenu={(row) => openContext(row.id)}
      onSelectionChange={(ids) =>
        dispatch({ type: 'select', ids: ids.map(String) })
      }
      rowHeight={display.rowHeight}
      columnWidths={settings.columnWidths}
      onColumnWidthsChange={changeColumnWidths}
      scrollLeft={state.scroll.list.left}
      scrollTop={state.scroll.list.top}
      onScrollChange={({ scrollLeft, scrollTop }) =>
        scrollPane('list', scrollLeft, scrollTop)
      }
    />
  )
  const listFooter = (
    <>
      {inline && metadata.data && rows.find((row) => row.id === inline.id) && (
        <InlineProcessEdit
          key={`${inline.id}-${inline.field}`}
          process={rows.find((row) => row.id === inline.id)!}
          metadata={metadata.data}
          initialField={inline.field}
          onClose={() => setInline(undefined)}
        />
      )}
      {collection.hasNextPage && (
        <Button
          pending={collection.isFetchingNextPage}
          onClick={() => void collection.fetchNextPage()}
        >
          {t('more')}
        </Button>
      )}
    </>
  )
  const contextProcess = rows.find((row) => row.id === contextId)
  const contextEditable =
    canEdit && Boolean(contextProcess?.permissions?.canEdit)
  const contextProtected = Boolean(
    contextProcess?.fixed ||
    contextProcess?.actualStartDate ||
    contextProcess?.actualEndDate,
  )
  const contextDeletable =
    !cross &&
    (contextProcess?.permissions?.canDelete ?? metadata.data?.canDelete)
  const selectionActions = (
    <>
      <Button
        disabled={selection.pending || !canEdit || !selected.length}
        disabledReason={t(
          `common:disabledReasons.${selection.pending ? 'pending' : !selected.length ? 'process' : cross ? 'readOnly' : 'permission'}`,
        )}
        onClick={() => openChange(undefined, { initialMethod: 'attributes' })}
      >
        {t('bulk')}
      </Button>
      <Button
        disabled={selection.pending || !canEdit || !selected.length}
        disabledReason={t(
          `common:disabledReasons.${selection.pending ? 'pending' : !selected.length ? 'process' : cross ? 'readOnly' : 'permission'}`,
        )}
        onClick={() => openChange()}
      >
        {t('schedule')}
      </Button>
    </>
  )
  const newProcessAction = (
    <Button
      variant="primary"
      disabled={!canCreate}
      disabledReason={t(
        `common:disabledReasons.${cross ? 'readOnly' : 'permission'}`,
      )}
      onClick={() => setCreating(true)}
    >
      {t('new')}
    </Button>
  )
  // Sorting and the baseline version are display settings, not filters.
  const baselineConditions =
    state.filters.conditions?.filter(isBaselineCondition) ?? []
  const delayedOnly =
    (filters.conjunction !== 'or' || filters.conditions?.length === 1) &&
    filters.conditions?.some(
      ({ field, operator, value }) =>
        field === 'isDelayed' && operator === 'eq' && value === true,
    )
  const filtersActive =
    assignedGantt ||
    Boolean(
      state.filters.search || state.filters.status || state.filters.assigneeId,
    ) ||
    (state.filters.conditions?.length ?? 0) > baselineConditions.length
  const clearFilters = () => {
    setAssigned(false)
    dispatch({
      type: 'apply',
      filters: {
        ...state.filters,
        search: undefined,
        status: undefined,
        assigneeId: undefined,
        conditions: baselineConditions.length ? baselineConditions : undefined,
        cursor: undefined,
      },
    })
    const next = new URLSearchParams(search)
    next.delete('q')
    next.delete('assigneeId')
    next.delete('status')
    if (baselineConditions.length)
      next.set('conditions', JSON.stringify(baselineConditions))
    else for (const key of ['conditions', 'join']) next.delete(key)
    setSearch(next, { replace: true })
  }
  const crossNames =
    cross && projects.isSuccess
      ? permittedProjects
          .map((project) => project.names[locale] || project.names.ja)
          .join(' / ')
      : undefined
  const browserTitle =
    detailId && detail.isSuccess && detail.data.id === detailId
      ? `${t('detail')} - ${detail.data.names[locale] || detail.data.name}`
      : state.mode === 'gantt'
        ? t('common:gantt')
        : state.mode === 'list'
          ? t('common:processes')
          : t('title')
  return (
    <div
      className={`${styles.workspace} ${cross ? '' : styles.projectWorkspace}`}
    >
      <ListPageHeader
        title={t('title')}
        browserTitle={
          crossNames ? `${browserTitle} - ${crossNames}` : browserTitle
        }
        subtitle={
          display.density === 'standard'
            ? cross
              ? crossNames
              : project.data &&
                (project.data.names[locale] || project.data.name)
            : undefined
        }
        primaryAction={newProcessAction}
        actions={
          cross &&
          primaryProject && (
            <>
              <Link to={`/projects/${primaryProject}/versions`}>
                {t('versions')}
              </Link>
              <Link to={`/projects/${primaryProject}/generation`}>
                {t('generation')}
              </Link>
              <Link to={`/jobs?projectId=${primaryProject}`}>{t('jobs')}</Link>
            </>
          )
        }
        className={styles.controlsHeader}
        filters={
          <FilterBar active={filtersActive} onClear={clearFilters}>
            <Button
              ref={fallbackFocus}
              onClick={() => dispatch({ type: 'drawer', open: true })}
            >
              {t('search')}
            </Button>
            {state.mode !== 'list' && (
              <>
                <SelectField
                  className={styles.scaleField}
                  label={t('grain')}
                  value={scale}
                  onChange={(value) => setScale(value as TimelineScale)}
                  options={['day', 'week', 'month'].map((value) => ({
                    value,
                    label: t(value),
                  }))}
                />
                {scale === 'week' && (
                  <SelectField
                    className={`${styles.scaleField} ${styles.weekLabelField}`}
                    label={t('common:weekDisplay')}
                    value={weekLabelMode}
                    onChange={(value) => {
                      if (
                        value === 'start' ||
                        value === 'iso' ||
                        value === 'month'
                      )
                        setWeekLabelMode(value)
                    }}
                    options={[
                      { value: 'start', label: t('common:weekStartDate') },
                      { value: 'iso', label: t('common:isoWeekNumber') },
                      { value: 'month', label: t('common:monthWeekNumber') },
                    ]}
                  />
                )}
                <Button
                  onClick={() => {
                    // Preserve the project view. For a custom range the
                    // existing Today shortcut opens its six-week window.
                    if (
                      search.has('from') ||
                      search.has('to') ||
                      !state.startDate ||
                      !state.endDate ||
                      !validateDates(state.startDate, state.endDate)
                    ) {
                      changePeriod(addDays(today, -7), addDays(today, 35))
                    } else if (
                      today < state.startDate ||
                      today > state.endDate
                    ) {
                      changePeriod(
                        today < state.startDate
                          ? addDays(today, -7)
                          : state.startDate,
                        today > state.endDate
                          ? addDays(today, 7)
                          : state.endDate,
                      )
                    }
                    showToday()
                  }}
                >
                  {t('today')}
                </Button>
              </>
            )}
            {state.mode !== 'gantt' && (
              <ColumnPicker
                label={t('columns')}
                options={[
                  { id: 'code', label: t('code'), required: true },
                  { id: 'name', label: t('name'), required: true },
                  ...optional.map((column) => ({
                    id: column.id,
                    label: column.names?.[locale] || t(column.id),
                  })),
                ]}
                value={settings.columns}
                defaultValue={defaultColumns}
                disabled={!preferences.data}
                disabledReason={preferencesReason}
                saving={columnQueue.saving}
                onChange={saveProcessColumns}
                actions={[
                  {
                    label: t('columnLayout'),
                    onSelect: () => setColumnPicker(true),
                  },
                ]}
              />
            )}
            {!cross && state.mode !== 'gantt' && (
              <ProcessViewExport
                filters={filters}
                enabled={
                  !!session.data?.user &&
                  !session.data.user.roles.includes('guest')
                }
                layout={{
                  columns: columns.flatMap(({ key, label }) =>
                    key !== 'actions' && typeof label === 'string'
                      ? [{ key, label }]
                      : [],
                  ),
                  expandedIds: state.expandedIds,
                  hierarchy: state.hierarchy,
                  groupBy: settings.groupBy,
                }}
              />
            )}
            <details
              ref={viewMenu}
              className={styles.viewMenu}
              onToggle={(event) => setViewOpen(event.currentTarget.open)}
            >
              <summary>{t('view')}</summary>
              <div ref={viewOptions} className={styles.viewOptions}>
                <SegmentedControl
                  label={t('mode')}
                  value={state.mode}
                  options={modes.map((mode) => ({
                    value: mode,
                    label: t(mode),
                  }))}
                  onChange={(mode) => {
                    changeMode(mode)
                    if (viewMenu.current) {
                      viewMenu.current.open = false
                      viewMenu.current.querySelector('summary')?.focus()
                    }
                  }}
                />
                <Toolbar>
                  <Button onClick={() => showLevels()}>{t('expand')}</Button>
                  <Button onClick={() => showLevels(1)}>{t('collapse')}</Button>
                  <SelectField
                    native
                    label={t('visibleLevels')}
                    value={
                      customLevels
                        ? 'custom'
                        : String(state.hierarchy?.levels ?? '')
                    }
                    options={[
                      { value: '', label: t('allLevels') },
                      ...Array.from({ length: 10 }, (_, i) => ({
                        value: String(i + 1),
                        label: t('throughLevel', { level: i + 1 }),
                      })),
                      ...(customLevels
                        ? [{ value: 'custom', label: t('customLevels') }]
                        : []),
                    ]}
                    onChange={(value) => {
                      if (value !== 'custom') showLevels(Number(value))
                    }}
                  />
                  {!cross && primaryProject && (
                    <Button
                      onClick={() => {
                        if (viewMenu.current) {
                          viewMenu.current.open = false
                          viewMenu.current.querySelector('summary')?.focus()
                        }
                        setShowDeleted(true)
                      }}
                    >
                      {t('showDeleted')}
                    </Button>
                  )}
                  {state.mode !== 'list' && (
                    <>
                      <PlanDrafts
                        projectId={primaryProject}
                        readOnly={cross}
                        selectedIds={selectedPlanIds}
                        onSelectionChange={setSelectedPlanIds}
                      />
                      <span title={t('keyPlansHelp')}>
                        <CheckboxField
                          label={t('keyPlans')}
                          checked={showKeyPlans}
                          onChange={setShowKeyPlans}
                        />
                      </span>
                    </>
                  )}
                  <Button
                    disabled={!selectedProcess}
                    disabledReason={t('common:disabledReasons.process')}
                    onClick={() =>
                      selectedProcess && openModalDetail(selectedProcess.id)
                    }
                  >
                    {t('detail')}
                  </Button>
                  {(!selected.length || viewOpen || cross) && selectionActions}
                  <Button
                    disabled={!canEdit || !selectedProcess}
                    disabledReason={t(
                      `common:disabledReasons.${!selectedProcess ? 'process' : cross ? 'readOnly' : 'permission'}`,
                    )}
                    onClick={() =>
                      selectedProcess &&
                      setInline({ id: selectedProcess.id, field: 'barColor' })
                    }
                  >
                    {t('barColor')}
                  </Button>
                  <Button
                    aria-pressed={showDependencies}
                    onClick={() => {
                      setShowDependencies(!showDependencies)
                      setDependenciesOpen(true)
                    }}
                  >
                    {t('dependencies')}
                  </Button>
                </Toolbar>
                <div className={styles.period}>
                  {state.mode !== 'list' && (
                    <>
                      <Field
                        label={t('periodStart')}
                        type="date"
                        value={state.startDate}
                        onChange={(startDate) =>
                          changePeriod(startDate, state.endDate)
                        }
                      />
                      <Field
                        label={t('periodEnd')}
                        type="date"
                        value={state.endDate}
                        onChange={(endDate) =>
                          changePeriod(state.startDate, endDate)
                        }
                      />
                      <span title={t('compressionHelp')}>
                        <CheckboxField
                          label={t('compression')}
                          checked={compress}
                          onChange={setCompress}
                        />
                      </span>
                      <span title={t('assignedHelp')}>
                        <CheckboxField
                          label={t('assigned')}
                          checked={assigned}
                          onChange={setAssigned}
                          disabled={!session.data?.user}
                        />
                      </span>
                    </>
                  )}
                  <SelectField
                    label={t('assignees')}
                    value={state.filters.assigneeId ?? ''}
                    onChange={(assigneeId) => {
                      if (assignedGantt) setAssigned(false)
                      const filters = {
                        ...state.filters,
                        assigneeId: assigneeId || undefined,
                      }
                      dispatch({ type: 'apply', filters })
                      setSearch(writeSearchFilters(search, filters), {
                        replace: true,
                      })
                    }}
                    options={[
                      { value: '', label: t('all') },
                      ...(metadata.data?.assignees ?? []).map((person) => ({
                        value: person.id,
                        label: person.names[locale] || person.names.ja,
                      })),
                    ]}
                  />
                  {state.mode !== 'list' && (
                    <SelectField
                      label={t('baseline')}
                      value={baselineId}
                      onChange={setBaselineId}
                      options={[
                        { value: '', label: t('none') },
                        ...(versions.data?.items ?? []).map((version) => ({
                          value: version.id,
                          label: version.names[locale] || version.names.ja,
                        })),
                      ]}
                    />
                  )}
                  <SelectField
                    label={t('views')}
                    value=""
                    onChange={(id) => {
                      const view = preferences.data?.views.find(
                        (view) => view.id === id,
                      )
                      if (view) loadView(view)
                    }}
                    options={[
                      { value: '', label: t('none') },
                      ...(
                        preferences.data?.views.filter(
                          (view) => view.resource === 'processes',
                        ) ?? []
                      ).map((view) => ({ value: view.id, label: view.name })),
                    ]}
                  />
                </div>
                {state.mode !== 'list' && (
                  <Toolbar>
                    {changes.data?.items
                      .filter(
                        (change) =>
                          change.status === 'preview' ||
                          change.status === 'pending',
                      )
                      .map((change) => (
                        <CheckboxField
                          key={change.id}
                          label={`${t('drafts')} ${change.id.slice(0, 8)}`}
                          checked={draftIds.includes(change.id)}
                          onChange={(checked) =>
                            setDraftIds(
                              checked
                                ? [...draftIds, change.id]
                                : draftIds.filter((id) => id !== change.id),
                            )
                          }
                        />
                      ))}
                    {accepted && (
                      <StatusBadge status="pending" label={t('pending')} />
                    )}
                  </Toolbar>
                )}
              </div>
            </details>
          </FilterBar>
        }
        summary={
          <span className={styles.processSummary}>
            {delayedOnly && <span>{t('isDelayed')}</span>}
            {primarySort && (
              <Button
                size="sm"
                onClick={() => {
                  changeSort()
                  fallbackFocus.current?.focus()
                }}
              >
                {t('restoreHierarchy')}
              </Button>
            )}
            {!cross && primaryProject && (
              <PendingGeneration projectId={primaryProject} />
            )}
            <span className={styles.selectionCount}>
              <span className={styles.hierarchyProgress} role="status">
                {hierarchyQueries.some((query) => query.isPending) && (
                  <Hourglass
                    size={14}
                    role="img"
                    aria-label={t('checkingHierarchy')}
                  >
                    <title>{t('checkingHierarchy')}</title>
                  </Hourglass>
                )}
              </span>
              {total != null && (
                <span>
                  {t('matchingCount', { total, shown: visible.length })} ·{' '}
                </span>
              )}
              <span role="status">
                {t('selected', {
                  count: collection.isPending
                    ? state.selectedIds.length
                    : selected.length,
                })}
              </span>
            </span>
            {cross && <StatusBadge status="info" label={t('readOnly')} />}
            {accepted && <StatusBadge status="pending" label={t('pending')} />}
          </span>
        }
      />
      <div className={styles.controls}>
        {selected.length > 0 && !cross && (
          <Toolbar>
            {total != null && selected.length < total && (
              <Button
                onClick={() => void selectAllMatches()}
                pending={selection.pending}
              >
                {t('selectMatches', { count: total })}
              </Button>
            )}
            {!viewOpen && selectionActions}
            <Button
              variant="ghost"
              onClick={() => dispatch({ type: 'select', ids: [] })}
            >
              {t('clearSelection')}
            </Button>
          </Toolbar>
        )}
        {selection.failed && <p role="alert">{t('selectionFailed')}</p>}
        {hierarchyActive && <span role="status">{t('hierarchySort')}</span>}
        {!validateDates(state.startDate, state.endDate) && (
          <p role="alert">{t('invalidDate')}</p>
        )}
        {hierarchyError && (
          <ErrorState
            title={t('hierarchyLoadError')}
            onRetry={() => {
              hierarchyQueries
                .filter((query) => query.isError)
                .forEach((query) => void query.refetch())
            }}
          />
        )}
      </div>
      {ganttVisible && collection.isSuccess && !rows.length && (
        <p className={styles.aggregatedHint} role="status">
          {t('empty')}
        </p>
      )}
      {!collection.error && rows.some((row) => row.aggregated) && (
        <p className={styles.aggregatedHint}>
          <span aria-hidden="true">Σ</span> {t('aggregatedLegend')}
        </p>
      )}
      {collection.error ? (
        <ApiFeedback
          error={collection.error}
          onRetry={() => void collection.refetch()}
        />
      ) : collection.isPending && !keepSortHeader ? (
        <p role="status">{t('loading')}</p>
      ) : collection.isSuccess && !ganttVisible && rows.length === 0 ? (
        <EmptyState title={t('empty')} />
      ) : (
        <div
          ref={setPanes}
          className={`${styles.panes} ${styles[state.mode]} ${alignedPanes ? styles.aligned : ''}`}
          style={
            alignedPanes
              ? ({
                  '--aligned-columns': `minmax(${minListPaneWidth}px, ${shownListPaneRatio}fr) ${paneSplitterWidth}px minmax(${minGanttPaneWidth}px, ${100 - shownListPaneRatio}fr)`,
                } as CSSProperties)
              : undefined
          }
        >
          <section
            id={listPaneId}
            aria-label={t('list')}
            className={`${styles.pane} ${state.mode === 'gantt' ? styles.hidden : ''}`}
            style={
              state.mode === 'horizontal' || state.mode === 'vertical'
                ? ({
                    '--timeline-header-height': `${timelineHeaderHeight(scale, display.density === 'compact' ? 20 : 28)}px`,
                  } as CSSProperties)
                : undefined
            }
          >
            {cross
              ? permittedProjects.map((project) => (
                  <div key={project.id}>
                    <div className={styles.groupTitle}>
                      {project.code} {project.names[locale] || project.names.ja}{' '}
                      <Link to={`/projects/${project.id}/processes`}>
                        {t('openProject')}
                      </Link>
                    </div>
                    {table(
                      visible.filter((row) => row.projectId === project.id),
                    )}
                  </div>
                ))
              : groupedRows
                ? [...groupedRows].map(([group, groupRows]) => (
                    <div key={group}>
                      <div className={styles.groupTitle}>
                        {!group
                          ? t('none')
                          : settings.groupBy === 'status'
                            ? t(`statuses.${group}`)
                            : settings.groupBy === 'typeCode'
                              ? metadata.data?.processTypes.find(
                                  (type) => type.id === group,
                                )?.names[locale] ||
                                t('unavailableTarget', { ns: 'processDetail' })
                              : group
                                  .split(', ')
                                  .map(
                                    (id) =>
                                      metadata.data?.assignees?.find(
                                        (person) => person.id === id,
                                      )?.names[locale] ||
                                      t('unavailableTarget', {
                                        ns: 'processDetail',
                                      }),
                                  )
                                  .join(', ')}
                        {groupAggregate(groupRows)}
                      </div>
                      {table(groupRows)}
                    </div>
                  ))
                : table(visible)}
            {!alignedPanes && listFooter}
          </section>
          {alignedPanes && (
            <div
              role="separator"
              aria-label={t('paneDivider')}
              aria-orientation="vertical"
              aria-controls={listPaneId}
              aria-valuemin={listPaneLimits.min}
              aria-valuemax={listPaneLimits.max}
              aria-valuenow={shownListPaneRatio}
              aria-valuetext={`${shownListPaneRatio}%`}
              tabIndex={0}
              className={styles.paneSplitter}
              onPointerDown={(event) => {
                const container = panes
                if (!container) return
                event.preventDefault()
                const handle = event.currentTarget
                handle.setPointerCapture(event.pointerId)
                const move = (moveEvent: globalThis.PointerEvent) => {
                  const box = container.getBoundingClientRect()
                  const available = box.width - paneSplitterWidth
                  if (available <= 0) return
                  setPanesWidth(box.width)
                  // Keep the pointer on the splitter's center line.
                  const listWidth =
                    moveEvent.clientX - box.left - paneSplitterWidth / 2
                  setListPaneRatio(
                    clampListPaneRatio(
                      (listWidth / available) * 100,
                      listPaneRange(box.width),
                    ),
                  )
                }
                const finish = () => {
                  handle.removeEventListener('pointermove', move)
                  handle.removeEventListener('pointerup', finish)
                  handle.removeEventListener('pointercancel', finish)
                }
                handle.addEventListener('pointermove', move)
                handle.addEventListener('pointerup', finish)
                handle.addEventListener('pointercancel', finish)
              }}
              onKeyDown={(event) => {
                const next =
                  event.key === 'ArrowLeft'
                    ? shownListPaneRatio - 5
                    : event.key === 'ArrowRight'
                      ? shownListPaneRatio + 5
                      : event.key === 'Home'
                        ? listPaneLimits.min
                        : event.key === 'End'
                          ? listPaneLimits.max
                          : null
                if (next === null) return
                event.preventDefault()
                setListPaneRatio(clampListPaneRatio(next, listPaneLimits))
              }}
            />
          )}
          <section
            aria-label={t('gantt')}
            className={`${styles.pane} ${state.mode === 'list' ? styles.hidden : ''}`}
          >
            {state.startDate &&
              state.endDate &&
              validateDates(state.startDate, state.endDate) && (
                <Timeline
                  navigation={navigation}
                  showLabels={!alignedPanes}
                  fill
                  weekLabelMode={weekLabelMode}
                  onWeekLabelModeChange={setWeekLabelMode}
                  showWeekLabelModeSelector={false}
                  labelWidth={timelineSettings.labelWidth}
                  labelResizeDisabled={!preferences.data}
                  onLabelWidthChange={(labelWidth) =>
                    saveTimelineSettings({ ...timelineSettings, labelWidth })
                  }
                  labelColumnsId="processes-gantt"
                  labelColumns={[
                    { id: 'code', label: t('code'), minWidth: 110 },
                    {
                      id: 'name',
                      label: t('name'),
                      grow: true,
                      minWidth: nameMinWidth,
                    },
                    {
                      id: 'progress',
                      label: t('progress'),
                      minWidth: columnMinWidth({ kind: 'number' }),
                    },
                    { id: 'assignees', label: t('assignees') },
                  ].filter(({ id }) => timelineColumns.includes(id))}
                  labelControls={
                    <ColumnPicker
                      compact
                      label={t('ganttColumns')}
                      options={timelineColumnIds.map((column) => ({
                        id: column,
                        label: t(column),
                        required: column === 'name',
                      }))}
                      value={timelineColumnIds.filter((column) =>
                        timelineColumns.includes(column),
                      )}
                      defaultValue={defaultTimelineColumns}
                      disabled={!preferences.data}
                      disabledReason={preferencesReason}
                      saving={timelineQueue.saving}
                      onChange={(columns) =>
                        saveTimelineSettings({ ...timelineSettings, columns })
                      }
                    />
                  }
                  locale={display.locale}
                  dateFormat={display.dateFormat}
                  weekStartsOn={display.weekStartsOn}
                  rowHeight={display.rowHeight}
                  density={display.density}
                  height={display.density === 'compact' ? 520 : 480}
                  rows={timelineRows}
                  start={state.startDate}
                  end={state.endDate}
                  scale={scale}
                  isWorkingDay={workingDayPredicate(displayCalendar)}
                  compressHolidays={compress}
                  selectedIds={state.selectedIds}
                  onSelectionChange={(ids) => dispatch({ type: 'select', ids })}
                  onRowClick={(row, event) =>
                    openDirectDetail(row.id, undefined, event)
                  }
                  onRowActivate={(row, event) =>
                    openDirectDetail(row.id, undefined, event)
                  }
                  onRowDoubleClick={(row) => {
                    const process = rows.find(
                      (process) => process.id === row.id,
                    )
                    if (canEdit && process?.permissions?.canEdit)
                      openDirectDetail(row.id, 'edit')
                  }}
                  onRowContextMenu={(row) => openContext(row.id)}
                  onMove={editDate}
                  onResize={editDate}
                  scrollLeft={state.scroll.gantt.left}
                  scrollTop={state.scroll.gantt.top}
                  onScrollChange={({ scrollLeft, scrollTop }) =>
                    scrollPane('gantt', scrollLeft, scrollTop)
                  }
                  onVisibleRangeChange={visibleRange}
                  milestones={[
                    ...visible
                      .filter((row) => row.milestone && row.endDate)
                      .map((row) => ({
                        id: row.id,
                        rowId: row.id,
                        date: row.endDate,
                        label: row.name,
                      })),
                    ...(showKeyPlans
                      ? visible.flatMap((row) =>
                          (row.keyPlans ?? []).flatMap((plan) => [
                            {
                              id: `${plan.id}-start`,
                              rowId: row.id,
                              date: plan.startDate,
                              label: `${t(plan.source === 'generated' ? 'generatedKeyPlan' : 'manualKeyPlan')}: ${plan.names[locale] || plan.names.ja}`,
                            },
                            {
                              id: `${plan.id}-end`,
                              rowId: row.id,
                              date: plan.endDate,
                              label: `${t(plan.source === 'generated' ? 'generatedKeyPlan' : 'manualKeyPlan')}: ${plan.names[locale] || plan.names.ja}`,
                            },
                          ]),
                        )
                      : []),
                  ]}
                  renderOverlay={(context) => (
                    <ScheduleOverlay
                      {...context}
                      processes={visible}
                      baseline={versions.data?.items.find(
                        (version) => version.id === baselineId,
                      )}
                      drafts={(changes.data?.items ?? []).filter((change) =>
                        draftIds.includes(change.id),
                      )}
                      showDependencies={showDependencies}
                      plans={(plans.data ?? []).filter((plan) =>
                        selectedPlanIds.includes(plan.id),
                      )}
                      showKeyPlans={showKeyPlans}
                    />
                  )}
                />
              )}
          </section>
          {alignedPanes && (
            <div className={styles.alignedFooter}>{listFooter}</div>
          )}
        </div>
      )}
      <ApiFeedback
        preference
        error={modeQueue.error}
        onRetry={modeQueue.retry}
      />
      <ApiFeedback
        preference
        error={timelineQueue.error}
        onRetry={timelineQueue.retry}
      />
      <ApiFeedback
        preference
        error={columnQueue.error}
        onRetry={columnQueue.retry}
      />
      {state.drawerOpen && (
        <SearchDrawer
          filters={{ ...state.filters, baselineId: baselineId || undefined }}
          settings={{
            ...settings,
            timeline: timelineSettings,
            expandedIds: state.expandedIds,
            hierarchy: state.hierarchy,
          }}
          metadata={metadata.data}
          mode={state.mode}
          onClose={() => dispatch({ type: 'drawer', open: false })}
          onApply={apply}
        />
      )}
      {columnPicker && (
        <Dialog
          open
          title={t('columnLayout')}
          onClose={() => setColumnPicker(false)}
          footer={
            <>
              <SaveStatus saving={columnQueue.saving} />
              <Button onClick={() => setColumnPicker(false)}>
                {t('close')}
              </Button>
              <Button
                disabled={!preferences.data}
                disabledReason={preferencesReason}
                onClick={() => saveProcessColumns(settings.columns)}
              >
                {t('save')}
              </Button>
            </>
          }
        >
          {layoutColumns.map((column) => (
            <div className={styles.column} key={column.id}>
              <span className={styles.columnName}>
                {column.names?.[locale] || t(column.id)}
              </span>
              {settings.columns.includes(column.id) && (
                <>
                  <Button
                    aria-label={t('moveLeft', {
                      name: column.names?.[locale] || t(column.id),
                    })}
                    disabled={settings.columns.indexOf(column.id) <= 0}
                    disabledReason={t('common:disabledReasons.first')}
                    onClick={() => moveProcessColumn(column.id, -1)}
                  >
                    ←
                  </Button>
                  <Button
                    aria-label={t('moveRight', {
                      name: column.names?.[locale] || t(column.id),
                    })}
                    disabled={
                      settings.columns.indexOf(column.id) >=
                      settings.columns.length - 1
                    }
                    disabledReason={t('common:disabledReasons.last')}
                    onClick={() => moveProcessColumn(column.id, 1)}
                  >
                    →
                  </Button>
                  <ColumnWidthField
                    label={t('columnWidth', {
                      name: column.names?.[locale] || t(column.id),
                    })}
                    value={settings.columnWidths[column.id] ?? 140}
                    min={(() => {
                      const shown = columns.find(
                        (item) => item.key === column.id,
                      )
                      return shown ? columnMinWidth(shown) : minColumnWidth
                    })()}
                    onCommit={(width) =>
                      changeColumnWidths({
                        ...settings.columnWidths,
                        [column.id]: width,
                      })
                    }
                  />
                </>
              )}
            </div>
          ))}
          <ApiFeedback
            preference
            error={columnQueue.error}
            onRetry={columnQueue.retry}
          />
        </Dialog>
      )}
      {contextProcess && (
        <Dialog
          open
          title={`${contextProcess.code} ${contextProcess.name}`}
          onClose={() => setContextId(undefined)}
        >
          <Menu
            className={styles.contextMenu}
            aria-label={t('actions')}
            autoFocus
            disabledKeys={[
              ...(!contextEditable ? ['edit', 'duplicate'] : []),
              ...(!contextEditable || contextProtected ? ['dependency'] : []),
              ...(!contextDeletable ? ['delete'] : []),
              ...(!canEdit ||
              !contextProcess.permissions?.canSchedule ||
              contextProtected
                ? ['schedule']
                : []),
            ]}
            onAction={(key) => {
              setContextId(undefined)
              if (key === 'dependency')
                openChange([contextProcess.id], { initialDependency: true })
              else if (key === 'schedule') openChange([contextProcess.id])
              else if (
                key === 'edit' ||
                key === 'duplicate' ||
                key === 'delete'
              )
                openDirectDetail(contextProcess.id, key)
            }}
          >
            <MenuItem id="edit" textValue={t('edit')}>
              {t('edit')}
            </MenuItem>
            <MenuItem id="duplicate" textValue={t('duplicate')}>
              {t('duplicate')}
            </MenuItem>
            <MenuItem id="delete" textValue={t('delete')}>
              {t('delete')}
            </MenuItem>
            <MenuItem id="dependency" textValue={t('addDependency')}>
              {t('addDependency')}
            </MenuItem>
            <MenuItem id="schedule" textValue={t('schedule')}>
              {t('schedule')}
            </MenuItem>
          </Menu>
          {!contextEditable && (
            <p>
              {t(`common:disabledReasons.${cross ? 'readOnly' : 'permission'}`)}
            </p>
          )}
          {contextEditable && contextProtected && (
            <p>{t('common:disabledReasons.protected')}</p>
          )}
        </Dialog>
      )}
      {detailId && directDetail && (
        <aside
          ref={detailPanel}
          tabIndex={-1}
          className={styles.detailPanel}
          style={detailPosition}
          aria-label={t('detail')}
          onKeyDown={(event) => {
            if (
              event.key === 'Escape' &&
              !event.defaultPrevented &&
              event.target instanceof Node &&
              event.currentTarget.contains(event.target)
            ) {
              event.stopPropagation()
              closeDetail()
            }
          }}
        >
          <header className={styles.status}>
            <h2>{t('detail')}</h2>
            <Button onClick={closeDetail}>{t('close')}</Button>
          </header>
          {detail.isPending ? (
            <p role="status">{t('loading')}</p>
          ) : detail.error ? (
            <ApiFeedback
              error={detail.error}
              onRetry={() => void detail.refetch()}
            />
          ) : (
            detail.data && (
              <ProcessDetail
                key={`${detailId}-${detailAction?.revision ?? 'view'}`}
                initialAction={detailAction?.kind}
                readOnly={cross}
                process={detail.data}
                onClose={closeDetail}
                onChanged={() => void detail.refetch()}
              />
            )
          )}
        </aside>
      )}
      {detailId && !directDetail && (
        // Keep the dialog mounted while loading so closing restores the row menu.
        <Dialog open title={t('detail')} onClose={closeDetail}>
          {detail.isPending ? (
            <p role="status">{t('loading')}</p>
          ) : detail.error ? (
            <ApiFeedback
              error={detail.error}
              onRetry={() => void detail.refetch()}
            />
          ) : (
            detail.data && (
              <ProcessDetail
                modal
                readOnly={cross}
                process={detail.data}
                onClose={closeDetail}
                onChanged={() => void detail.refetch()}
              />
            )
          )}
        </Dialog>
      )}
      {showDeleted && !cross && primaryProject && (
        <DeletedProcesses
          key={primaryProject}
          projectId={primaryProject}
          canRestore={metadata.data?.canDelete === true}
          onClose={() => setShowDeleted(false)}
        />
      )}
      {creating && (
        <ProcessEditor
          projectId={primaryProject}
          onClose={() => setCreating(false)}
          onSaved={(process) => {
            setCreating(false)
            dispatch({ type: 'select', ids: [process.id] })
          }}
        />
      )}
      {changing && (
        <ChangeDialog
          projectId={primaryProject}
          processes={changing.processes}
          initialEdits={changing.edits}
          initialDependency={changing.initialDependency}
          initialMethod={changing.initialMethod}
          onClose={() => setChanging(undefined)}
          onAccepted={(change) => {
            setAccepted(change)
            setChanging(undefined)
          }}
        />
      )}
      {inline && state.mode === 'gantt' && metadata.data && selectedProcess && (
        <Dialog
          open
          dirty={inlineDirty}
          title={t(inline.field ?? 'inline')}
          onClose={() => setInline(undefined)}
        >
          <InlineProcessEdit
            process={selectedProcess}
            metadata={metadata.data}
            initialField={inline.field}
            onDirtyChange={setInlineDirty}
            onClose={() => setInline(undefined)}
          />
        </Dialog>
      )}
      {dependenciesOpen && (
        <Dialog
          open
          title={t('dependencies')}
          onClose={() => setDependenciesOpen(false)}
        >
          <CheckboxField
            label={t('dependencies')}
            checked={showDependencies}
            onChange={setShowDependencies}
          />
          {selectedProcess ? (
            <>
              <h3>{selectedProcess.name}</h3>
              <h4>{t('predecessor')}</h4>
              <ul>
                {selectedProcess.dependencies.map((id) => (
                  <li key={id}>
                    {rows.find((row) => row.id === id)?.name ?? id}
                  </li>
                ))}
              </ul>
              <h4>{t('successor')}</h4>
              <ul>
                {rows
                  .filter((row) =>
                    row.dependencies.includes(selectedProcess.id),
                  )
                  .map((row) => (
                    <li key={row.id}>{row.name}</li>
                  ))}
              </ul>
              {selectedProcess.dependencies.length === 0 &&
                !rows.some((row) =>
                  row.dependencies.includes(selectedProcess.id),
                ) && <p>{t('noDependencies')}</p>}
            </>
          ) : (
            <p>{t('selected', { count: 0 })}</p>
          )}
        </Dialog>
      )}
    </div>
  )
}
