import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  useApi,
  useCollection,
  useDelete,
  useSession,
  type Integration,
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
  StatusBadge,
} from '../../shared/ui'
import { IntegrationEditor } from '../../features/integrations/IntegrationEditor'
import styles from '../../features/integrations/integrations.module.css'

export default function IntegrationsPage() {
  const { t, i18n } = useTranslation('integrations')
  const api = useApi(),
    client = useQueryClient(),
    session = useSession()
  const definition = useQuery({
    queryKey: ['workspace', 'integration-definition'],
    queryFn: () => api.getIntegrationDefinition(),
  })
  const [deleted, setDeleted] = useState(false),
    [cursor, setCursor] = useState<string | undefined>()
  const collection = useCollection('integrations', {
    includeDeleted: deleted,
    cursor,
  })
  const [editing, setEditing] = useState<Integration | null | undefined>(),
    [removing, setRemoving] = useState<Integration | null>(null)
  const remove = useDelete('integrations')
  const restore = useMutation({
    mutationFn: (integration: Integration) =>
      api.restore('integrations', integration.id, integration.version),
    onSuccess: () => invalidateFresh(client, { queryKey: ['workspace'] }),
    retry: false,
  })
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  if (session.isPending || definition.isPending)
    return <p role="status">{t('loading')}</p>
  if (session.isError || definition.isError)
    return (
      <ErrorState
        onRetry={() => {
          void session.refetch()
          void definition.refetch()
        }}
      />
    )
  if (!session.data.user?.roles.includes('admin'))
    return <ErrorState title={t('unauthorized')} />
  return (
    <div className={styles.page}>
      <ListPageHeader
        title={t('title')}
        onRefresh={() => void collection.refetch()}
        primaryAction={
          <Button variant="primary" onClick={() => setEditing(null)}>
            {t('create')}
          </Button>
        }
        filters={
          <FilterBar>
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
          tableId="integrations"
          fill
          rows={collection.data.items}
          rowKey={(integration) => integration.id}
          onRowClick={(integration) => setEditing(integration)}
          columns={[
            {
              key: 'name',
              label: t('name'),
              kind: 'name',
              render: (integration) =>
                integration.names[locale] || integration.names.ja,
              sortable: true,
            },
            {
              key: 'method',
              label: t('method'),
              kind: 'code',
              render: (integration) =>
                definition.data?.methods.find(
                  (method) => method.code === integration.method,
                )?.names[locale] ?? integration.method,
            },
            {
              key: 'frequency',
              label: t('frequency'),
              kind: 'status',
              render: (integration) => t(integration.frequency),
            },
            {
              key: 'mappingVersion',
              label: t('mappingVersion'),
              kind: 'number',
            },
            {
              key: 'status',
              label: t('status'),
              kind: 'status',
              render: (integration) => (
                <StatusBadge
                  status={
                    integration.deletedAt ? 'deleted' : integration.status
                  }
                  label={t(
                    integration.deletedAt ? 'deleted' : integration.status,
                  )}
                />
              ),
            },
            {
              key: 'actions',
              label: t('actions'),
              kind: 'actions',
              render: (integration) =>
                integration.deletedAt ? (
                  <Button
                    pending={restore.isPending}
                    onClick={() => restore.mutate(integration)}
                  >
                    {t('restore')}
                  </Button>
                ) : (
                  <MoreMenu>
                    <Button
                      variant="danger"
                      onClick={() => setRemoving(integration)}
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
      {(remove.error || restore.error) && <ErrorState title={t('error')} />}
      {editing !== undefined && definition.data && (
        <IntegrationEditor
          key={editing?.id ?? 'new'}
          integration={editing}
          definition={definition.data}
          onClose={() => setEditing(undefined)}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        title={t('deleteTitle')}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing)
            void remove
              .mutateAsync({ id: removing.id, version: removing.version })
              .then(() => setRemoving(null))
              .catch(() => undefined)
        }}
        pending={remove.isPending}
        danger
      >
        {t('deleteBody')}
      </ConfirmDialog>
    </div>
  )
}
