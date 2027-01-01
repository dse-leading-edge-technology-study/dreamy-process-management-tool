import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Pencil, TriangleAlert } from 'lucide-react'
import { formatProgressNumber } from '../../features/processes/progressText'
import { writeSearchFilters } from '../../features/processes/workspace'
import {
  useApi,
  useCollection,
  usePreferences,
  usePreferenceSaveQueue,
  useSession,
  type Project,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences, useMediaQuery } from '../../shared/hooks'
import {
  attributeSortValue,
  formatAttributeValue,
} from '../../features/attributes/format'
import {
  Button,
  CheckboxField,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  FilterBar,
  IconButton,
  ListPageHeader,
  SelectField,
  StatusBadge,
  ColumnPicker,
  type Column,
} from '../../shared/ui'
import { filterProjects, retainAuthorizedSelection } from './model'
import { namespace } from './messages'
import { RecoveryMenu } from '../../features/recovery/RecoveryMenu'
import ProjectEditor from './ProjectEditor'
import styles from './projects.module.css'

const delayedFilters = writeSearchFilters(
  new URLSearchParams({ mode: 'list' }),
  {
    conditions: [{ field: 'isDelayed', operator: 'eq', value: true }],
  },
)

type OptionalColumn = Column<Project> & {
  label: string
  hiddenByDefault?: boolean
}

