import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useApi, useCollectionPages } from '../../shared/api'
import type { Job, ListFilters } from '../../shared/api'
import { registerNamespace, useTranslation } from '../../shared/i18n'
import {
  Button,
  CheckboxField,
  ConfirmDialog,
  Dialog,
  ErrorState,
  Field,
  SelectField,
  Toolbar,
} from '../../shared/ui'
import { exportProcesses, processFields } from '../documents/exports'
import { errorMessage } from './errors'
import { describeOutputConditions } from './describeOutputConditions'
import { useDisplayPreferences } from '../../shared/hooks'
import { collectAll } from './collectAll'
import { namespace, ja, en } from './messages'
import styles from './jobs.module.css'
registerNamespace(namespace, { ja, en })

export function ExportDialog({
  projectId: initialProject,
  onClose,
  onCreated,
  initialConditions,
  initialName = '',
  initialScope,
  initialColumns,
  initialFormat = 'xlsx',
}: {
  projectId: string
  onClose: () => void
  onCreated: (job: Job) => void
  initialConditions?: ListFilters
  initialName?: string
  initialScope?: Job['exportScope']
  initialColumns?: Job['exportColumns']
  initialFormat?: 'xlsx' | 'pdf'
}) {
  const { t, i18n } = useTranslation('jobs'),
    api = useApi(),
    display = useDisplayPreferences()
  const projects = useCollectionPages('projects', { limit: 1000 })
  const [projectId, setProjectId] = useState(initialProject)
  const [name, setName] = useState(initialName),
    [search, setSearch] = useState(initialConditions?.search ?? ''),
    [status, setStatus] = useState(initialConditions?.status ?? '')
  const [startDate, setStartDate] = useState(
      initialConditions?.startDate ?? '',
    ),
    [endDate, setEndDate] = useState(initialConditions?.endDate ?? '')
  const [mode, setMode] = useState(initialScope ?? 'template'),
    [columns, setColumns] = useState<readonly (typeof processFields)[number][]>(
      initialColumns
        ? processFields.filter((field) => initialColumns.includes(field))
        : processFields,
    )
  const [error, setError] = useState('')
  const [format, setFormat] = useState<'xlsx' | 'pdf'>(initialFormat)
  const [confirming, setConfirming] = useState(false)
  const [operationId, setOperationId] = useState('')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const submit = useMutation({
    mutationFn: async () => {
      const filters: ListFilters = {
        ...initialConditions,
        projectId,
        search,
        status: status || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        sort: 'order',
        direction: 'asc',
        limit: 1000,
      }
      const [{ items: rows, calculatedAt }, project] = await Promise.all([
        collectAll(api, 'processes', filters),
        api.get('projects', projectId),
      ])
      const exportColumns =
        mode === 'columns'
          ? [...new Set(['id', 'version', 'action', ...columns])]
          : [...processFields]
      const conditionText = describeOutputConditions(filters, {
        projectNames: [project.names[locale] || project.name],
        format,
        scope: mode,
        columns: exportColumns,
        t,
        formatDate: display.formatDate,
      })
        .map((entry) => `${entry.label}: ${entry.value}`)
        .join('; ')
      const file = await exportProcesses(rows, {
        locale,
        format,
        calculatedAt,
        conditions: conditionText,
        ...(mode === 'columns' ? { columns } : {}),
      })
      const key = operationId || crypto.randomUUID()
      setOperationId(key)
      return api.createExport({
        projectId,
        name: name || file.fileName,
        format,
        content: file.content,
        fileName: file.fileName,
        mediaType: file.mediaType,
        contentEncoding: 'base64',
        idempotencyKey: key,
        rowCount: rows.length,
        conditions: filters,
        locale,
        calculatedAt,
        exportScope: mode,
        exportColumns,
      })
    },
    onSuccess: onCreated,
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
        onCreated(result.result)
    },
    retry: false,
  })
  return (
    <Dialog
      open
      title={t('exportConditions')}
      onClose={() => {
        if (!submit.isPending) onClose()
      }}
      dirty={!!name || !!search || !!status || !!startDate || !!endDate}
      footer={
        <>
          <Button
            onClick={() => {
              if (name || search || status || startDate || endDate)
                setConfirming(true)
              else onClose()
            }}
            disabled={submit.isPending}
            disabledReason={t('common:disabledReasons.pending')}
          >
            {t('cancel')}
          </Button>
          <Button
            form="process-export-form"
            type="submit"
            variant="primary"
            pending={submit.isPending}
            disabled={submit.isError && !!operationId}
            disabledReason={t('common:disabledReasons.receipt')}
          >
            {t('export')}
          </Button>
        </>
      }
    >
      <form
        id="process-export-form"
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          setError('')
          if (!projectId) setError(t('required'))
          else submit.mutate()
        }}
      >
        <fieldset
          className={styles.inputGroup}
          aria-label={t('exportConditions')}
          disabled={submit.isPending || (submit.isError && !!operationId)}
        >
          <SelectField
            label={t('project')}
            value={projectId}
            error={error}
            placeholder={t('selectProject')}
            disabled={submit.isPending}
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
          />
          <div className={styles.grid}>
            <Field
              label={t('name')}
              value={name}
              onChange={setName}
              disabled={submit.isPending}
            />
            <Field
              label={t('search')}
              type="search"
              value={search}
              onChange={setSearch}
              disabled={submit.isPending}
            />
            <SelectField
              label={t('status')}
              value={status}
              onChange={setStatus}
              placeholder={t('all')}
              disabled={submit.isPending}
              options={[
                { value: '', label: t('all') },
                ...['not-started', 'in-progress', 'completed', 'blocked'].map(
                  (value) => ({ value, label: t(`processStates.${value}`) }),
                ),
              ]}
            />
            <Field
              label={t('start')}
              value={startDate}
              onChange={setStartDate}
              type="date"
              disabled={submit.isPending}
            />
            <Field
              label={t('end')}
              value={endDate}
              onChange={setEndDate}
              type="date"
              min={startDate || undefined}
              disabled={submit.isPending}
            />
            <SelectField
              label={t('format')}
              value={format}
              onChange={(value) => setFormat(value as 'xlsx' | 'pdf')}
              disabled={submit.isPending}
              options={[
                { value: 'xlsx', label: 'Excel (.xlsx)' },
                { value: 'pdf', label: 'PDF' },
              ]}
            />
            <SelectField
              label={t('exportMode')}
              value={mode}
              onChange={(value) =>
                setMode(value === 'columns' ? 'columns' : 'template')
              }
              disabled={submit.isPending}
              options={[
                { value: 'template', label: t('processTemplate') },
                { value: 'columns', label: t('selectedColumns') },
              ]}
            />
          </div>
          {mode === 'columns' && (
            <fieldset>
              <legend>{t('columns')}</legend>
              <div className={styles.columns}>
                {processFields.map((field) => (
                  <CheckboxField
                    key={field}
                    label={t(`fields.${field}`)}
                    checked={columns.includes(field)}
                    disabled={
                      ['id', 'version', 'action'].includes(field) ||
                      submit.isPending
                    }
                    onChange={(checked) =>
                      setColumns((current) =>
                        checked
                          ? [...current, field]
                          : current.filter((value) => value !== field),
                      )
                    }
                  />
                ))}
              </div>
            </fieldset>
          )}
        </fieldset>
        {[projects.error, submit.error, receipt.error]
          .filter(Boolean)
          .map((failure, index) => (
            <ErrorState key={index} description={errorMessage(failure, t)} />
          ))}
        {submit.isError && operationId && (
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
                  submit.reset()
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
