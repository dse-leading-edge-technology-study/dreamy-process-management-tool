import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  invalidateFresh,
  useApi,
  useCollection,
  useSession,
} from '../../shared/api'
import type { Job } from '../../shared/api'
import { registerNamespace, useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  SelectField,
  StatusBadge,
  Toolbar,
} from '../../shared/ui'
import { errorMessage } from '../jobs/errors'
import { decodeDownload, downloadFile, fileFromBlob } from './exports'
import { safeExternalUrl } from './links'
import { namespace, ja, en } from './messages'
import styles from './documents.module.css'

export interface DocumentsPanelProps {
  projectId: string
  processId?: string
  onBack?: () => void
  readOnly?: boolean
}
registerNamespace(namespace, { ja, en })
export function DocumentsPanel({
  projectId,
  processId,
  onBack,
  readOnly = false,
}: DocumentsPanelProps) {
  const { t } = useTranslation('documents')
  const api = useApi(),
    client = useQueryClient(),
    display = useDisplayPreferences(),
    session = useSession()
  const [method, setMethod] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState(''),
    [url, setUrl] = useState('')
  const [documentId, setDocumentId] = useState(''),
    [category, setCategory] = useState('')
  const [documentVersion, setDocumentVersion] = useState('')
  const [issuedAt, setIssuedAt] = useState(''),
    [issueInfo, setIssueInfo] = useState('')
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [cursors, setCursors] = useState<string[]>([])
  const fileInput = useRef<HTMLInputElement>(null)
  const [operationId, setOperationId] = useState('')
  const documents = useCollection('jobs', {
    projectId,
    conditions: [
      { field: 'kind', operator: 'eq', value: 'attachment' },
      ...(processId
        ? [{ field: 'processId', operator: 'eq' as const, value: processId }]
        : []),
    ],
    limit: 100,
    cursor: cursors.at(-1),
    sort: 'updatedAt',
    direction: 'desc',
  })
  const refresh = () => invalidateFresh(client, { queryKey: ['workspace'] })
  const register = useMutation({
    mutationFn: async () => {
      const key = operationId || crypto.randomUUID()
      setOperationId(key)
      const encoded =
        method === 'file' ? await fileFromBlob(file!, file!.name) : null
      return api.uploadAttachment({
        projectId,
        processId,
        name: name || file?.name || url,
        fileName: encoded?.fileName ?? name,
        content: encoded?.content ?? '',
        mediaType: encoded?.mediaType || 'application/octet-stream',
        contentEncoding: 'base64',
        idempotencyKey: key,
        ...(method === 'external'
          ? { externalUrl: safeExternalUrl(url)! }
          : {}),
        documentId,
        documentVersion,
        category,
        issuedAt: issuedAt || null,
        issueInfo,
      })
    },
    onSuccess: async () => {
      await refresh()
      setFile(null)
      setName('')
      setUrl('')
      setDocumentId('')
      setDocumentVersion('')
      setCategory('')
      setOperationId('')
      if (fileInput.current) fileInput.current.value = ''
    },
    retry: false,
  })
  const download = useMutation({
    mutationFn: async (job: Job) =>
      downloadFile(decodeDownload(await api.downloadJob(job.id))),
    retry: false,
  })
  const inspect = useMutation({
    mutationFn: (job: Job) =>
      api.setAttachmentScan(job.id, job.version, 'clean'),
    onSuccess: refresh,
    retry: false,
  })
  const receipt = useMutation({
    mutationFn: () => api.getOperationReceipt(operationId),
    onSuccess: async (result) => {
      if (result.status === 'accepted') {
        register.reset()
        setOperationId('')
        await refresh()
      }
    },
    retry: false,
  })
  const date = (value: string | undefined) =>
    value ? display.formatDateTime(value) : '—'
  return (
    <div className={styles.panel}>
      <Card
        title={t('title')}
        actions={
          <Toolbar>
            <Button
              onClick={() => {
                void documents.refetch()
              }}
            >
              {t('refresh')}
            </Button>
            {onBack && <Button onClick={onBack}>{t('return')}</Button>}
          </Toolbar>
        }
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const errors: Record<string, string> = {}
            if (!method) errors.method = t('required')
            if (method === 'file' && !file) errors.file = t('required')
            if (method === 'external' && !safeExternalUrl(url))
              errors.url = t('invalidUrl')
            setFormErrors(errors)
            if (!Object.keys(errors).length) register.mutate()
          }}
        >
          <fieldset
            className={styles.inputGroup}
            aria-label={t('register')}
            disabled={
              readOnly ||
              register.isPending ||
              (register.isError && !!operationId)
            }
          >
            <div className={styles.form}>
              <SelectField
                label={t('method')}
                value={method}
                onChange={(value) => {
                  setMethod(value)
                  setFormErrors({})
                  setOperationId('')
                }}
                options={[
                  { value: 'file', label: t('file') },
                  { value: 'external', label: t('external') },
                ]}
                required
                disabled={register.isPending}
                placeholder={t('selectMethod')}
                error={formErrors.method}
              />
              {method === 'file' ? (
                <label className={styles.file}>
                  {t('file')}
                  <input
                    ref={fileInput}
                    type="file"
                    disabled={register.isPending}
                    onChange={(event) => {
                      setFile(event.target.files?.[0] ?? null)
                      setOperationId('')
                    }}
                    aria-invalid={!!formErrors.file}
                    aria-describedby={
                      formErrors.file ? 'document-file-error' : undefined
                    }
                  />
                  {formErrors.file && (
                    <span id="document-file-error" className={styles.error}>
                      {formErrors.file}
                    </span>
                  )}
                </label>
              ) : method === 'external' ? (
                <Field
                  label={t('url')}
                  type="url"
                  value={url}
                  onChange={(value) => {
                    setUrl(value)
                    setOperationId('')
                  }}
                  error={formErrors.url}
                  required
                  disabled={register.isPending}
                />
              ) : null}
              <Field
                label={t('name')}
                value={name}
                onChange={setName}
                disabled={register.isPending}
              />
              <Field
                label={t('documentId')}
                value={documentId}
                onChange={setDocumentId}
                disabled={register.isPending}
              />
              <Field
                label={t('documentVersion')}
                value={documentVersion}
                onChange={setDocumentVersion}
                disabled={register.isPending}
              />
              <Field
                label={t('category')}
                value={category}
                onChange={setCategory}
                disabled={register.isPending}
              />
              <Field
                label={t('issuedAt')}
                type="date"
                value={issuedAt}
                onChange={setIssuedAt}
                disabled={register.isPending}
              />
              <Field
                label={t('issueInfo')}
                value={issueInfo}
                onChange={setIssueInfo}
                disabled={register.isPending}
              />
            </div>
          </fieldset>
          <Toolbar>
            <Button
              variant="primary"
              type="submit"
              pending={register.isPending}
              disabled={
                readOnly ||
                session.data?.user?.roles.includes('guest') ||
                (register.isError && !!operationId)
              }
              disabledReason={t(
                `common:disabledReasons.${readOnly || session.data?.user?.roles.includes('guest') ? 'permission' : 'receipt'}`,
              )}
            >
              {t('register')}
            </Button>
            {register.isError && (
              <Button
                pending={receipt.isPending}
                onClick={() => receipt.mutate()}
              >
                {t('receipt')}
              </Button>
            )}
            {receipt.data?.status === 'not-found' && (
              <Button
                onClick={() => {
                  register.reset()
                  receipt.reset()
                  setOperationId('')
                }}
              >
                {t('retry')}
              </Button>
            )}
          </Toolbar>
        </form>
      </Card>
      {documents.isPending && <p role="status">{t('loading')}</p>}
      {[
        documents.error,
        register.error,
        download.error,
        inspect.error,
        receipt.error,
      ]
        .filter(Boolean)
        .map((error, index) => (
          <ErrorState
            key={index}
            description={errorMessage(error, t)}
            onRetry={() => {
              void documents.refetch()
            }}
          />
        ))}
      {documents.data?.items.length === 0 && (
        <EmptyState title={t('noFiles')} />
      )}
      {!!documents.data?.items.length && (
        <DataTable
          tableId="documents-panel"
          rows={documents.data.items}
          rowKey={(job) => job.id}
          caption={t('title')}
          columns={[
            {
              key: 'name',
              label: t('name'),
              render: (job) => (
                <>
                  {job.name || job.fileName}
                  <p className={styles.note}>{job.fileName}</p>
                </>
              ),
            },
            {
              key: 'documentId',
              label: t('documentId'),
              render: (job) => job.documentId ?? '—',
            },
            {
              key: 'category',
              label: t('category'),
              render: (job) => job.category ?? '—',
            },
            {
              key: 'documentVersion',
              label: t('documentVersion'),
              render: (job) => job.documentVersion ?? '—',
            },
            { key: 'version', label: t('version'), kind: 'number' },
            {
              key: 'issuedAt',
              label: t('issuedAt'),
              render: (job) =>
                job.issuedAt ? display.formatDate(job.issuedAt) : '—',
            },
            {
              key: 'issueInfo',
              label: t('issueInfo'),
              render: (job) => job.issueInfo || '—',
            },
            {
              key: 'scanStatus',
              label: t('inspection'),
              render: (job) =>
                job.externalUrl ? (
                  t('external')
                ) : (
                  <StatusBadge
                    status={
                      job.scanStatus === 'clean' ? 'success' : job.scanStatus
                    }
                    label={t(job.scanStatus)}
                  />
                ),
            },
            {
              key: 'createdAt',
              label: t('created'),
              render: (job) => date(job.createdAt),
            },
            {
              key: 'updatedAt',
              label: t('updated'),
              render: (job) => date(job.updatedAt),
            },
            {
              key: 'actions',
              label: t('download'),
              render: (job) => (
                <div className={styles.actions}>
                  {job.externalUrl ? (
                    safeExternalUrl(job.externalUrl) && (
                      <a
                        className={styles.link}
                        href={safeExternalUrl(job.externalUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={t('externalAccess')}
                      >
                        {t('openExternal')}
                      </a>
                    )
                  ) : (
                    <>
                      <Button
                        size="compact"
                        disabled={job.scanStatus !== 'clean'}
                        disabledReason={t('common:disabledReasons.cleanFile')}
                        pending={
                          download.isPending &&
                          download.variables?.id === job.id
                        }
                        onClick={() => download.mutate(job)}
                      >
                        {t('download')}
                      </Button>
                      {job.scanStatus === 'pending' &&
                        !readOnly &&
                        session.data?.user?.roles.includes('admin') && (
                          <Button
                            size="compact"
                            pending={inspect.isPending}
                            onClick={() => inspect.mutate(job)}
                          >
                            {t('inspect')}
                          </Button>
                        )}
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
      <Toolbar>
        <Button
          disabled={!cursors.length}
          disabledReason={t('common:disabledReasons.previous')}
          onClick={() => setCursors((current) => current.slice(0, -1))}
        >
          {t('previous')}
        </Button>
        <Button
          disabled={!documents.data?.nextCursor}
          disabledReason={t('common:disabledReasons.next')}
          onClick={() =>
            setCursors((current) => [...current, documents.data!.nextCursor!])
          }
        >
          {t('next')}
        </Button>
      </Toolbar>
    </div>
  )
}
export default DocumentsPanel
