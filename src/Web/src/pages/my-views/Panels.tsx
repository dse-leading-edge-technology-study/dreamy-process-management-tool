import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  useApi,
  useCollectionPages,
  type MyView,
  type Project,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences, useMediaQuery } from '../../shared/hooks'
import { resourceOptions } from '../../shared/lib/resourceHierarchy'
import {
  Button,
  Card,
  ComboBoxField,
  EmptyState,
  ErrorState,
  SelectField,
} from '../../shared/ui'
import {
  loadProjectCapacity,
  capacityStatus,
} from '../../features/capacity/capacity'
import { CapacityChart } from '../capacity/CapacityChart'
import { ProcessTable } from './ProcessTable'
import { resourceLoad } from './load'
import styles from './myViews.module.css'

export function Panels({
  view,
  projects,
  today,
  onResource,
}: {
  view: MyView
  projects: Map<string, Project>
  today: string
  onResource: (id: string) => void
}) {
  const api = useApi()
  const { t } = useTranslation('myViews')
  const display = useDisplayPreferences()
  const { panels, startDate, endDate, resourceId } = view
  const sideBySide = useMediaQuery('(min-width: 1280px)') && view.columns === 2
  const period = { startDate, endDate }
  const projectIds = [...projects.keys()]
  const loadPanel = panels.find(
    (panel) => panel === 'load' || panel === 'contributors',
  )
  const [selection, setSelection] = useState<string>()
  const processes = useCollectionPages(
    'processes',
    { projectIds, ...period, limit: 1000 },
    panels.some((panel) => panel !== 'load'),
  )
  const rows = (processes.data ?? []).filter(
    (row) =>
      !row.deletedAt &&
      projects.has(row.projectId) &&
      row.startDate <= endDate &&
      row.endDate >= startDate,
  )
  const resources = useCollectionPages(
    'resources',
    { limit: 1000 },
    !!loadPanel,
  )
  const active = useMemo(
    () =>
      (resources.data ?? []).filter(
        (row) =>
          !row.deletedAt && (!row.projectId || projects.has(row.projectId)),
      ),
    [resources.data, projects],
  )
  const options = useMemo(
    () =>
      resourceOptions(active).map(({ code, names }) => ({
        value: code,
        label: names[display.language],
      })),
    [active, display.language],
  )
  const missing =
    resourceId && !options.some((item) => item.value === resourceId)
  const capacity = useQuery({
    queryKey: ['workspace', 'capacity', 'cross-project', projectIds, period],
    enabled: !!loadPanel && resources.isSuccess && !missing,
    queryFn: ({ signal }) =>
      loadProjectCapacity(api, projectIds, period, signal),
  })
  const load = useMemo(
    () => resourceLoad(capacity.data?.items ?? [], active, resourceId),
    [capacity.data, active, resourceId],
  )
  const { peak } = load
  const key = (row: { date: string; unit: string }) =>
    JSON.stringify([row.date, row.unit])
  const point =
    selection === undefined
      ? peak
      : load.rows.find((row) => key(row) === selection)
  const contributing = new Set(
    point ? point.processIds : load.rows.flatMap((row) => row.processIds),
  )
  const label = (id: string) =>
    options.find((item) => item.value === id)?.label ?? ''
  const format = (value: number | null) =>
    value === null
      ? '—'
      : display.formatNumber(value, { maximumFractionDigits: 2 })
  const dailyOptions = load.rows.map((row) => {
    const { status, ratio } = capacityStatus(
      row.capacity,
      row.demand,
      capacity.data?.policy,
    )
    return {
      value: key(row),
      label: [
        display.formatDate(row.date),
        t('capacity:' + status),
        ratio === null ? '' : format(ratio) + '%',
        format(row.demand) + ' / ' + format(row.capacity) + ' ' + row.unit,
      ]
        .filter(Boolean)
        .join(' · '),
    }
  })
  const resourceControl = resources.isSuccess && (
    <>
      <div className={styles.controls}>
        <ComboBoxField
          label={t('resource')}
          options={options}
          value={missing ? '' : resourceId}
          emptyLabel={missing ? t('missing') : t('peak')}
          onChange={onResource}
        />
        {peak && !missing && capacity.isSuccess && (
          <SelectField
            native
            label={t('date')}
            options={[{ value: 'all', label: t('allDays') }, ...dailyOptions]}
            value={point ? key(point) : 'all'}
            onChange={setSelection}
          />
        )}
        {point && !missing && capacity.isSuccess && (
          <Button size="sm" variant="ghost" onClick={() => setSelection('all')}>
            {t('clearDay')}
          </Button>
        )}
      </div>
      {missing && (
        <div role="alert">
          {t('noResource')}{' '}
          <Button onClick={() => onResource('')}>
            {t('common:clearFilters')}
          </Button>
        </div>
      )}
    </>
  )
  const loading = <p role="status">{t('common:loading')}</p>
  const processTable = (panel: 'processes' | 'warnings' | 'contributors') =>
    processes.isError ? (
      <ErrorState onRetry={() => void processes.refetch()} />
    ) : processes.isPending ? (
      loading
    ) : (
      <ProcessTable
        key={panel === 'contributors' ? selection : panel}
        panel={panel}
        compact={sideBySide}
        projects={projects}
        today={today}
        processes={
          panel === 'contributors'
            ? rows.filter((row) => contributing.has(row.id))
            : rows
        }
      />
    )
  const content = (panel: 'load' | 'contributors') => {
    if (resources.isError)
      return <ErrorState onRetry={() => void resources.refetch()} />
    if (resources.isPending) return loading
    if (missing) return panel === loadPanel ? null : <p>{t('noResource')}</p>
    if (capacity.isError)
      return <ErrorState onRetry={() => void capacity.refetch()} />
    if (capacity.isPending) return loading
    if (!peak) return <EmptyState />
    if (panel === 'contributors')
      return (
        <>
          <p className={styles.context}>
            {label(peak.resourceId)} ·{' '}
            {point
              ? display.formatDate(point.date) + ' · ' + point.unit
              : t('allDays')}
          </p>
          {processTable(panel)}
        </>
      )
    return (
      <CapacityChart
        rows={load.rows}
        type="effort"
        scale="day"
        period={period}
        label={t('capacity:effortChart')}
        getResourceLabel={label}
        demandLabel={t('capacity:demand')}
        capacityLabel={t('capacity:capacity')}
        noCapacityLabel={t('capacity:no-capacity')}
        formatDate={display.formatDate}
        onSelect={(row) => setSelection(key(row))}
      />
    )
  }
  return (
    <div className={styles.grid} data-columns={sideBySide ? 2 : 1}>
      {panels.map((panel) => (
        <Card
          key={panel}
          title={t(panel)}
          className={styles.panel}
          actions={
            panel === loadPanel && peak && capacity.isSuccess && !missing ? (
              <Link
                to={
                  '/capacity?' +
                  new URLSearchParams({
                    selected: peak.resourceId,
                    projectId: view.projectId,
                  })
                }
              >
                {t('openLoad')}
              </Link>
            ) : undefined
          }
        >
          {panel === loadPanel && resourceControl}
          {panel === 'load' || panel === 'contributors'
            ? content(panel)
            : processTable(panel)}
        </Card>
      ))}
    </div>
  )
}
