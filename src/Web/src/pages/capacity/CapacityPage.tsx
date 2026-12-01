import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import {
  useApi,
  useCollection,
  useSession,
  type CapacityResult,
  type Resource,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  Button,
  Card,
  DataTable,
  Drawer,
  ErrorState,
  Field,
  PageHeader,
  SelectField,
  StatusBadge,
  Toolbar,
} from '../../shared/ui'
import {
  capacityStatus,
  groupCapacity,
  resourceScope,
} from '../../features/capacity/capacity'
import styles from './capacity.module.css'

type SummaryRow = ReturnType<typeof groupCapacity>[number]
function ResourceBranch({
  resource,
  resources,
  rows,
  expanded,
  toggle,
  showContributions,
  policy,
  display,
  depth = 0,
}: {
  resource: Resource
  resources: Resource[]
  rows: SummaryRow[]
  expanded: string[]
  toggle: (id: string) => void
  showContributions: (row: SummaryRow) => void
  policy: CapacityResult['policy']
  display: ReturnType<typeof useDisplayPreferences>
  depth?: number
}) {
  const { t, i18n } = useTranslation('capacity')
  const children = resources.filter((item) => item.parentId === resource.id)
  const ownRows = rows.filter((row) => row.resourceId === resource.id)
  const open = expanded.includes(resource.id)
  const number = (value: number | null) =>
    value === null
      ? '—'
      : display.formatNumber(value, { maximumFractionDigits: 2 })
  return (
    <section
      className={styles.branch}
      style={{ marginInlineStart: depth ? 16 : 0 }}
    >
      <header className={styles.branchHeader}>
        {children.length > 0 ? (
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={open}
            onClick={() => toggle(resource.id)}
          >
            {open ? '−' : '+'}{' '}
            {resource.names?.[i18n.resolvedLanguage === 'en' ? 'en' : 'ja'] ||
              resource.name}
          </Button>
        ) : (
          <h2>
            {resource.names?.[i18n.resolvedLanguage === 'en' ? 'en' : 'ja'] ||
              resource.name}
          </h2>
        )}
      </header>
      {ownRows.length > 0 && (
        <DataTable
          rows={ownRows}
          rowKey={(row) => `${row.resourceId}:${row.date}:${row.unit}`}
          columns={[
            {
              key: 'date',
              label: t('period'),
              render: (row) => display.formatDate(row.date),
            },
            { key: 'unit', label: t('unit') },
            {
              key: 'capacity',
              label: t('capacity'),
              render: (row) => number(row.capacity),
            },
            {
              key: 'demand',
              label: t('demand'),
              render: (row) => number(row.demand),
            },
            {
              key: 'remaining',
              label: t('remaining'),
              render: (row) =>
                number(
                  row.capacity === null || row.demand === null
                    ? null
                    : row.capacity - row.demand,
                ),
            },
            {
              key: 'ratio',
              label: t('ratio'),
              render: (row) => {
                const state = capacityStatus(row.capacity, row.demand, policy)
                return (
                  <StatusBadge
                    status={
                      state.status === 'no-capacity' ||
                      state.status === 'overload'
                        ? 'error'
                        : state.status === 'warning'
                          ? 'warning'
                          : 'info'
                    }
                    label={
                      state.ratio === null
                        ? t(state.status)
                        : `${number(state.ratio)}% · ${t(state.status)}`
                    }
                  />
                )
              },
            },
            {
              key: 'exceeded',
              label: t('exceeded'),
              render: (row) =>
                number(
                  row.capacity === null || row.demand === null
                    ? null
                    : Math.max(0, row.demand - row.capacity),
                ),
            },
            {
              key: 'processIds',
              label: t('contribution'),
              render: (row) => (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => showContributions(row)}
                  disabled={row.processIds.length === 0}
                  disabledReason={t('common:disabledReasons.noContributions')}
                >
                  {t('contribution')} ({row.processIds.length})
                </Button>
              ),
            },
          ]}
        />
      )}
      {open &&
        children.map((child) => (
          <ResourceBranch
            key={child.id}
            resource={child}
            resources={resources}
            rows={rows}
            expanded={expanded}
            toggle={toggle}
            showContributions={showContributions}
            policy={policy}
            display={display}
            depth={depth + 1}
          />
        ))}
    </section>
  )
}

