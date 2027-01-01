import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ApiError,
  useApi,
  useCollectionPages,
  useDelete,
  type Master,
  type FieldDefinition,
  type LocalizedName,
  invalidateFresh,
} from '../../shared/api'
import { defaultHierarchy, machine } from '../../shared/api/resourceLevels'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  ListPageHeader,
  MoreMenu,
  SelectField,
  Toolbar,
  TruncatedText,
} from '../../shared/ui'
import { MasterEditor } from '../../features/admin/MasterEditor'
import { HierarchySettings } from './HierarchySettings'
import {
  buildResourceTree,
  type ResourceTreeNode,
} from '../../shared/lib/resourceHierarchy'
import styles from '../../features/admin/admin.module.css'

export default function ResourcesPage() {
  const { t, i18n } = useTranslation('admin')
  const display = useDisplayPreferences()
  const api = useApi()
  const definitions = useQuery({
    queryKey: ['workspace', 'master-definitions'],
    queryFn: () => api.getMasterDefinitions(),
  })
  const collection = useCollectionPages('masters', {
    includeDeleted: true,
    conditions: [{ field: 'kind', operator: 'eq', value: 'resource' }],
  })
  const projects = useCollectionPages('projects')
  const remove = useDelete('masters')
  const client = useQueryClient()
  const restore = useMutation({
    mutationFn: (master: Master) =>
      api.restore('masters', master.id, master.version),
    onSuccess: () => invalidateFresh(client, { queryKey: ['workspace'] }),
    retry: false,
  })
  const [editing, setEditing] = useState<Master | null | undefined>()
  const [removing, setRemoving] = useState<Master | null>(null)
  const [parent, setParent] = useState<Master | null>(null)
  const [settings, setSettings] = useState(false)
  const [scope, setScope] = useState('')
  const [params, setParams] = useSearchParams()
  const selectedId = params.get('resourceId')
  const setSelectedId = (id: string) => {
    const next = new URLSearchParams(params)
    if (id) next.set('resourceId', id)
    else next.delete('resourceId')
    setParams(next, { replace: true })
  }
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const label = (names: LocalizedName) => names[locale] || names.ja
  const definition = definitions.data?.find((item) => item.kind === 'resource')
  const refresh = () => {
    void definitions.refetch()
    void collection.refetch()
    void projects.refetch()
  }
  if (definitions.isPending || collection.isPending || projects.isPending)
    return <p role="status">{t('loading')}</p>
  if (definitions.isError || collection.isError || projects.isError)
    return <ErrorState onRetry={refresh} />
  if (!definition) return <ErrorState title={t('unauthorized')} />

  const hierarchy = definition.resourceHierarchy ?? defaultHierarchy
  const types = [...hierarchy.levels, ...hierarchy.retired, machine]
  const typeLabel = (item: Master) => {
    const type = types.find((type) => type.code === item.values.resourceType)
    return type ? label(type.names) : t('none')
  }
  const locations = [
    { value: '', label: t('hierarchy.shared') },
    ...projects.data.map((project) => ({
      value: project.id,
      label: label(project.names),
    })),
  ]
  const target = collection.data.find(
    (row) => row.id === selectedId && !row.deletedAt,
  )
  const selectedScope = target ? (target.resourceProjectId ?? '') : scope
  const location =
    hierarchy.tree === 'separate' &&
    locations.some((item) => item.value === selectedScope)
      ? selectedScope
      : ''
  const resources = collection.data.filter(
    (item) =>
      item.kind === 'resource' &&
      (hierarchy.tree === 'shared' ||
        (item.resourceProjectId ?? '') === location),
  )
  const active = resources.filter((item) => !item.deletedAt)
  const deleted = resources.filter((item) => item.deletedAt)
  const tree = buildResourceTree(active)
  const selected = selectedId
    ? active.find((item) => item.id === selectedId)
    : tree[0]?.resource
  const canCreate = definition.capabilities?.canCreate ?? false
  const canEdit = definition.capabilities?.canEdit ?? false
  const permission = t('common:disabledReasons.permission')
  const openCreate = (item: Master | null) => {
    setParent(item)
    setEditing(null)
  }
  const parentIndex = hierarchy.levels.findIndex(
    (level) => level.code === parent?.values.resourceType,
  )
  const defaultType = hierarchy.levels[parentIndex + 1] ?? machine

  const failure = (error: unknown) => {
    const code = error instanceof ApiError ? error.problem.code : ''
    if (code === 'has-children' || code === 'in-use')
      return t('hierarchy.blocked')
    if (code === 'invalid-parent') return t('hierarchy.invalidParent')
    if (code === 'version-conflict') return t('conflict')
    return t('error')
  }
  const detail = (item: Master, field: FieldDefinition) => {
    const value = item.values[field.id]
    if (field.id === 'resourceType') return typeLabel(item)
    if (field.id === 'parentId') {
      const row = collection.data.find((parent) => parent.id === value)
      return row ? label(row.names) : '—'
    }
    if (field.type === 'select') {
      const option = field.options?.find((option) => option.code === value)
      return option ? label(option.names) : '—'
    }
    if (typeof value === 'number') return display.formatNumber(value)
    if (field.type === 'date' && typeof value === 'string' && value)
      return display.formatDate(value)
    return value || '—'
  }
  const renderNode = (
    { resource: master, children }: ResourceTreeNode,
    depth = 0,
  ) => (
    <li key={master.id}>
      <div
        className={styles.resourceRow}
        data-selected={selected?.id === master.id}
      >
        <Button
          variant="ghost"
          className={styles.resourceName}
          style={{ marginInlineStart: depth * 16 }}
          aria-pressed={selected?.id === master.id}
          onClick={() => setSelectedId(master.id)}
        >
          <span>{label(master.names)}</span>
        </Button>
        <TruncatedText text={typeLabel(master)} />
        <Button
          size="sm"
          disabled={!canCreate || master.status !== 'published'}
          disabledReason={
            !canCreate ? permission : t('resourceParentMustBePublished')
          }
          onClick={() => openCreate(master)}
        >
          {t('hierarchy.child')}
        </Button>
      </div>
      {children.length > 0 && (
        <ul className={styles.resourceTree}>
          {children.map((child) => renderNode(child, depth + 1))}
        </ul>
      )}
    </li>
  )
  return (
    <div className={styles.page}>
      <ListPageHeader
        title={t('hierarchy.resources')}
        onRefresh={refresh}
        filters={
          hierarchy.tree === 'separate' && (
            <SelectField
              native
              label={t('hierarchy.location')}
              value={location}
              options={locations}
              onChange={(value) => {
                setScope(value)
                setSelectedId('')
              }}
            />
          )
        }
        actions={
          <>
            {definitions.data.some(
              (item) => item.kind === 'calendar' && item.capabilities?.canEdit,
            ) && (
              <Link to="/admin?kind=calendar">{t('hierarchy.calendar')}</Link>
            )}
            {definition.canConfigureHierarchy && (
              <Button onClick={() => setSettings(true)}>
                {t('hierarchy.title')}
              </Button>
            )}
          </>
        }
        primaryAction={
          <Button
            variant="primary"
            disabled={!canCreate}
            disabledReason={permission}
            onClick={() => openCreate(null)}
          >
            {t('hierarchy.add')}
          </Button>
        }
      />
      <div className={styles.resources}>
        <div className={styles.resourceList}>
          {tree.length ? (
            <ul className={styles.resourceTree}>
              {tree.map((node) => renderNode(node))}
            </ul>
          ) : (
            <p>{t('hierarchy.empty')}</p>
          )}
          {deleted.length > 0 && (
            <section>
              <h2>{t('deleted')}</h2>
              {deleted.map((item) => (
                <div key={item.id}>
                  <Toolbar>
                    <TruncatedText text={label(item.names)} />
                    <Button
                      disabled={!canEdit || restore.isPending}
                      disabledReason={
                        canEdit
                          ? t('common:disabledReasons.pending')
                          : permission
                      }
                      pending={
                        restore.isPending && restore.variables.id === item.id
                      }
                      onClick={() => restore.mutate(item)}
                    >
                      {t('restore')}
                    </Button>
                  </Toolbar>
                  {restore.error && restore.variables.id === item.id && (
                    <p role="alert">{failure(restore.error)}</p>
                  )}
                </div>
              ))}
            </section>
          )}
        </div>
        {selectedId && !selected && (
          <ErrorState title={t('hierarchy.unavailable')} onRetry={refresh} />
        )}
        {selected && (
          <Card
            className={styles.resourceDetail}
            title={label(selected.names)}
            actions={
              <Toolbar>
                <Button
                  onClick={() => setEditing(selected)}
                  disabled={!canEdit}
                  disabledReason={permission}
                >
                  {t('edit')}
                </Button>
                {canEdit && (
                  <MoreMenu
                    label={t('hierarchy.actions', {
                      name: label(selected.names),
                    })}
                  >
                    <Button
                      variant="danger"
                      onClick={() => {
                        remove.reset()
                        setRemoving(selected)
                      }}
                    >
                      {t('delete')}
                    </Button>
                  </MoreMenu>
                )}
              </Toolbar>
            }
          >
            {(selected.status !== 'published' || selected.draft) && (
              <p>
                {t('hierarchy.draft')} · {t('hierarchy.publication')}
              </p>
            )}
            <dl>
              <div>
                <dt>{t('code')}</dt>
                <dd>{selected.code}</dd>
              </div>
              <div>
                <dt>{t('hierarchy.scope')}</dt>
                <dd>
                  {locations.find(
                    (item) => item.value === (selected.resourceProjectId ?? ''),
                  )?.label ?? '—'}
                </dd>
              </div>
              {definition.fields.map((field) => (
                <div key={field.id}>
                  <dt>{label(field.names)}</dt>
                  <dd>{detail(selected, field)}</dd>
                </div>
              ))}
            </dl>
          </Card>
        )}
      </div>
      {settings && definition.canConfigureHierarchy && (
        <HierarchySettings
          initial={hierarchy}
          onClose={() => setSettings(false)}
        />
      )}
      {editing !== undefined && (
        <MasterEditor
          master={editing}
          definition={definition}
          initialValues={
            editing === null
              ? {
                  parentId: parent?.id ?? '',
                  projectId: parent?.resourceProjectId ?? location,
                  resourceType: defaultType.code,
                }
              : undefined
          }
          onClose={() => {
            setEditing(undefined)
            setParent(null)
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          open
          title={t('deleteTitle')}
          onClose={() => setRemoving(null)}
          danger
          pending={remove.isPending}
          onConfirm={() =>
            remove.mutate(
              { id: removing.id, version: removing.version },
              {
                onSuccess: () => {
                  if (selectedId === removing.id) {
                    setScope(location)
                    setSelectedId('')
                  }
                  setRemoving(null)
                },
              },
            )
          }
        >
          {remove.error && <p role="alert">{failure(remove.error)}</p>}
          {t('hierarchy.delete', { name: label(removing.names) })}
        </ConfirmDialog>
      )}
    </div>
  )
}
