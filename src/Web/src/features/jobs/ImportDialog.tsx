import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Job } from '../../shared/api'
import { useApi, useCollectionPages } from '../../shared/api'
import { registerNamespace, useTranslation } from '../../shared/i18n'
import {
  Button,
  ConfirmDialog,
  DataTable,
  Dialog,
  ErrorState,
  Field,
  SelectField,
  Toolbar,
} from '../../shared/ui'
import {
  downloadFile,
  exportTemplate,
  templateVersion,
} from '../documents/exports'
import { errorMessage } from './errors'
import { parseWorkbook } from './workbook'
import type { WorkbookError } from './workbook'
import { namespace, ja, en } from './messages'
import styles from './jobs.module.css'
registerNamespace(namespace, { ja, en })

export interface ImportDialogProps {
  open: boolean
  projectId: string
  onClose: () => void
  onValidated: (job: Job) => void
}
export function ImportDialog({
  open,
  projectId: initialProject,
  onClose,
  onValidated,
}: ImportDialogProps) {
  const { t, i18n } = useTranslation('jobs'),
    api = useApi()
  const projects = useCollectionPages('projects', { limit: 1000 })
  const [projectId, setProjectId] = useState(initialProject)
  const [file, setFile] = useState<File | null>(null),
    [name, setName] = useState('')
  const [version, setVersion] = useState(templateVersion)
  const [errors, setErrors] = useState<WorkbookError[]>([])
  const [fileError, setFileError] = useState(''),
    [projectError, setProjectError] = useState('')
  const [operationId, setOperationId] = useState('')
  const [readError, setReadError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const upload = useMutation({
    mutationFn: async () => {
      let parsed
      try {
        parsed = await parseWorkbook(await file!.arrayBuffer())
      } catch {
        setReadError(t('invalidWorkbook'))
        return null
      }
      setErrors(parsed.errors)
      if (parsed.errors.length) return null
      if (!parsed.rows.length) {
        setReadError(t('noRows'))
        return null
      }
      const key = operationId || crypto.randomUUID()
      setOperationId(key)
      return api.createImport({
        projectId,
        name: name || file!.name,
        format: 'xlsx',
        rows: parsed.rows.map((row) => ({ ...row.values, _row: row.row })),
        idempotencyKey: key,
      })
    },
    onSuccess: (job) => {
      if (job) onValidated(job)
    },
    retry: false,
  })
  const template = useMutation({
    mutationFn: async () => downloadFile(await exportTemplate({ locale })),
    retry: false,
  })
  const receipt = useMutation({
    mutationFn: () => api.getOperationReceipt(operationId),
    onSuccess: (result) => {
      if (
        result.status === 'accepted' &&
        result.result &&
        'rows' in result.result
      )
        onValidated(result.result)
    },
    retry: false,
  })
  return (
    <Dialog
      open={open}
      title={t('newImport')}
      onClose={() => {
        if (!upload.isPending) onClose()
      }}
      dirty={!!file || !!name}
      footer={
        <>
          <Button
            disabled={upload.isPending}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={() => {
              if (file || name) setConfirming(true)
              else onClose()
            }}
          >
            {t('cancel')}
          </Button>
          <Button
            type="submit"
            form="workbook-import-form"
            variant="primary"
            pending={upload.isPending}
            disabled={upload.isError && !!operationId}
            disabledReason={t('common:disabledReasons.receipt')}
          >
            {t('validate')}
          </Button>
        </>
      }
    >
      <form
        id="workbook-import-form"
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          setReadError('')
          setFileError('')
          setProjectError('')
          if (!projectId) setProjectError(t('required'))
          if (!file) setFileError(t('missingFile'))
          else if (!/\.xlsx$/i.test(file.name)) setFileError(t('invalidFile'))
          else if (projectId && version === templateVersion) upload.mutate()
        }}
      >
        <fieldset
          className={styles.inputGroup}
          aria-label={t('newImport')}
          disabled={upload.isPending || (upload.isError && !!operationId)}
        >
          <SelectField
            label={t('project')}
            value={projectId}
            onChange={(value) => {
              setProjectId(value)
              setOperationId('')
            }}
            options={
              projects.data?.map((project) => ({
                value: project.id,
                label: project.names[locale] || project.name,
              })) ?? []
            }
            placeholder={t('selectProject')}
            error={projectError}
            disabled={upload.isPending || projects.isPending}
          />
          {projects.error && (
            <ErrorState
              description={errorMessage(projects.error, t)}
              onRetry={() => {
                void projects.refetch()
              }}
            />
          )}
          <label className={styles.file}>
            {t('importFile')}
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={upload.isPending}
              aria-invalid={!!fileError}
              aria-describedby={fileError ? 'import-file-error' : undefined}
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null)
                setOperationId('')
                setErrors([])
                setFileError('')
                setReadError('')
              }}
            />
            {fileError && (
              <span id="import-file-error" className={styles.error}>
                {fileError}
              </span>
            )}
          </label>
          <SelectField
            label={t('template')}
            value={version}
            onChange={setVersion}
            required
            disabled={upload.isPending}
            options={[
              {
                value: templateVersion,
                label: `${t('processTemplate')} v${templateVersion}`,
              },
            ]}
          />
          <Field
            label={t('name')}
            value={name}
            onChange={(value) => {
              setName(value)
              setOperationId('')
            }}
            disabled={upload.isPending}
          />
          <Toolbar>
            <Button
              pending={template.isPending}
              disabled={upload.isPending || (upload.isError && !!operationId)}
              disabledReason={t(
                `common:disabledReasons.${upload.isPending ? 'pending' : 'receipt'}`,
              )}
              onClick={() => template.mutate()}
            >
              {t('templateDownload')}
            </Button>
          </Toolbar>
        </fieldset>
        {readError && (
          <p role="alert" className={styles.error}>
            {readError}
          </p>
        )}
        {errors.length > 0 && (
          <DataTable
            tableId="import-dialog"
            caption={t('validation')}
            rows={errors}
            rowKey={(error) => `${error.row}-${error.field}-${error.code}`}
            columns={[
              { key: 'row', label: t('row') },
              {
                key: 'field',
                label: t('field'),
                render: (error) =>
                  t(`fields.${error.field}`, { defaultValue: error.field }),
              },
              {
                key: 'code',
                label: t('errorsLabel'),
                render: (error) => t(`errors.${error.code}`),
              },
            ]}
          />
        )}
        {[upload.error, template.error, receipt.error]
          .filter(Boolean)
          .map((error, index) => (
            <ErrorState key={index} description={errorMessage(error, t)} />
          ))}
        {upload.isError && operationId && (
          <Toolbar>
            <Button
              pending={receipt.isPending}
              onClick={() => receipt.mutate()}
            >
              {t('receipt')}
            </Button>
            {receipt.data?.status === 'not-found' && (
              <Button
                onClick={() => {
                  upload.reset()
                  receipt.reset()
                  setOperationId('')
                }}
              >
                {t('retrySend')}
              </Button>
            )}
            {receipt.data?.status === 'unknown' && (
              <p role="status">{t('receiptUnknown')}</p>
            )}
          </Toolbar>
        )}
      </form>
      <ConfirmDialog
        open={confirming}
        title={t('common:discardTitle')}
        onClose={() => setConfirming(false)}
        onConfirm={onClose}
        confirmLabel={t('common:discard')}
        cancelLabel={t('common:keepEditing')}
        danger
      >
        {t('common:discardDescription')}
      </ConfirmDialog>
    </Dialog>
  )
}