export default function CapacityPage() {
  const { id = '' } = useParams()
  const api = useApi(),
    navigate = useNavigate()
  const { t, i18n } = useTranslation('capacity')
  const [scale, setScale] = useState<'day' | 'week' | 'month'>('day')
  const [period, setPeriod] = useState({ startDate: '', endDate: '' })
  const [resourceId, setResourceId] = useState('')
  const [expanded, setExpanded] = useState<string[]>([])
  const [contribution, setContribution] = useState<SummaryRow | null>(null)
  const resources = useCollection('resources')
  const processes = useCollection('processes', { projectId: id })
  const session = useSession()
  const display = useDisplayPreferences()
  const invalidDates = Boolean(
    period.startDate && period.endDate && period.endDate < period.startDate,
  )
  const filters = {
    startDate: period.startDate || undefined,
    endDate: period.endDate || undefined,
  }
  const query = useQuery({
    queryKey: ['workspace', 'capacity', id, filters],
    queryFn: ({ signal }) => api.getCapacity(id, filters, signal),
    enabled: !invalidDates,
  })
  const activeResources = (resources.data?.items ?? []).filter(
    (resource) => resource.projectId == null || resource.projectId === id,
  )
  const scope = resourceId
    ? resourceScope(activeResources, resourceId)
    : new Set(activeResources.map((resource) => resource.id))
  const rows = groupCapacity(
    (query.data?.items ?? []).filter((row) => scope.has(row.resourceId)),
    scale,
    filters,
    query.data?.policy?.weekStartsOn,
  )
  const visibleIds = new Set(rows.map((row) => row.resourceId))
  for (const resourceKey of [...visibleIds]) {
    let parent = activeResources.find(
      (resource) => resource.id === resourceKey,
    )?.parentId
    const visited = new Set<string>()
    while (parent && !visited.has(parent)) {
      visited.add(parent)
      visibleIds.add(parent)
      parent = activeResources.find(
        (resource) => resource.id === parent,
      )?.parentId
    }
  }
  const allowedResources = activeResources.filter((resource) =>
    visibleIds.has(resource.id),
  )
  const roots = allowedResources.filter(
    (resource) => !resource.parentId || !visibleIds.has(resource.parentId),
  )
  const localeName = (resource: {
    names: { ja: string; en: string }
    name: string
  }) =>
    resource.names[i18n.resolvedLanguage === 'en' ? 'en' : 'ja'] ||
    resource.name
  return (
    <div className={styles.page}>
      <PageHeader
        title={t('title')}
        actions={
          <>
            {session.data?.user?.roles.includes('admin') && (
              <Button onClick={() => navigate('/admin?kind=resource')}>
                {t('settings')}
              </Button>
            )}
            <Button
              onClick={() => void query.refetch()}
              pending={query.isFetching}
              disabled={invalidDates}
              disabledReason={t('common:disabledReasons.date')}
            >
              {t('refresh')}
            </Button>
          </>
        }
      />
      <Card>
        <Toolbar>
          <SelectField
            label={t('resource')}
            value={resourceId || 'all'}
            onChange={(value) => setResourceId(value === 'all' ? '' : value)}
            options={[
              { value: 'all', label: t('all') },
              ...activeResources.map((resource) => ({
                value: resource.id,
                label: localeName(resource),
              })),
            ]}
          />
          <SelectField
            label={t('scale')}
            value={scale}
            onChange={(value) => setScale(value as typeof scale)}
            options={(['day', 'week', 'month'] as const).map((value) => ({
              value,
              label: t(value),
            }))}
          />
          <Field
            label={t('startDate')}
            type="date"
            value={period.startDate}
            onChange={(startDate) => setPeriod({ ...period, startDate })}
          />
          <Field
            label={t('endDate')}
            type="date"
            value={period.endDate}
            onChange={(endDate) => setPeriod({ ...period, endDate })}
            error={invalidDates ? t('invalidDates') : undefined}
          />
        </Toolbar>
      </Card>
      {query.data?.calculatedAt && (
        <p className={styles.timestamp}>
          {t('calculatedAt')}: {display.formatDateTime(query.data.calculatedAt)}
        </p>
      )}
      {(query.isPending || resources.isPending) && (
        <p role="status">{t('loading')}</p>
      )}
      {(query.isError || resources.isError) && (
        <ErrorState
          onRetry={() => {
            void query.refetch()
            void resources.refetch()
          }}
        />
      )}
      {query.data && (
        <Card>
          {roots.map((resource) => (
            <ResourceBranch
              key={resource.id}
              resource={resource}
              resources={allowedResources}
              rows={rows}
              expanded={expanded}
              toggle={(resourceKey) =>
                setExpanded((current) =>
                  current.includes(resourceKey)
                    ? current.filter((key) => key !== resourceKey)
                    : [...current, resourceKey],
                )
              }
              showContributions={setContribution}
              policy={query.data.policy}
              display={display}
            />
          ))}
          {rows.length === 0 && (
            <DataTable
              rows={[]}
              rowKey={() => ''}
              columns={[{ key: 'resource', label: t('resource') }]}
            />
          )}
        </Card>
      )}
      <Drawer
        title={t('contribution')}
        open={contribution !== null}
        onClose={() => setContribution(null)}
      >
        {processes.isError ? (
          <ErrorState onRetry={() => void processes.refetch()} />
        ) : (
          <DataTable
            rows={(processes.data?.items ?? []).filter((process) =>
              contribution?.processIds.includes(process.id),
            )}
            rowKey={(process) => process.id}
            onRowClick={(process) =>
              navigate(`/projects/${id}/processes/${process.id}`)
            }
            columns={[
              { key: 'code', label: t('code') },
              { key: 'name', label: t('name'), render: localeName },
              {
                key: 'status',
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
        )}
      </Drawer>
    </div>
  )
}
