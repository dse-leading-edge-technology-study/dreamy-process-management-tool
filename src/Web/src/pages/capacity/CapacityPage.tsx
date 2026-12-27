import { ReportButton } from '../../features/documents/ReportButton'
import { tableReport } from '../../features/documents/viewReport'
import type { TableView } from '../../shared/ui'
import { ProcessIcon } from '../../features/processes/ProcessIcon'
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import { RefreshCw } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  useApi,
  useProcessIcons,
  useCollectionPages,
  useSession,
  invalidateFresh,
  type Resource,
  type Process,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import { resourceOptions } from '../../shared/lib/resourceHierarchy'
import {
  addDays,
  formatPreferenceDate,
  toDateOnly,
} from '../../shared/lib/dateOnly'
import {
  Button,
  Card,
  ComboBoxField,
  DataTable,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  FilterBar,
  IconButton,
  ListPageHeader,
  SelectField,
  StatusBadge,
  Timeline,
} from '../../shared/ui'
import {
  capacityCellLabel,
  displayedContributions,
  capacityPeriodStart,
  capacityStatus,
  loadProjectCapacity,
  groupCapacity,
  nextCapacityPeriod,
  resourceScope,
  rollupResourceCapacity,
} from '../../features/capacity/capacity'
import { capacityReport } from '../../features/capacity/capacityReport'
import { CapacityChart } from './CapacityChart'
import styles from './capacity.module.css'

type SummaryRow = ReturnType<typeof groupCapacity>[number]
type Period = { startDate: string; endDate: string }
type Contribution = { row: SummaryRow; period: Period; resource: string }
function tooltipPlacement(target: HTMLElement) {
  const rect = target.getBoundingClientRect()
  const above = rect.bottom + 120 > window.innerHeight
  // No gap between the cell and the tooltip so the pointer can move onto it.
  return {
    left: Math.max(8, Math.min(rect.left, window.innerWidth - 248)),
    top: above ? rect.top : rect.bottom,
    above,
  }
}
type CellTooltip = {
  key: string
  lines: string[]
  left: number
  top: number
  above: boolean
  target: HTMLElement
}
const capacityStates = [
  'normal',
  'warning',
  'overload',
  'no-capacity',
  'unknown',
  'noData',
] as const
const statusMarks: Partial<Record<(typeof capacityStates)[number], string>> = {
  'no-capacity': '!',
  unknown: '?',
  noData: '—',
}

