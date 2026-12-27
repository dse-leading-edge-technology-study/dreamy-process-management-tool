import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { formatProgressNumber } from '../../features/processes/progressText'
import {
  useApi,
  useCollection,
  usePreferences,
  usePreferenceSaveQueue,
  type Project,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  attributeSortValue,
  formatAttributeValue,
} from '../../features/attributes/format'
import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  FilterBar,
  ListPageHeader,
  SelectField,
  StatusBadge,
  ColumnPicker,
  type Column,
  type ColumnKind,
} from '../../shared/ui'
import { filterProjects, retainAuthorizedSelection } from './model'
import { namespace } from './messages'
import { RecoveryMenu } from '../../features/recovery/RecoveryMenu'
import ProjectEditor from './ProjectEditor'
import styles from './projects.module.css'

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
  const projects = useCollection('projects', { limit: 10000 })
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
  const status = searchParams.get('status') ?? ''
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
      if (key === 'q' || key === 'status' || key.startsWith(attributePrefix))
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
  )
  const attributeKey = (id: string) => `attributes.${id}`
  const optional = [
    'customer',
    'status',
    'startDate',
    'endDate',
    'progress',
    ...attributes.map((attribute) => attributeKey(attribute.id)),
  ]
  const columnLabels: Record<string, string> = {
    customer: t('customer'),
    status: t('status'),
    startDate: t('start'),
    endDate: t('end'),
    progress: t('progress'),
    ...Object.fromEntries(
      attributes.map((attribute) => [
        attributeKey(attribute.id),
        attribute.names[locale] || attribute.names.ja,
      ]),
    ),
  }
  const attributeOf = (key: string) =>
    key.startsWith('attributes.')
      ? attributes.find((attribute) => attributeKey(attribute.id) === key)
      : undefined
  const attributeFormat = {
    locale,
    formatNumber: (value: number) => display.formatNumber(value),
    formatDate: (value: string) => display.formatDate(value),
    booleanLabel: (value: boolean) =>
      t(value ? 'booleanTrue' : 'booleanFalse', { ns: 'processes' }),
  } as const
  const shown = shownOverride ?? preferences.data?.columns.projects ?? optional
  function saveColumns(projects: string[]) {
    setShownOverride(projects)
    columnQueue.run({
      build: (saved) => {
        const others = { ...saved.columns }
        delete others.projects
        // Showing every column clears the saved setting, so attribute columns
        // added later are shown as for other users.
        const isDefault =
          projects.length === optional.length &&
          optional.every((key) => projects.includes(key))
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
  const columnKind = (key: string): ColumnKind => {
    const attribute = attributeOf(key)
    if (attribute)
      return attribute.type === 'number'
        ? 'number'
        : attribute.type === 'date'
          ? 'date'
          : 'code'
    if (key === 'status') return 'status'
    if (key === 'progress') return 'number'
    if (key === 'startDate' || key === 'endDate') return 'date'
    if (key === 'customer') return 'name'
    return 'code'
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
  const columns: Column<Project>[] = [
    {
      key: 'name',
      label: t('name'),
      kind: 'name',
      width: 160,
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
    ...optional
      .filter((key) => shown.includes(key))
      .map((key): Column<Project> => {
        const attribute = attributeOf(key)
        if (attribute)
          return {
            key,
            label: columnLabels[key],
            kind: columnKind(key),
            sortable: true,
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
          }
        if (key === 'progress')
          return {
            key,
            label: columnLabels[key],
            kind: columnKind(key),
            sortable: true,
            sortValue: progressValue,
            render: progressCell,
            ...(metadata.data?.projectProgress === 'manual'
              ? { width: 128 }
              : {}),
          }
        return {
          key,
          label: columnLabels[key],
          kind: columnKind(key),
          // Customer names shorten like project names on narrow screens.
          ...(key === 'customer' ? { width: 120, grow: true } : undefined),
          sortable: true,
          render: (project) =>
            key === 'status' ? (
              <StatusBadge
                status={project.status}
                label={t(`statuses.${project.status}`)}
              />
            ) : key === 'startDate' || key === 'endDate' ? (
              project[key] ? (
                display.formatDate(project[key])
              ) : (
                '—'
              )
            ) : (
              project.customer
            ),
        }
      }),
    {
      key: 'actions',
      label: t('basics'),
      kind: 'actions',
      render: (project: Project) => (
        <Button
          size="sm"
          disabled={!metadata.data?.canEdit || opening}
          disabledReason={t(
            `common:disabledReasons.${opening ? 'pending' : metadata.data ? 'permission' : 'loading'}`,
          )}
          aria-label={t('editProject', {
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
          {t('editBasics')}
        </Button>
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
                ...optional.map((key) => ({
                  id: key,
                  label: columnLabels[key],
                })),
              ]}
              value={optional.filter((key) => shown.includes(key))}
              defaultValue={optional}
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
            active={Boolean(
              search ||
              status ||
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
              onChange={(value) => setFilter('status', value)}
              options={[
                { value: '', label: t('all') },
                ...['inquiry', 'ordered', 'active', 'completed'].map(
                  (value) => ({ value, label: t(`statuses.${value}`) }),
                ),
              ]}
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
      {projects.isPending ? (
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