export default function ProjectsPage() {
  const { t, i18n } = useTranslation(namespace)
  const navigate = useNavigate()
  const api = useApi()
  const [searchParams, setSearchParams] = useSearchParams()
  const target = searchParams.get('target')
  const projectPath = (project: Project) => {
    const base = `/projects/${encodeURIComponent(project.id)}`
    if (target === 'capacity')
      return `/capacity?projectId=${encodeURIComponent(project.id)}`
    return target === 'wbs' || target === 'processes'
      ? `${base}/${target}`
      : base
  }
  const projects = useCollection('projects', {
    limit: 10000,
    includeRisk: true,
  })
  const session = useSession()
  const metadata = useQuery({
    queryKey: ['workspace', 'project-metadata'],
    queryFn: () => api.getProjectMetadata(),
  })
  const preferences = usePreferences()
  const display = useDisplayPreferences()
  const columnQueue = usePreferenceSaveQueue('project-columns')
  // Choices shown at once while they wait for earlier saves.
  const [shownOverride, setShownOverride] = useState<string[]>()
  const search = searchParams.get('q') ?? ''
  const defaultStatus = metadata.data?.showCompletedProjects
    ? 'all'
    : 'unfinished'
  const status = searchParams.get('status') || defaultStatus
  const ownedByMe = searchParams.get('owner') === 'me'
  const attributePrefix = 'attribute.'
  const attributeConditions = Object.fromEntries(
    Array.from(searchParams.entries())
      .filter(([key]) => key.startsWith(attributePrefix))
      .map(([key, value]) => [key.slice(attributePrefix.length), value]),
  )
  function setFilter(key: string, value: string) {
    const params = new URLSearchParams(searchParams)
    if (value) params.set(key, value)
    else params.delete(key)
    setSearchParams(params, { replace: true })
  }
  function clearFilters() {
    const params = new URLSearchParams(searchParams)
    for (const key of searchParams.keys()) {
      if (
        key === 'q' ||
        key === 'status' ||
        key === 'owner' ||
        key.startsWith(attributePrefix)
      )
        params.delete(key)
    }
    setSearchParams(params, { replace: true })
  }
  const [selected, setSelected] = useState<string[]>([])
  const [opening, setOpening] = useState(false)
  const [denied, setDenied] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const [editor, setEditor] = useState<{
    project?: Project
    opener: HTMLButtonElement
  } | null>(null)
  useEffect(() => {
    if (!editor) return
    const { opener } = editor
    const searchField = searchInput.current
    // Fetching edit metadata temporarily disables the opener. Wait for the
    // dialog to unmount and the filtered list to commit before restoring it.
    return () => {
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return
        const target =
          opener.isConnected && !opener.disabled ? opener : searchField
        target?.focus({ preventScroll: true })
      })
    }
  }, [editor])
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const items = projects.data?.items ?? []
  const selectedIds = retainAuthorizedSelection(selected, items)
  const attributes = metadata.data?.attributes ?? []
  const filterableAttributes = attributes.filter(
    (attribute) => attribute.searchable,
  )
  const visible = filterProjects(
    items,
    search,
    status,
    attributeConditions,
    filterableAttributes,
    ownedByMe ? (session.data?.user?.id ?? '') : undefined,
  )
  const attributeFormat = {
    locale,
    formatNumber: (value: number) => display.formatNumber(value),
    formatDate: (value: string) => display.formatDate(value),
    booleanLabel: (value: boolean) =>
      t(value ? 'booleanTrue' : 'booleanFalse', { ns: 'processes' }),
  } as const
  function saveColumns(projects: string[]) {
    setShownOverride(projects)
    columnQueue.run({
      build: (saved) => {
        const others = { ...saved.columns }
        delete others.projects
        // Resetting follows screen width and newly published attributes again.
        const isDefault =
          projects.length === defaultColumns.length &&
          defaultColumns.every((key) => projects.includes(key))
        return {
          ...saved,
          columns: isDefault ? others : { ...others, projects },
        }
      },
      // Once saved, follow the saved preferences again unless a later choice
      // is still waiting. A failed choice goes back to the saved columns until
      // it is retried (the queue keeps it, so a retry works after leaving and
      // returning to the list).
      onSuccess: () =>
        setShownOverride((current) =>
          current === projects ? undefined : current,
        ),
      onError: () =>
        setShownOverride((current) =>
          current === projects ? undefined : current,
        ),
    })
  }
  const progressValue = (row: Project) =>
    row.progressDisplay ? row.progressDisplay.value : row.progress
  const progressCell = (row: Project) => {
    const value = progressValue(row)
    if (value === null) {
      const reason = t(
        row.progressDisplay?.reason === 'no-processes'
          ? 'noProcesses'
          : 'progressUnavailable',
      )
      return (
        <span title={reason} aria-label={reason}>
          —
        </span>
      )
    }
    return (
      <>
        {formatProgressNumber(value, display)}%
        {row.progressDisplay?.source === 'manual' && (
          <small> {t('manual')}</small>
        )}
      </>
    )
  }
  const narrow = useMediaQuery('(max-width: 1399px)')
  const compact = useMediaQuery('(max-width: 1799px)')
  const owners = new Map(
    metadata.data?.assignees.map((person) => [
      person.id,
      person.names?.[locale] || person.name,
    ]),
  )
  function riskCount(row: Project, field: 'delayedCount' | 'openAlertCount') {
    const count = row.risk?.[field]
    if (count === undefined) return '—'
    const value = display.formatNumber(count)
    if (!count) return value
    const id = encodeURIComponent(row.id)
    const delayed = field === 'delayedCount'
    const label = t(delayed ? 'showDelayed' : 'showAlerts', {
      count,
      value,
      name: row.names[locale] || row.names.ja,
    })
    return (
      <Link
        className={styles.countLink}
        to={
          delayed
            ? `/projects/${id}/processes?${delayedFilters}`
            : `/alerts?projectId=${id}&status=open`
        }
        aria-label={label}
        title={label}
      >
        {value}
      </Link>
    )
  }
  const optional: OptionalColumn[] = [
    {
      key: 'risk',
      label: t('risk'),
      kind: 'status',
      // DataTable compares digit groups numerically. Within each risk level
      // rank by longest delay, then affected processes and open alerts.
      sortValue: ({ risk }) =>
        risk &&
        [
          Number(risk.atRisk),
          risk.maxDelayDays,
          risk.delayedCount,
          risk.openAlertCount,
        ].join('/'),
      render: ({ risk }) => {
        if (!risk?.atRisk) return '—'
        return narrow ? (
          <TriangleAlert
            className={styles.warning}
            size={16}
            role="img"
            aria-label={t('atRisk')}
          >
            <title>{t('atRisk')}</title>
          </TriangleAlert>
        ) : (
          <StatusBadge status="warning" label={t('atRisk')} />
        )
      },
    },
    {
      key: 'delayedCount',
      label: t('delayed'),
      kind: 'number',
      sortValue: ({ risk }) => risk?.delayedCount,
      render: (row) => riskCount(row, 'delayedCount'),
    },
    {
      key: 'maxDelayDays',
      label: t('maxDelay'),
      kind: 'number',
      sortValue: ({ risk }) => risk?.maxDelayDays,
      render: ({ risk }) =>
        risk
          ? t('days', {
              count: risk.maxDelayDays,
              value: display.formatNumber(risk.maxDelayDays),
            })
          : '—',
    },
    {
      key: 'openAlertCount',
      label: t('openAlerts'),
      kind: 'number',
      sortValue: ({ risk }) => risk?.openAlertCount,
      render: (row) => riskCount(row, 'openAlertCount'),
    },
    {
      key: 'nextMilestone',
      label: t('nextMilestone'),
      kind: 'name',
      width: 160,
      grow: true,
      sortValue: ({ risk }) => risk?.nextMilestone?.date,
      render: ({ risk, id }) => {
        const milestone = risk?.nextMilestone
        if (!milestone) return '—'
        const base = `/projects/${encodeURIComponent(id)}`
        const targetId = encodeURIComponent(milestone.id)
        return (
          <Link
            to={
              milestone.source === 'wbs'
                ? `${base}/wbs?selected=${targetId}`
                : `${base}/processes/${targetId}`
            }
          >
            {display.formatDate(milestone.date)}{' '}
            {milestone.names[locale] || milestone.names.ja}
          </Link>
        )
      },
    },
    {
      key: 'owner',
      label: t('owner'),
      kind: 'name',
      width: 136,
      grow: true,
      hiddenByDefault: narrow,
      sortValue: ({ ownerId }) => owners.get(ownerId),
      render: ({ ownerId }) => owners.get(ownerId) || '—',
    },
    {
      key: 'department',
      label: t('department'),
      kind: 'name',
      width: 120,
      grow: true,
      hiddenByDefault: compact,
      render: ({ department }) => department || '—',
    },
    {
      key: 'customer',
      label: t('customer'),
      kind: 'name',
      width: 120,
      grow: true,
    },
    {
      key: 'status',
      label: t('status'),
      kind: 'status',
      hiddenByDefault: compact,
      render: ({ status }) => (
        <StatusBadge status={status} label={t(`statuses.${status}`)} />
      ),
    },
    ...(['startDate', 'endDate'] as const).map((key): OptionalColumn => ({
      key,
      label: t(key === 'startDate' ? 'start' : 'end'),
      kind: 'date',
      hiddenByDefault: compact,
      render: (row) => (row[key] ? display.formatDate(row[key]) : '—'),
    })),
    {
      key: 'progress',
      label: t('progress'),
      kind: 'number',
      hiddenByDefault: narrow,
      sortValue: progressValue,
      render: progressCell,
      width: metadata.data?.projectProgress === 'manual' ? 128 : undefined,
    },
    ...attributes.map((attribute): OptionalColumn => ({
      key: `attributes.${attribute.id}`,
      label: attribute.names[locale] || attribute.names.ja,
      kind:
        attribute.type === 'number'
          ? 'number'
          : attribute.type === 'date'
            ? 'date'
            : 'code',
      sortValue: (project) =>
        attributeSortValue(
          project.attributes?.[attribute.id],
          attribute,
          locale,
        ),
      render: (project) =>
        formatAttributeValue(
          project.attributes?.[attribute.id],
          attribute,
          attributeFormat,
        ),
    })),
  ]
  const defaultColumns = optional
    .filter((column) => !column.hiddenByDefault)
    .map((column) => column.key)
  const shown =
    shownOverride ?? preferences.data?.columns.projects ?? defaultColumns
  const shownColumns = optional.filter(({ key }) => shown.includes(key))
  const columns: Column<Project>[] = [
    {
      key: 'name',
      label: t('name'),
      kind: 'name',
      width: narrow ? 140 : 160,
      grow: true,
      sortable: true,
      sortValue: (project) => project.names[locale],
      render: (project) => (
        <Link
          to={projectPath(project)}
          title={project.names[locale] || project.names.ja}
          onClick={(event) => {
            const modified =
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.altKey ||
              event.shiftKey
            if (!modified) event.preventDefault()
            if (!opening || modified) void openProject(project, !modified)
          }}
        >
          {project.names[locale] || project.names.ja}
        </Link>
      ),
    },
    {
      key: 'code',
      label: t('code'),
      kind: 'code',
      sortable: true,
      pinned: true,
    },
    ...shownColumns.map((column) => ({ ...column, sortable: true })),
    {
      key: 'actions',
      label: t('edit'),
      kind: 'actions',
      render: (project: Project) => (
        <IconButton
          size="sm"
          disabled={!metadata.data?.canEdit || opening}
          disabledReason={t(
            `common:disabledReasons.${opening ? 'pending' : metadata.data ? 'permission' : 'loading'}`,
          )}
          label={t('editProject', {
            name: project.names[locale] || project.names.ja,
          })}
          onClick={async ({ currentTarget: opener }) => {
            setOpening(true)
            try {
              setEditor({
                project: await api.get('projects', project.id),
                opener,
              })
            } catch {
              setDenied(true)
            } finally {
              setOpening(false)
            }
          }}
        >
          <Pencil aria-hidden="true" size={14} />
        </IconButton>
      ),
    },
  ]
  const openProject = async (project: Project, navigateInPlace = true) => {
    setDenied(false)
    setOpening(true)
    try {
      await api.get('projects', project.id)
      const session = await api.getSession()
      if (session.user)
        await api.create('activities', {
          userId: session.user.id,
          projectId: project.id,
          entityId: project.id,
          resource: 'projects',
          kind: 'viewed',
          title: project.names[locale] || project.names.ja,
          draft: null,
        })
      if (navigateInPlace) navigate(projectPath(project))
    } catch {
      setDenied(true)
    } finally {
      setOpening(false)
    }
  }
  const openCross = async () => {
    setOpening(true)
    setDenied(false)
    try {
      const authorized = await Promise.all(
        selectedIds.map((id) => api.get('projects', id)),
      )
      if (authorized.length === 1)
        navigate(`/projects/${encodeURIComponent(authorized[0].id)}/gantt`)
      else if (authorized.length >= 2)
        navigate(
          `/cross-projects/gantt?projects=${authorized.map((project) => encodeURIComponent(project.id)).join(',')}`,
        )
    } catch {
      setDenied(true)
      void projects.refetch()
    } finally {
      setOpening(false)
    }
  }
  return (
    <>
      <ListPageHeader
        title={t('common:projects')}
        onSubmit={(event) => {
          event.preventDefault()
        }}
        onRefresh={() => {
          void projects.refetch()
          void metadata.refetch()
        }}
        summary={
          projects.data && (
            <>
              <span>{t('count', { count: visible.length })}</span>
              {' ・ '}
              <span>{t('selection', { count: selectedIds.length })}</span>
            </>
          )
        }
        actions={
          <>
            <ColumnPicker
              label={t('columns')}
              options={[
                { id: 'name', label: t('name'), required: true },
                { id: 'code', label: t('code'), required: true },
                ...optional.map(({ key, label }) => ({
                  id: key,
                  label,
                })),
              ]}
              value={shownColumns.map((column) => column.key)}
              defaultValue={defaultColumns}
              disabled={!preferences.data}
              saving={columnQueue.saving}
              disabledReason={
                preferences.data
                  ? undefined
                  : t('common:disabledReasons.loading')
              }
              onChange={saveColumns}
            />
            <Button onClick={() => navigate('/cross-projects/process-types')}>
              {t('crossProcesses')}
            </Button>
            <Button
              pending={opening}
              disabled={selectedIds.length === 0}
              disabledReason={t('common:disabledReasons.project')}
              onClick={() => void openCross()}
            >
              {t('crossGantt')}
            </Button>
            <RecoveryMenu
              resource="projects"
              editable={Boolean(metadata.data?.canEdit)}
              selected={
                selectedIds.length === 1
                  ? visible.find((row) => row.id === selectedIds[0])
                  : undefined
              }
              clearSelection={() => setSelected([])}
            />
          </>
        }
        primaryAction={
          <Button
            variant="primary"
            disabled={!metadata.data?.canCreate || opening}
            disabledReason={t(
              `common:disabledReasons.${opening ? 'pending' : metadata.data ? 'permission' : 'loading'}`,
            )}
            onClick={({ currentTarget: opener }) => setEditor({ opener })}
          >
            {t('addProject')}
          </Button>
        }
        filters={
          <FilterBar
            className={styles.filters}
            active={Boolean(
              search ||
              status !== defaultStatus ||
              ownedByMe ||
              Object.values(attributeConditions).some(Boolean),
            )}
            onClear={clearFilters}
          >
            <Field
              ref={searchInput}
              label={t('searchName')}
              value={search}
              onChange={(value) => setFilter('q', value)}
              type="search"
            />
            <SelectField
              native
              label={t('status')}
              value={status}
              onChange={(value) =>
                setFilter('status', value === defaultStatus ? '' : value)
              }
              options={[
                { value: 'all', label: t('all') },
                { value: 'unfinished', label: t('unfinished') },
                ...['inquiry', 'ordered', 'active', 'completed'].map(
                  (value) => ({ value, label: t(`statuses.${value}`) }),
                ),
              ]}
            />
            <CheckboxField
              label={t('ownedByMe')}
              checked={ownedByMe}
              onChange={(checked) => setFilter('owner', checked ? 'me' : '')}
            />
            {filterableAttributes.map((attribute) => {
              const label = attribute.names[locale] || attribute.names.ja
              const value = attributeConditions[attribute.id] ?? ''
              const onChange = (next: string) =>
                setFilter(attributePrefix + attribute.id, next)
              return attribute.type === 'boolean' ||
                attribute.type === 'select' ? (
                <SelectField
                  key={attribute.id}
                  native
                  label={label}
                  value={value}
                  onChange={onChange}
                  options={[
                    { value: '', label: t('all') },
                    ...(attribute.type === 'boolean'
                      ? [true, false].map((option) => ({
                          value: String(option),
                          label: attributeFormat.booleanLabel(option),
                        }))
                      : (attribute.options ?? []).map((option) => ({
                          value: option.code,
                          label: option.names[locale] || option.names.ja,
                        }))),
                  ]}
                />
              ) : (
                <Field
                  key={attribute.id}
                  label={
                    attribute.unit ? `${label} (${attribute.unit})` : label
                  }
                  value={value}
                  onChange={onChange}
                  type={
                    attribute.type === 'number'
                      ? 'number'
                      : attribute.type === 'date'
                        ? 'date'
                        : 'search'
                  }
                  step={attribute.type === 'number' ? 'any' : undefined}
                />
              )
            })}
          </FilterBar>
        }
      ></ListPageHeader>
      {target &&
        ['overview', 'wbs', 'processes', 'capacity'].includes(target) && (
          <p role="status" className={styles.targetHint}>
            {t('targetHint', { target: t(`targets.${target}`) })}
          </p>
        )}
      {denied && (
        <ErrorState
          title={t('denied')}
          onRetry={() => {
            setDenied(false)
            void projects.refetch()
          }}
        />
      )}
      {Boolean(columnQueue.error) && <ErrorState onRetry={columnQueue.retry} />}
      {metadata.isError && (
        <ErrorState onRetry={() => void metadata.refetch()} />
      )}
      {ownedByMe && session.isError ? (
        <ErrorState onRetry={() => void session.refetch()} />
      ) : projects.isPending ||
        metadata.isPending ||
        (ownedByMe && session.isPending) ? (
        <EmptyState title={t('loading')} />
      ) : projects.isError ? (
        <ErrorState onRetry={() => void projects.refetch()} />
      ) : visible.length === 0 ? (
        <EmptyState title={t('empty')} />
      ) : (
        <DataTable
          tableId="projects"
          fill
          columns={columns}
          rows={visible}
          rowKey={(project) => project.id}
          rowLabel={(project) => project.names[locale] || project.names.ja}
          selectedIds={selectedIds}
          onSelectionChange={(ids) => setSelected(ids.map(String))}
        />
      )}
      {editor && (
        <ProjectEditor
          project={editor.project}
          onClose={() => setEditor(null)}
        />
      )}
    </>
  )
}
