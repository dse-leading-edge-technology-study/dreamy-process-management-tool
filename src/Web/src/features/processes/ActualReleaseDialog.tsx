import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import {
  ApiError,
  useApi,
  type Change,
  type Process,
  type ProcessMetadata,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import {
  Button,
  ConfirmDialog,
  DataTable,
  Dialog,
  SelectField,
  TextAreaField,
} from '../../shared/ui'
import { ApiFeedback } from './ApiFeedback'
import styles from './processes.module.css'

export function ActualReleaseDialog({
  process,
  metadata,
  onClose,
  onAccepted,
}: {
  process: Process
  metadata: ProcessMetadata
  onClose: () => void
  onAccepted: (change: Change) => void
}) {
  const api = useApi()
  const { t, i18n } = useTranslation('processDetail')
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const display = useDisplayPreferences()
  const {
    control,
    handleSubmit,
    formState: { isDirty },
  } = useForm<{ reason: string; exceptionCode: string }>({
    defaultValues: { reason: '', exceptionCode: '' },
  })
  const values = useWatch({ control })
  const [discard, setDiscard] = useState(false)
  const [preview, setPreview] = useState<Change>()
  const [fingerprint, setFingerprint] = useState('')
  const [operationId, setOperationId] = useState('')
  const [receiptMessage, setReceiptMessage] = useState('')
  const [receiptError, setReceiptError] = useState<unknown>()
  const [receiptMissing, setReceiptMissing] = useState(false)
  const exception = metadata.actualRelease?.exceptions.find(
    (exception) => exception.code === values.exceptionCode,
  )
  const reasonRequired =
    exception?.reasonRequired ?? metadata.actualRelease?.reasonRequired
  const approvalRequired =
    exception?.approvalRequired ?? metadata.actualRelease?.approvalRequired
  const fresh = preview && fingerprint === JSON.stringify(values)
  const prepare = useMutation({
    mutationFn: async (form: { reason: string; exceptionCode: string }) => {
      const project = await api.get('projects', process.projectId)
      return api.previewActualRelease({
        projectId: process.projectId,
        processId: process.id,
        version: process.version,
        baseVersion: project.version,
        reason: form.reason,
        exceptionCode: form.exceptionCode || undefined,
      })
    },
    onSuccess: (change, form) => {
      setPreview(change)
      setFingerprint(JSON.stringify(form))
      setOperationId(crypto.randomUUID())
      submit.reset()
      setReceiptError(undefined)
      setReceiptMessage('')
      setReceiptMissing(false)
    },
    retry: false,
  })
  const submit = useMutation({
    mutationFn: async () => {
      if (!fresh) throw new Error('Preview required')
      return api.submitChange({
        previewId: preview.id,
        reason: values.reason ?? '',
        idempotencyKey: operationId,
      })
    },
    onSuccess: (change) => {
      if (change.status === 'pending' || change.status === 'approved') {
        onAccepted(change)
        onClose()
      }
    },
    retry: false,
  })
  const unknown =
    submit.error instanceof ApiError &&
    submit.error.problem.code === 'result-unknown'
  const busy = prepare.isPending || submit.isPending || unknown
  const canPrepare =
    !prepare.isPending && !submit.isPending && (!unknown || receiptMissing)
  const close = () => (isDirty ? setDiscard(true) : onClose())
  return (
    <Dialog
      open
      title={t('actualRelease')}
      onClose={close}
      dirty={isDirty}
      footer={
        <>
          <Button onClick={close}>{t('cancel')}</Button>
          <Button
            variant="primary"
            disabled={!fresh || busy}
            disabledReason={t(
              `common:disabledReasons.${busy ? 'pending' : 'preview'}`,
            )}
            pending={submit.isPending}
            onClick={() => {
              if (fresh && !busy) submit.mutate()
            }}
          >
            {t(approvalRequired ? 'submit' : 'releaseActuals')}
          </Button>
        </>
      }
    >
      <form
        className={styles.form}
        onSubmit={handleSubmit((form) => {
          if (canPrepare) prepare.mutate(form)
        })}
        noValidate
      >
        <Controller
          name="exceptionCode"
          control={control}
          render={({ field }) => (
            <SelectField
              label={t('configuredException')}
              disabled={busy}
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: '', label: t('standardPolicy') },
                ...(metadata.actualRelease?.exceptions ?? [])
                  .filter(
                    (exception) =>
                      exception.enabled &&
                      ['actual-release', 'fixed-release'].includes(
                        exception.operation,
                      ),
                  )
                  .map((exception) => ({
                    value: exception.code,
                    label: exception.names[language] || exception.names.ja,
                  })),
              ]}
            />
          )}
        />
        <Controller
          name="reason"
          control={control}
          rules={{ required: reasonRequired ? t('required') : false }}
          render={({ field, fieldState }) => (
            <TextAreaField
              label={t('reason')}
              required={reasonRequired}
              disabled={busy}
              value={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
            />
          )}
        />
        <Button
          type="submit"
          pending={prepare.isPending}
          disabled={!canPrepare}
          disabledReason={t('common:disabledReasons.actual')}
        >
          {t('preview')}
        </Button>
        <ApiFeedback error={prepare.error ?? submit.error ?? receiptError} />
        {preview && (
          <DataTable
            tableId="actual-release-dialog"
            rows={preview.diffs}
            rowKey={(row) => row.entityId}
            columns={[
              { key: 'target', label: t('target'), render: () => process.name },
              ...(['before', 'after'] as const).map((side) => ({
                key: side,
                label: t(side),
                render: (row: Change['diffs'][number]) => {
                  const value = row[side]
                  if (
                    row.resource !== 'processes' ||
                    !value ||
                    !('fixed' in value) ||
                    !('actualStartDate' in value)
                  )
                    return '—'
                  return `${t('actualStartDate')}: ${value.actualStartDate ? display.formatDate(value.actualStartDate) : '—'} · ${t('actualEndDate')}: ${value.actualEndDate ? display.formatDate(value.actualEndDate) : '—'} · ${t('fixed')}: ${t(value.fixed ? 'booleanTrue' : 'booleanFalse', { ns: 'processes' })}`
                },
              })),
            ]}
          />
        )}
        {preview && !fresh && <p role="status">{t('stale')}</p>}
        {unknown && (
          <Button
            onClick={() =>
              void api
                .getOperationReceipt(operationId)
                .then((receipt) => {
                  if (
                    receipt.status === 'accepted' &&
                    receipt.result &&
                    'diffs' in receipt.result &&
                    ['pending', 'approved'].includes(receipt.result.status)
                  ) {
                    onAccepted(receipt.result)
                    onClose()
                  } else {
                    setReceiptMissing(receipt.status === 'not-found')
                    setReceiptMessage(
                      t(
                        receipt.status === 'not-found'
                          ? 'notReceived'
                          : 'unknown',
                      ),
                    )
                  }
                })
                .catch(setReceiptError)
            }
          >
            {t('checkReceipt')}
          </Button>
        )}
        {receiptMessage && <p role="status">{receiptMessage}</p>}
      </form>
      <ConfirmDialog
        open={discard}
        title={t('discardTitle', { ns: 'common' })}
        onClose={() => setDiscard(false)}
        onConfirm={onClose}
      >
        {t('discardDescription', { ns: 'common' })}
      </ConfirmDialog>
    </Dialog>
  )
}
