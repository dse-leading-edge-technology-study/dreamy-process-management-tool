import { SettingsHistory } from '../../features/settings-history/SettingsHistory'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Navigate, useSearchParams } from 'react-router-dom'
import {
  useApi,
  useCollection,
  useDelete,
  useSession,
  type Master,
  invalidateFresh,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  CheckboxField,
  ConfirmDialog,
  DataTable,
  ErrorState,
  MoreMenu,
  FilterBar,
  ListPageHeader,
  SelectField,
  StatusBadge,
} from '../../shared/ui'
import { MasterEditor } from '../../features/admin/MasterEditor'
import { ProcessIconSettingsDialog } from '../../features/admin/ProcessIconSettingsDialog'
import { TerminologySettings } from '../../features/admin/TerminologySettings'
import styles from '../../features/admin/admin.module.css'

export default function AdminPage() {
  const { t, i18n } = useTranslation('admin')
  const api = useApi(),
    client = useQueryClient(),
    session = useSession()
  const [params, setParams] = useSearchParams()
  const category = params.get('kind') ?? ''
  const [deleted, setDeleted] = useState(false)
  const [iconsOpen, setIconsOpen] = useState(false)
  const [terminologyOpen, setTerminologyOpen] = useState(false)
  const [cursor, setCursor] = useState<string | undefined>()
  const definitions = useQuery({
    queryKey: ['workspace', 'master-definitions'],
    queryFn: () => api.getMasterDefinitions(),
  })
  const adminFallback = session.data?.user?.roles.includes('admin') === true
  const readable =
    definitions.data?.filter(
      (definition) =>
        definition.kind !== 'resource' &&
        (definition.capabilities?.canRead ?? adminFallback),
    ) ?? []
  const selected =
    readable.find((definition) => definition.kind === category) ?? readable[0]
  const canCreate = selected?.capabilities?.canCreate ?? adminFallback
  const canEdit = selected?.capabilities?.canEdit ?? adminFallback
  const collection = useCollection('masters', {
    includeDeleted: deleted,
    cursor,
    conditions: selected
      ? [{ field: 'kind', operator: 'eq', value: selected.kind }]
      : undefined,
  })
  const pendingChanges = useCollection('changes', {
    status: 'pending',
    conditions: [{ field: 'kind', operator: 'eq', value: 'master' }],
  })
  const [editing, setEditing] = useState<Master | null | undefined>(),
    [removing, setRemoving] = useState<Master | null>(null)
  const remove = useDelete('masters')
  const restore = useMutation({
    mutationFn: (master: Master) =>
      api.restore('masters', master.id, master.version),
    onSuccess: () => invalidateFresh(client, { queryKey: ['workspace'] }),
    retry: false,
  })
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const rows =
    collection.data?.items.filter((master) => master.kind === selected?.kind) ??
    []
  const editorDefinition = editing
    ? definitions.data?.find((definition) => definition.kind === editing.kind)
    : selected
  const pendingIds = new Set(
    pendingChanges.data?.items
      .filter((change) => change.kind === 'master')
      .flatMap((change) => change.diffs.map((diff) => diff.entityId)),
  )
  const allowed = session.data?.authenticated === true && readable.length > 0
  if (session.isPending || definitions.isPending)
    return <p role="status">{t('loading')}</p>
  if (session.isError || definitions.isError)
    return (
      <ErrorState
        onRetry={() => {
          void session.refetch()
          void definitions.refetch()
        }}
      />
    )
  if (category === 'resource') return <Navigate to="/resources" replace />
  if (!allowed) return <ErrorState title={t('unauthorized')} />
  return (
    <div className={styles.page}>
      <ListPageHeader
        title={t('title')}
        onRefresh={() => void collection.refetch()}
        actions={
          <>
            <SettingsHistory />
            {adminFallback && (
              <Button onClick={() => setIconsOpen(true)}>
                {t('icons.title')}
              </Button>
            )}
            <Button onClick={() => setTerminologyOpen(true)}>
              {t('terminology.title')}
            </Button>
          </>
        }
        primaryAction={
          <Button
            variant="primary"
            disabled={!selected || !canCreate}
            disabledReason={t(
              `common:disabledReasons.${!selected ? 'master' : 'permission'}`,
            )}
            onClick={() => setEditing(null)}
          >
            {t('create')}
          </Button>
        }
        filters={
          <FilterBar>
            <SelectField
              native
              label={t('category')}
              value={selected?.kind ?? ''}
              required
              data-control="admin.I01"
              options={readable.map((definition) => ({
                value: definition.kind,
                label: definition.names[locale] || definition.names.ja,
              }))}
              onChange={(value) => {
                setParams((previous) => {
                  const next = new URLSearchParams(previous)
                  next.set('kind', value)
                  return next
                })
                setCursor(undefined)
              }}
            />
            <CheckboxField
              label={t('showDeleted')}
              checked={deleted}
              onChange={setDeleted}
            />
          </FilterBar>
        }
      />
      {collection.isPending ? (
        <p role="status">{t('loading')}</p>
      ) : collection.isError ? (
        <ErrorState onRetry={() => void collection.refetch()} />
      ) : (
        <DataTable
          tableId="admin"
          fill
          rows={rows}
          rowKey={(master) => master.id}
          onRowClick={(master) => setEditing(master)}
          columns={[
            {
              key: 'name',
              label: t('name'),
              kind: 'name',
              render: (master) => master.names[locale] || master.names.ja,
              sortable: true,
            },
            { key: 'code', label: t('code'), kind: 'code', sortable: true },
            {
              key: 'status',
              label: t('status'),
              kind: 'status',
              render: (master) => {
                const status = master.deletedAt
                  ? 'deleted'
                  : pendingIds.has(master.id)
                    ? 'pending'
                    : master.status
                return (
                  <StatusBadge
                    status={status}
                    label={t(status === 'draft' ? 'draftStatus' : status)}
                  />
                )
              },
            },
            { key: 'version', label: t('version'), kind: 'number' },
            {
              key: 'actions',
              label: t('actions'),
              kind: 'actions',
              render: (master) =>
                master.deletedAt ? (
                  <Button
                    disabled={!canEdit}
                    disabledReason={t('common:disabledReasons.permission')}
                    pending={restore.isPending}
                    onClick={() => restore.mutate(master)}
                  >
                    {t('restore')}
                  </Button>
                ) : (
                  <MoreMenu>
                    <Button
                      variant="danger"
                      disabled={!canEdit}
                      disabledReason={t('common:disabledReasons.permission')}
                      onClick={() => setRemoving(master)}
                    >
                      {t('delete')}
                    </Button>
                  </MoreMenu>
                ),
            },
          ]}
        />
      )}
      {collection.data?.nextCursor && (
        <Button onClick={() => setCursor(collection.data!.nextCursor!)}>
          {t('next')}
        </Button>
      )}
      {cursor && (
        <Button onClick={() => setCursor(undefined)}>{t('first')}</Button>
      )}
      {(restore.error || remove.error) && <ErrorState title={t('error')} />}
      {adminFallback && iconsOpen && (
        <ProcessIconSettingsDialog onClose={() => setIconsOpen(false)} />
      )}
      {terminologyOpen && (
        <TerminologySettings
          canEdit={adminFallback}
          onClose={() => setTerminologyOpen(false)}
        />
      )}
      {editing !== undefined && editorDefinition && (
        <MasterEditor
          key={editing?.id ?? editorDefinition.kind}
          master={editing}
          definition={editorDefinition}
          onClose={() => setEditing(undefined)}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        title={t('deleteTitle')}
        onClose={() => setRemoving(null)}
        danger
        pending={remove.isPending}
        onConfirm={() => {
          if (removing && canEdit)
            void remove
              .mutateAsync({ id: removing.id, version: removing.version })
              .then(() => setRemoving(null))
              .catch(() => undefined)
        }}
      >
        {t('deleteBody')}
      </ConfirmDialog>
    </div>
  )
}
