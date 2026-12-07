import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useApi, useCollection, useDelete, type Master } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  ConfirmDialog,
  ErrorState,
  ListPageHeader,
} from '../../shared/ui'
import { MasterEditor } from '../../features/admin/MasterEditor'
import { buildResourceTree } from './resourceHierarchy'
import styles from '../../features/admin/admin.module.css'

export default function ResourcesPage() {
  const { t, i18n } = useTranslation('admin')
  const api = useApi()
  const definitions = useQuery({
    queryKey: ['workspace', 'master-definitions'],
    queryFn: () => api.getMasterDefinitions(),
  })
  const collection = useCollection('masters', {
    conditions: [{ field: 'kind', operator: 'eq', value: 'resource' }],
  })
  const remove = useDelete('masters')
  const [editing, setEditing] = useState<Master | null | undefined>()
  const [removing, setRemoving] = useState<Master | null>(null)
  const [parentId, setParentId] = useState<string | null>(null)

  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const definition = definitions.data?.find(
    (item) => item.kind === 'resource',
  )
  const resources =
    collection.data?.items.filter(
      (item) => item.kind === 'resource' && !item.deletedAt,
    ) ?? []
  const tree = buildResourceTree(resources)

  if (definitions.isPending || collection.isPending)
    return <p role="status">{t('loading')}</p>
  if (definitions.isError || collection.isError)
    return (
      <ErrorState
        onRetry={() => {
          void definitions.refetch()
          void collection.refetch()
        }}
      />
    )
  if (!definition) return <ErrorState title={t('unauthorized')} />

  const openCreate = (selectedParent: string | null) => {
    setParentId(selectedParent)
    setEditing(null)
  }

  const renderNode = (
    node: ReturnType<typeof buildResourceTree>[number],
    depth = 0,
  ) => (
    <li key={node.master.id}>
      <div
        className={styles.resourceRow}
        style={{ paddingInlineStart: `${depth * 20}px` }}
      >
        <Button
          variant="ghost"
          onClick={() => setEditing(node.master)}
          aria-label={`${t('edit')}: ${node.master.names[locale] || node.master.names.ja}`}
        >
          {node.master.names[locale] || node.master.names.ja}
        </Button>
        <span>
          {String(node.master.values.resourceType ?? node.master.code)}
        </span>
        <Button onClick={() => openCreate(node.master.id)}>
          {t('addChild')}
        </Button>
        <Button variant="danger" onClick={() => setRemoving(node.master)}>
          {t('delete')}
        </Button>
      </div>
      {node.children.length > 0 && (
        <ul className={styles.resourceTree}>
          {node.children.map((child) => renderNode(child, depth + 1))}
        </ul>
      )}
    </li>
  )

  return (
    <div className={styles.page}>
      <ListPageHeader
        title={locale === 'en' ? 'Resources' : '資源'}
        onRefresh={() => void collection.refetch()}
        primaryAction={
          <Button variant="primary" onClick={() => openCreate(null)}>
            {locale === 'en' ? 'Add resource' : '資源を追加'}
          </Button>
        }
      />
      {tree.length === 0 ? (
        <p>{t('empty')}</p>
      ) : (
        <ul className={styles.resourceTree}>
          {tree.map((node) => renderNode(node))}
        </ul>
      )}
      {editing !== undefined && (
        <MasterEditor
          master={editing}
          definition={definition}
          initialValues={
            editing === null
              ? {
                  parentId: parentId ?? '',
                  resourceType: 'organization',
                }
              : undefined
          }
          onClose={() => {
            setEditing(undefined)
            setParentId(null)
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
          onConfirm={() => {
            void remove
              .mutateAsync({ id: removing.id, version: removing.version })
              .then(() => setRemoving(null))
              .catch(() => undefined)
          }}
        >
          {resources.some(
            (resource) =>
              typeof resource.values.parentId === 'string' &&
              resource.values.parentId === removing.id,
          )
            ? locale === 'en'
              ? 'This resource has children or assignments. Confirm the impact before deletion.'
              : 'この資源には子資源または割当があります。影響を確認してから削除してください。'
            : t('deleteBody')}
        </ConfirmDialog>
      )}
    </div>
  )
}