export default function CapacityPage() {
  const api = useApi()
  const queryClient = useQueryClient()
  const contributionView = useRef<TableView<Process>>(null)
  const navigate = useNavigate()
  const { t, i18n } = useTranslation('capacity')
  const [scale, setScale] = useState<'day' | 'week' | 'month'>('day')
  const [editedPeriod, setEditedPeriod] = useState<Period | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const resourceId = searchParams.get('selected') ?? ''
  const display = useDisplayPreferences()
  const projectId =
    searchParams.get('projectId') ??
    display.preferences?.capacityProjectId ??
    ''
  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams)
    // An explicitly empty projectId overrides a saved single-project default.
    if (value || key === 'projectId') next.set(key, value)
    else next.delete(key)
    setContribution(null)
    setSearchParams(next)
  }
  const [chartOverride, setChartType] = useState<'effort' | 'ratio'>()
  const chartType =
    chartOverride ?? display.preferences?.capacityChart ?? 'effort'
  const [expanded, setExpanded] = useState<string[]>([])
  const [contribution, setContribution] = useState<Contribution | null>(null)
  const [tooltip, setTooltip] = useState<CellTooltip | null>(null)
  const [filterState, setFilterState] = useState({ projectId, resourceId })
  if (
    filterState.projectId !== projectId ||
    filterState.resourceId !== resourceId
  ) {
    setFilterState({ projectId, resourceId })
    setContribution(null)
    setTooltip(null)
  }
  const tooltipRef = useRef<HTMLDivElement>(null)
  const hideTimer = useRef<number | undefined>(undefined)
  const tooltipId = useId()
  const tooltipTarget = tooltip?.target
  const cancelHide = () => window.clearTimeout(hideTimer.current)
  // A short delay lets the pointer travel from a cell onto its tooltip (WCAG 1.4.13).
  const hideSoon = () => {
    cancelHide()
    hideTimer.current = window.setTimeout(() => setTooltip(null), 120)
  }
  useEffect(() => cancelHide, [])
  useEffect(() => {
    if (!tooltipTarget) return
    let frame: number | undefined
    const follow = () => {
      if (frame !== undefined) return
      frame = window.requestAnimationFrame(() => {
        frame = undefined
        const rect = tooltipTarget.getBoundingClientRect()
        const bounds = tooltipTarget
          .closest('[role="region"]')
          ?.getBoundingClientRect()
        const outside =
          !tooltipTarget.isConnected ||
          (bounds !== undefined &&
            (rect.right <= bounds.left ||
              rect.left >= bounds.right ||
              rect.bottom <= bounds.top ||
              rect.top >= bounds.bottom))
        setTooltip((current) =>
          current?.target !== tooltipTarget
            ? current
            : outside
              ? null
              : { ...current, ...tooltipPlacement(tooltipTarget) },
        )
      })
    }
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTooltip(null)
    }
    window.addEventListener('scroll', follow, true)
    window.addEventListener('resize', follow)
    window.addEventListener('keydown', dismiss)
    return () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame)
      window.removeEventListener('scroll', follow, true)
      window.removeEventListener('resize', follow)
      window.removeEventListener('keydown', dismiss)
    }
  }, [tooltipTarget])
  const showTooltip = (target: HTMLElement, key: string, lines: string[]) => {
    cancelHide()
    if (contribution) return
    setTooltip({ key, lines, target, ...tooltipPlacement(target) })
  }
  const projects = useCollectionPages('projects')
  const resources = useCollectionPages('resources', { limit: 1000 })
  const [refreshing, setRefreshing] = useState(false)
  const refreshInProgress = useRef(false)
  const icons = useProcessIcons(!!contribution)
  const processIds = contribution?.row.processIds ?? []
  const processes = useQuery({
    queryKey: ['workspace', 'capacity', 'contributing-processes', processIds],
    enabled: processIds.length > 0,
    queryFn: async ({ signal }) => {
      const items: Awaited<ReturnType<typeof api.list<'processes'>>>['items'] =
        []
      let cursor: string | undefined
      do {
        const page = await api.list(
          'processes',
          {
            conditions: processIds.map((id) => ({
              field: 'id',
              operator: 'eq',
              value: id,
            })),
            conjunction: 'or',
            cursor,
          },
          signal,
        )
        items.push(...page.items)
        cursor = page.nextCursor ?? undefined
      } while (cursor)
      return items
    },
  })
  const session = useSession()
  const today = toDateOnly(new Date(), display.timeZone)
  const period = useMemo(
    () =>
      editedPeriod ?? {
        startDate: today,
        endDate: addDays(today, 27),
      },
    [editedPeriod, today],
  )
  const { startDate, endDate } = period
  const completePeriod = Boolean(startDate && endDate)
  const invalidDates = completePeriod && endDate < startDate
  const canLoad =
    !display.isPending &&
    !display.error &&
    projects.isSuccess &&
    completePeriod &&
    !invalidDates
  const selectedProjectIds = (projects.data ?? [])
    .filter((project) => !projectId || project.id === projectId)
    .map((project) => project.id)
  const query = useQuery({
    queryKey: [
      'workspace',
      'capacity',
      'cross-project',
      selectedProjectIds,
      period,
    ],
    queryFn: ({ signal }) =>
      loadProjectCapacity(api, selectedProjectIds, period, signal),
    enabled: canLoad && resources.isSuccess && !refreshing,
  })
  const refreshCapacity = async () => {
    if (refreshInProgress.current) return
    refreshInProgress.current = true
    setRefreshing(true)
    try {
      await queryClient.cancelQueries({
        queryKey: ['workspace', 'capacity', 'cross-project'],
      })
      const [updatedProjects, updatedResources] = await Promise.all([
        projects.refetch(),
        resources.refetch(),
      ])
      if (
        !updatedProjects.isSuccess ||
        !updatedResources.isSuccess ||
        !completePeriod ||
        invalidDates
      )
        return
      const projectIds = updatedProjects.data
        .filter((project) => !projectId || project.id === projectId)
        .map((project) => project.id)
      await invalidateFresh(queryClient, {
        queryKey: [
          'workspace',
          'capacity',
          'cross-project',
          projectIds,
          period,
        ],
        exact: true,
        refetchType: 'none',
      })
    } finally {
      refreshInProgress.current = false
      setRefreshing(false)
    }
  }
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const resourceChoices = useMemo(
    () =>
      resourceOptions(resources.data ?? []).map(({ code, names }) => ({
        value: code,
        label: names[locale],
      })),
    [resources.data, locale],
  )
  const weekStartsOn = query.data?.policy?.weekStartsOn ?? display.weekStartsOn
  const rolledUp = useMemo(
    () => rollupResourceCapacity(query.data?.items ?? [], resources.data ?? []),
    [query.data?.items, resources.data],
  )
  const { resourcesById, cellsByResource, childrenByParent } = useMemo(() => {
    const activeResources = resources.data ?? []
    const scope = resourceId ? resourceScope(activeResources, resourceId) : null
    const rows = groupCapacity(
      scope ? rolledUp.filter((row) => scope.has(row.resourceId)) : rolledUp,
      scale,
      period,
      weekStartsOn,
    )
    const resourcesById = new Map(
      activeResources.map((resource) => [resource.id, resource]),
    )
    const cellsByResource = new Map<string, Map<string, SummaryRow[]>>()
    for (const row of rows) {
      let cells = cellsByResource.get(row.resourceId)
      if (!cells) {
        cells = new Map()
        cellsByResource.set(row.resourceId, cells)
      }
      const bucket = cells.get(row.date)
      if (bucket) bucket.push(row)
      else cells.set(row.date, [row])
    }
    const visibleIds = new Set(cellsByResource.keys())
    for (const id of cellsByResource.keys()) {
      let parent = resourcesById.get(id)?.parentId
      while (
        parent &&
        (!scope || scope.has(parent)) &&
        !visibleIds.has(parent)
      ) {
        visibleIds.add(parent)
        parent = resourcesById.get(parent)?.parentId
      }
    }
    const childrenByParent = new Map<string | null, Resource[]>()
    for (const resource of activeResources) {
      if (!visibleIds.has(resource.id)) continue
      const parent =
        resource.parentId && visibleIds.has(resource.parentId)
          ? resource.parentId
          : null
      const children = childrenByParent.get(parent)
      if (children) children.push(resource)
      else childrenByParent.set(parent, [resource])
    }
    return { resourcesById, cellsByResource, childrenByParent }
  }, [resources.data, resourceId, rolledUp, scale, period, weekStartsOn])
  const localeName = (entity: Pick<Resource, 'name' | 'names'>) =>
    entity.names?.[locale] || entity.name
  const timelineRows = useMemo(() => {
    const branch = (
      parent: string | null,
      depth: number,
    ): {
      id: string
      label: string
      depth: number
      start: null
      end: null
    }[] =>
      (childrenByParent.get(parent) ?? []).flatMap((resource) => [
        {
          id: resource.id,
          label: resource.names?.[locale] || resource.name,
          depth,
          start: null,
          end: null,
        },
        ...(expanded.includes(resource.id)
          ? branch(resource.id, depth + 1)
          : []),
      ])
    return branch(null, 0)
  }, [childrenByParent, expanded, locale])
  const chartRows = useMemo(
    () =>
      (resourceId ? [resourceId] : timelineRows.map((row) => row.id)).flatMap(
        (id) => [...(cellsByResource.get(id)?.values() ?? [])].flat(),
      ),
    [cellsByResource, resourceId, timelineRows],
  )
  const depths = new Map(timelineRows.map((row) => [row.id, row.depth]))
  const chartDate = useCallback(
    (date: string) => formatPreferenceDate(date, display.dateFormat),
    [display.dateFormat],
  )
  const formatter = useMemo(
    () =>
      new Intl.NumberFormat(display.numberFormat === 'en' ? 'en-US' : 'ja-JP', {
        maximumFractionDigits: 2,
      }),
    [display.numberFormat],
  )
  const number = (value: number | null) =>
    value === null ? '—' : formatter.format(value)
  const periodLabel = ({ startDate, endDate }: Period) =>
    startDate === endDate
      ? display.formatDate(startDate)
      : `${display.formatDate(startDate)} – ${display.formatDate(endDate)}`
  const statusOf = (row: SummaryRow) =>
    capacityStatus(row.capacity, row.demand, query.data?.policy)
  const ratioLabel = (ratio: number | null) =>
    ratio === null ? '—' : `${number(ratio)}%`
  const canManageResources = session.data?.user?.roles.includes('admin')
  const selected = contribution?.row
  const missingLabel = (item: SummaryRow) => {
    const count = item.contributions?.filter((entry) => entry.incomplete).length
    return count ? t('missingEffort', { count }) : ''
  }
  const breakdown = displayedContributions(selected)
  const selectedStatus = selected && statusOf(selected)
  const remaining =
    selected?.capacity != null && selected.demand != null
      ? selected.capacity - selected.demand
      : null

  return (
    <div className={styles.page}>
      <ListPageHeader
        title={t('title')}
        filters={
          <FilterBar className={styles.filters}>
            <SelectField
              className={styles.project}
              label={t('project')}
              value={projectId || 'all'}
              onChange={(value) => {
                setFilter('projectId', value === 'all' ? '' : value)
              }}
              options={[
                { value: 'all', label: t('allProjects') },
                ...(projectId &&
                projects.isSuccess &&
                !selectedProjectIds.length
                  ? [
                      {
                        value: projectId,
                        label: t('unavailableProject'),
                        disabled: true,
                      },
                    ]
                  : []),
                ...(projects.data ?? []).map((project) => ({
                  value: project.id,
                  label: localeName(project),
                })),
              ]}
            />
            <ComboBoxField
              label={t('resource')}
              value={resourceId}
              emptyLabel={t('all')}
              onChange={(value) => setFilter('selected', value)}
              options={resourceChoices}
            />
            <SelectField
              className={styles.scale}
              label={t('scale')}
              value={scale}
              onChange={(value) => {
                if (value === 'day' || value === 'week' || value === 'month')
                  setScale(value)
              }}
              options={(['day', 'week', 'month'] as const).map((value) => ({
                value,
                label: t(value),
              }))}
            />
            <SelectField
              className={styles.chartType}
              label={t('chartType')}
              value={chartType}
              onChange={(value) => {
                if (value === 'effort' || value === 'ratio') setChartType(value)
              }}
              options={[
                { value: 'effort', label: t('effort') },
                { value: 'ratio', label: t('ratioChart') },
              ]}
            />
            <Field
              label={t('startDate')}
              type="date"
              value={startDate}
              onChange={(startDate) =>
                setEditedPeriod({ ...period, startDate })
              }
              error={editedPeriod && !startDate ? t('requiredDate') : undefined}
            />
            <Field
              label={t('endDate')}
              type="date"
              value={endDate}
              onChange={(endDate) => setEditedPeriod({ ...period, endDate })}
              error={
                invalidDates
                  ? t('invalidDates')
                  : editedPeriod && !endDate
                    ? t('requiredDate')
                    : undefined
              }
            />
          </FilterBar>
        }
        actions={
          <>
            <IconButton
              className={styles.refresh}
              label={t('refresh')}
              onClick={() => void refreshCapacity()}
              pending={query.isFetching || refreshing}
              disabled={!canLoad}
              disabledReason={t('common:disabledReasons.date')}
            >
              {!query.isFetching && !refreshing && (
                <RefreshCw size={16} aria-hidden="true" />
              )}
            </IconButton>
            <ReportButton
              compact
              name="capacity"
              scope={JSON.stringify([
                projectId,
                resourceId,
                scale,
                period,
                expanded,
                query.dataUpdatedAt,
                resources.dataUpdatedAt,
              ])}
              empty={!canLoad || !query.isSuccess || !timelineRows.length}
              unavailable={
                projects.isError ||
                resources.isError ||
                query.isError ||
                !!display.error
              }
              busy={query.isFetching || refreshing}
              read={() =>
                capacityReport({
                  timelineRows,
                  cellsByResource,
                  period,
                  scale,
                  projectIds: selectedProjectIds,
                  calculatedAt: query.data?.calculatedAt,
                  periodLabel,
                  statusOf,
                  t,
                })
              }
            />
            {canManageResources && (
              <Button onClick={() => navigate('/resources')}>
                {t('settings')}
              </Button>
            )}
            <ul className={styles.legend} aria-label={t('legend')}>
              {capacityStates.map((status) => (
                <li key={status} data-load={status}>
                  {statusMarks[status] && (
                    <strong aria-hidden="true">{statusMarks[status]} </strong>
                  )}
                  {t(status)}
                </li>
              ))}
            </ul>
          </>
        }
      />
      {!projects.isError &&
        !resources.isError &&
        (display.isPending ||
          projects.isPending ||
          resources.isPending ||
          (canLoad && query.isPending)) && <p role="status">{t('loading')}</p>}
      {display.error && (
        <ErrorState
          onRetry={() =>
            void invalidateFresh(queryClient, { queryKey: ['preferences'] })
          }
        />
      )}
      {(projects.isError ||
        resources.isError ||
        (canLoad && query.isError)) && (
        <ErrorState onRetry={() => void refreshCapacity()} />
      )}
      {canLoad && query.data && resources.isSuccess && (
        <Card className={styles.timelineCard}>
          <CapacityChart
            rows={chartRows}
            type={chartType}
            axis={display.preferences?.capacityAxis}
            scale={scale}
            period={period}
            label={t(chartType === 'ratio' ? 'ratioChart' : 'effortChart')}
            getResourceLabel={(id) => {
              const resource = resourcesById.get(id)
              return resource ? localeName(resource) : id
            }}
            demandLabel={t('demand')}
            capacityLabel={t('capacity')}
            noCapacityLabel={t('no-capacity')}
            formatDate={chartDate}
          />
          {timelineRows.length === 0 ? (
            <EmptyState />
          ) : (
            <Timeline
              rows={timelineRows}
              fill
              rowHeight={display.rowHeight}
              regionLabel={t('title')}
              start={startDate}
              end={endDate}
              scale={scale}
              locale={display.locale}
              dateFormat={display.dateFormat}
              weekStartsOn={weekStartsOn}
              density={display.density}
              allowIsoWeekLabels={weekStartsOn === 1}
              labelColumnsId="capacity-gantt"
              labelColumns={[{ id: 'resource', label: t('resource') }]}
              renderRowLabel={(row) => (
                <div
                  className={styles.resource}
                  style={{
                    paddingInlineStart: (depths.get(row.id) ?? 0) * 16,
                  }}
                >
                  {childrenByParent.has(row.id) ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-expanded={expanded.includes(row.id)}
                      onClick={() =>
                        setExpanded((current) =>
                          current.includes(row.id)
                            ? current.filter((key) => key !== row.id)
                            : [...current, row.id],
                        )
                      }
                    >
                      <span aria-hidden="true">
                        {expanded.includes(row.id) ? '−' : '+'}{' '}
                      </span>
                      {row.label}
                    </Button>
                  ) : (
                    <span title={row.label}>{row.label}</span>
                  )}
                </div>
              )}
              renderTrack={(row, { firstDate, lastDate, position }) => {
                const cells = cellsByResource.get(row.id)
                const result = []
                for (
                  let date = capacityPeriodStart(
                    firstDate,
                    scale,
                    weekStartsOn,
                  );
                  date <= lastDate;
                ) {
                  const next = nextCapacityPeriod(date, scale)
                  const from = date < startDate ? startDate : date
                  const to = next > endDate ? endDate : addDays(next, -1)
                  const cellPeriod = { startDate: from, endDate: to }
                  const left = position(from)
                  const width = position(addDays(to, 1)) - left
                  const bucket = cells?.get(date)
                  const label = `${row.label} · ${periodLabel(cellPeriod)}`
                  result.push(
                    <div
                      key={date}
                      className={styles.bucket}
                      style={{ left, width }}
                    >
                      {bucket?.length ? (
                        bucket.map((item) => {
                          const { status, ratio } = statusOf(item)
                          const value =
                            ratio === null ? t(status) : ratioLabel(ratio)
                          const missing = missingLabel(item)
                          const accessibleLabel = `${label} · ${item.unit} · ${value}${ratio === null ? '' : ` · ${t(status)}`}${missing ? ' · ' + missing : ''}`
                          const cellText =
                            ratio === null
                              ? (statusMarks[status] ?? '·')
                              : capacityCellLabel(ratio)
                          const tooltipKey = `${row.id}|${date}|${item.unit}`
                          const tooltipLines = () => [
                            `${label} · ${item.unit}`,
                            `${t('ratio')}: ${ratioLabel(ratio)}`,
                            `${t('demand')}: ${number(item.demand)}`,
                            `${t('capacity')}: ${number(item.capacity)}`,
                            `${t('status')}: ${t(status)}`,
                            ...(missing ? [missing] : []),
                          ]
                          const tint =
                            ratio === null
                              ? 16
                              : 8 + Math.min(150, Math.max(0, ratio)) * 0.19
                          return (
                            <button
                              key={item.unit}
                              type="button"
                              data-load={status}
                              data-incomplete={missing ? true : undefined}
                              className={styles.cell}
                              style={
                                { '--load-tint': `${tint}%` } as CSSProperties
                              }
                              data-long={cellText.length > 4 ? '' : undefined}
                              aria-label={accessibleLabel}
                              aria-describedby={
                                tooltip?.key === tooltipKey
                                  ? tooltipId
                                  : undefined
                              }
                              onMouseEnter={(event) =>
                                showTooltip(
                                  event.currentTarget,
                                  tooltipKey,
                                  tooltipLines(),
                                )
                              }
                              onMouseLeave={(event) => {
                                if (
                                  !(
                                    event.relatedTarget instanceof Node &&
                                    tooltipRef.current?.contains(
                                      event.relatedTarget,
                                    )
                                  ) &&
                                  document.activeElement !== event.currentTarget
                                )
                                  hideSoon()
                              }}
                              onFocus={(event) =>
                                showTooltip(
                                  event.currentTarget,
                                  tooltipKey,
                                  tooltipLines(),
                                )
                              }
                              onBlur={(event) => {
                                if (!event.currentTarget.matches(':hover'))
                                  setTooltip(null)
                              }}
                              onClick={() => {
                                cancelHide()
                                setTooltip(null)
                                setContribution({
                                  row: item,
                                  period: cellPeriod,
                                  resource: row.label,
                                })
                              }}
                            >
                              {cellText}
                            </button>
                          )
                        })
                      ) : (
                        <span
                          className={styles.cell}
                          data-load="noData"
                          role="img"
                          aria-label={`${label} · ${t('noData')}`}
                        >
                          {statusMarks.noData}
                        </span>
                      )}
                    </div>,
                  )
                  date = next
                }
                return result
              }}
            />
          )}
          <div className={styles.footer}>
            {timelineRows.length > 0 && <p>{t('cellValue')}</p>}
            {chartRows.some((row) =>
              row.contributions?.some((entry) => entry.incomplete),
            ) && <p>{t('partialLegend')}</p>}
            {query.data.calculatedAt && (
              <p className={styles.calculatedAt}>
                {t('calculatedAt')}:{' '}
                {display.formatDateTime(query.data.calculatedAt)}
              </p>
            )}
          </div>
        </Card>
      )}
      {tooltip &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            className={styles.tooltip}
            style={{
              left: tooltip.left,
              top: tooltip.top,
              transform: tooltip.above ? 'translateY(-100%)' : undefined,
            }}
            onMouseEnter={cancelHide}
            onMouseLeave={(event) => {
              if (
                !(
                  event.relatedTarget instanceof Node &&
                  tooltip.target.contains(event.relatedTarget)
                ) &&
                document.activeElement !== tooltip.target
              )
                hideSoon()
            }}
          >
            {tooltip.lines.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>,
          document.body,
        )}
      <Drawer
        title={t('contribution')}
        open={contribution !== null}
        onClose={() => setContribution(null)}
      >
        {contribution && selected && selectedStatus && (
          <dl className={styles.details}>
            {(
              [
                ['resource', contribution.resource],
                ['period', periodLabel(contribution.period)],
                ['unit', selected.unit],
                ['capacity', number(selected.capacity)],
                ['demand', number(selected.demand)],
                ['remaining', number(remaining)],
                ['ratio', ratioLabel(selectedStatus.ratio)],
                ['status', t(selectedStatus.status)],
                [
                  'exceeded',
                  number(remaining === null ? null : Math.max(0, -remaining)),
                ],
                ['count', number(selected.processIds.length)],
              ] as const
            ).map(([key, value]) => (
              <div key={key}>
                <dt>{t(key)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {selected && missingLabel(selected) && <p>{missingLabel(selected)}</p>}
        {selected?.capacity === null && (
          <p>
            {t(canManageResources ? 'capacityUnsetAdmin' : 'capacityUnset')}
          </p>
        )}
        {!!selected?.processIds.length && processes.isSuccess && (
          <ReportButton
            name="capacity-processes"
            scope={JSON.stringify([
              selected.resourceId,
              selected.date,
              selected.unit,
              processes.dataUpdatedAt,
            ])}
            empty={!processes.data?.length}
            busy={processes.isFetching}
            read={() => ({
              ...tableReport(
                contributionView.current,
                (process) => process.projectId,
                {
                  status: (process) => t(`processStatuses.${process.status}`),
                  projectId: (process) => {
                    const project = projects.data?.find(
                      (item) => item.id === process.projectId,
                    )
                    return project
                      ? localeName(project)
                      : t('unavailableProject')
                  },
                },
              ),
              calculatedAt: query.data?.calculatedAt,
            })}
          />
        )}
        {selected?.processIds.length ? (
          processes.isError ? (
            <ErrorState onRetry={() => void processes.refetch()} />
          ) : processes.isPending ? (
            <p role="status">{t('loading')}</p>
          ) : (
            <DataTable
              viewRef={contributionView}
              tableId="capacity"
              rows={(processes.data ?? []).filter((process) =>
                selected.processIds.includes(process.id),
              )}
              rowKey={(process) => process.id}
              onRowClick={(process) =>
                navigate(
                  `/projects/${encodeURIComponent(process.projectId)}/processes/${encodeURIComponent(process.id)}`,
                )
              }
              columns={[
                {
                  key: 'projectId',
                  kind: 'name',
                  label: t('project'),
                  render: (process) => {
                    const project = projects.data?.find(
                      (item) => item.id === process.projectId,
                    )
                    return project
                      ? localeName(project)
                      : t('unavailableProject')
                  },
                },
                { key: 'code', label: t('code'), kind: 'code' },
                {
                  key: 'name',
                  label: t('name'),
                  kind: 'name',
                  prefix: (process) => (
                    <ProcessIcon process={process} catalog={icons.data} />
                  ),
                  render: localeName,
                },
                {
                  key: 'effort',
                  kind: 'number',
                  label: t('effort'),
                  render: (process) =>
                    number(breakdown.get(process.id) ?? null),
                },
                {
                  key: 'status',
                  kind: 'status',
                  label: t('status'),
                  render: (process) => (
                    <StatusBadge
                      status={process.status}
                      label={t(`processStatuses.${process.status}`)}
                    />
                  ),
                },
              ]}
            />
          )
        ) : (
          <EmptyState />
        )}
      </Drawer>
    </div>
  )
}
