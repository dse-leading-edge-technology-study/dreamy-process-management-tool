import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ApiError,
  useApi,
  type PlanDraft,
  type PlanDraftPolicy,
  invalidateFresh,
} from '../../shared/api'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  CheckboxField,
  ConfirmDialog,
  DataTable,
  Dialog,
  Drawer,
  Field,
  TextAreaField,
} from '../../shared/ui'
import { usePlanDrafts, usePlanDraftPolicy } from './planQueries'
import { ApiFeedback } from './ApiFeedback'
import { validateDates } from './workspace'
import styles from './processes.module.css'

type Mode = 'create' | 'edit' | 'share' | 'promote'
interface DraftForm {
  name: string
  description: string
  reason: string
  userIds: string[]
  dates: { id: string; startDate: string; endDate: string }[]
}
export function PlanDrafts({
  projectId,
  readOnly,
  selectedIds,
  onSelectionChange,
}: {
  projectId: string
  readOnly?: boolean
  selectedIds: string[]
  onSelectionChange: (ids: string[]) => void
}) {
  const { t } = useTranslation('processes')
  const display = useDisplayPreferences()
  const drafts = usePlanDrafts(projectId)
  const policy = usePlanDraftPolicy(projectId)
  const api = useApi()
  const promotions = useQuery({
    queryKey: [
      'workspace',
      'draft-promotions',
      projectId,
      drafts.data?.map((draft) => [
        draft.id,
        draft.version,
        draft.promotionChangeId,
      ]),
    ],
    enabled: !!drafts.data,
    queryFn: () =>
      Promise.all(
        (drafts.data ?? [])
          .filter((draft) => draft.promotionChangeId)
          .map((draft) => api.get('changes', draft.promotionChangeId!)),
      ),
  })
  const promotionPending = (draft: PlanDraft) =>
    !!draft.promotionChangeId &&
    (promotions.isPending ||
      promotions.isError ||
      promotions.data?.some(
        (change) =>
          change.id === draft.promotionChangeId && change.status === 'pending',
      ))
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<{ mode: Mode; id?: string }>()
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('planDrafts')}</Button>
      <Drawer
        open={open}
        title={t('planDrafts')}
        onClose={() => setOpen(false)}
        footer={<Button onClick={() => setOpen(false)}>{t('close')}</Button>}
      >
        <Button
          variant="primary"
          disabled={readOnly || !policy.data?.canCreate}
          disabledReason={t(
            `common:disabledReasons.${readOnly ? 'readOnly' : policy.data ? 'permission' : 'loading'}`,
          )}
          onClick={() => setEditing({ mode: 'create' })}
        >
          {t('createDraft')}
        </Button>
        <DataTable
          tableId="plan-drafts-1"
          rows={drafts.data ?? []}
          rowKey={(draft) => draft.id}
          rowLabel={(draft) => draft.name}
          selectedIds={selectedIds}
          onSelectionChange={(ids) => onSelectionChange(ids.map(String))}
          columns={[
            {
              key: 'name',
              label: t('draftName'),
              render: (draft) => draft.name,
            },
            {
              key: 'version',
              label: t('baseVersion', { ns: 'processDetail' }),
              kind: 'number',
              render: (draft) => display.formatNumber(draft.baseVersion),
            },
            {
              key: 'status',
              label: t('status'),
              render: (draft) =>
                promotionPending(draft)
                  ? t('pending')
                  : t(`draftStatuses.${draft.status}`),
            },
            {
              key: 'shared',
              label: t('sharedWith'),
              render: (draft) =>
                draft.sharedWith
                  .map(
                    (id) =>
                      policy.data?.assignees.find((person) => person.id === id)
                        ?.name ??
                      t('unavailableTarget', { ns: 'processDetail' }),
                  )
                  .join(', ') || t('none'),
            },
            {
              key: 'actions',
              label: t('actions'),
              render: (draft) => (
                <>
                  <Button
                    disabled={
                      readOnly ||
                      !policy.data?.canCreate ||
                      promotionPending(draft) ||
                      draft.status === 'promoted'
                    }
                    disabledReason={t(
                      `common:disabledReasons.${readOnly ? 'readOnly' : draft.status === 'promoted' ? 'promoted' : promotionPending(draft) ? 'promotionPending' : 'permission'}`,
                    )}
                    onClick={() => setEditing({ mode: 'edit', id: draft.id })}
                  >
                    {t('editDraft')}
                  </Button>
                  <Button
                    disabled={
                      readOnly ||
                      !policy.data?.canShare ||
                      promotionPending(draft) ||
                      draft.status === 'promoted'
                    }
                    disabledReason={t(
                      `common:disabledReasons.${readOnly ? 'readOnly' : draft.status === 'promoted' ? 'promoted' : promotionPending(draft) ? 'promotionPending' : 'permission'}`,
                    )}
                    onClick={() => setEditing({ mode: 'share', id: draft.id })}
                  >
                    {t('shareDraft')}
                  </Button>
                  <Button
                    disabled={
                      readOnly ||
                      !policy.data?.canPromote ||
                      promotionPending(draft) ||
                      draft.status === 'promoted'
                    }
                    disabledReason={t(
                      `common:disabledReasons.${readOnly ? 'readOnly' : draft.status === 'promoted' ? 'promoted' : promotionPending(draft) ? 'promotionPending' : 'permission'}`,
                    )}
                    onClick={() =>
                      setEditing({ mode: 'promote', id: draft.id })
                    }
                  >
                    {t('promoteDraft')}
                  </Button>
                </>
              ),
            },
          ]}
        />
        <ApiFeedback
          error={drafts.error ?? policy.error ?? promotions.error}
          onRetry={() => {
            void drafts.refetch()
            void policy.refetch()
            void promotions.refetch()
          }}
        />
      </Drawer>
      {editing && policy.data && (
        <DraftEditor
          mode={editing.mode}
          projectId={projectId}
          policy={policy.data}
          draft={drafts.data?.find((draft) => draft.id === editing.id)}
          onClose={() => setEditing(undefined)}
          onReload={() => void drafts.refetch()}
        />
      )}
    </>
  )
}
function DraftEditor({
  mode,
  projectId,
  policy,
  draft,
  onClose,
  onReload,
}: {
  mode: Mode
  projectId: string
  policy: PlanDraftPolicy
  draft?: PlanDraft
  onClose: () => void
  onReload: () => void
}) {
  const api = useApi()
  const client = useQueryClient()
  const { t } = useTranslation('processes')
  const display = useDisplayPreferences()
  const canonical = useQuery({
    queryKey: ['plan-draft-comparison', draft?.id, draft?.version],
    enabled: mode === 'promote' && !!draft,
    queryFn: () =>
      Promise.all(
        (draft?.processes ?? []).map((process) =>
          api.get('processes', process.id),
        ),
      ),
  })
  const {
    control,
    handleSubmit,
    setValue,
    formState: { isDirty, dirtyFields },
  } = useForm<DraftForm>({
    defaultValues: {
      name: draft?.name ?? '',
      description: draft?.description ?? '',
      reason: '',
      userIds: draft?.sharedWith ?? [],
      dates:
        draft?.processes.map((process) => ({
          id: process.id,
          startDate: process.startDate,
          endDate: process.endDate,
        })) ?? [],
    },
  })
  const [discard, setDiscard] = useState(false)
  const [operationId] = useState(() => crypto.randomUUID())
  const [receiptError, setReceiptError] = useState<unknown>()
  const [receiptMessage, setReceiptMessage] = useState('')
  const [refreshAllowed, setRefreshAllowed] = useState(false)
  const changed = async () => {
    await invalidateFresh(client, { queryKey: ['workspace'] })
    onClose()
  }
  const save = useMutation({
    mutationFn: async (form: DraftForm) => {
      if (mode === 'create') {
        const project = await api.get('projects', projectId)
        return api.createPlanDraft({
          projectId,
          baseVersion: project.version,
          name: form.name,
          description: form.description,
        })
      }
      if (!draft) throw new Error('Draft unavailable')
      if (mode === 'share')
        return api.sharePlanDraft({
          draftId: draft.id,
          version: draft.version,
          userIds: form.userIds,
          reason: form.reason,
        })
      if (mode === 'promote')
        return api.promotePlanDraft({
          draftId: draft.id,
          version: draft.version,
          reason: form.reason,
          idempotencyKey: operationId,
        })
      return api.updatePlanDraft({
        draftId: draft.id,
        version: draft.version,
        name: dirtyFields.name ? form.name : undefined,
        description: dirtyFields.description ? form.description : undefined,
        processes: draft.processes.map((process) => {
          const index = form.dates.findIndex((dates) => dates.id === process.id)
          const dates = form.dates[index]
          return dates
            ? {
                ...process,
                startDate: dirtyFields.dates?.[index]?.startDate
                  ? dates.startDate
                  : process.startDate,
                endDate: dirtyFields.dates?.[index]?.endDate
                  ? dates.endDate
                  : process.endDate,
              }
            : process
        }),
      })
    },
    onSuccess: async (result) => {
      if (
        !('diffs' in result) ||
        result.status === 'pending' ||
        result.status === 'approved'
      )
        await changed()
    },
    retry: false,
  })
  const unknown =
    save.error instanceof ApiError &&
    save.error.problem.code === 'result-unknown'
  const submitForm = handleSubmit((form) => {
    if (
      !save.isPending &&
      !unknown &&
      (mode !== 'promote' || canonical.isSuccess)
    )
      save.mutate(form)
  })
  const close = () => (isDirty ? setDiscard(true) : onClose())
  const title = t(
    mode === 'create'
      ? 'createDraft'
      : mode === 'edit'
        ? 'editDraft'
        : mode === 'share'
          ? 'shareDraft'
          : 'promoteDraft',
  )
  return (
    <Dialog
      open
      title={title}
      onClose={close}
      dirty={isDirty}
      footer={
        <>
          <Button onClick={close}>{t('close')}</Button>
          <Button
            variant="primary"
            pending={save.isPending}
            disabled={unknown || (mode === 'promote' && !canonical.isSuccess)}
            disabledReason={t(
              `common:disabledReasons.${unknown ? 'receipt' : 'loading'}`,
            )}
            onClick={() => void submitForm()}
          >
            {mode === 'promote'
              ? t(
                  policy.promotion === 'approval'
                    ? 'requestPromotion'
                    : 'promoteDraft',
                )
              : t('save', { ns: 'processDetail' })}
          </Button>
        </>
      }
    >
      <form className={styles.form} onSubmit={submitForm} noValidate>
        {(mode === 'create' || mode === 'edit') && (
          <>
            <Controller
              name="name"
              control={control}
              rules={{ required: t('required') }}
              render={({ field, fieldState }) => (
                <Field
                  label={t('draftName')}
                  required
                  value={field.value}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                />
              )}
            />
            <Controller
              name="description"
              control={control}
              render={({ field }) => (
                <TextAreaField
                  label={t('description', { ns: 'processDetail' })}
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            />
          </>
        )}
        {mode === 'edit' &&
          draft?.processes.map((process, index) => (
            <fieldset
              key={process.id}
              disabled={process.permissions?.canSchedule === false}
            >
              <legend>
                {process.code} {process.name}
              </legend>
              {(['startDate', 'endDate'] as const).map((key) => (
                <Controller
                  key={key}
                  name={`dates.${index}.${key}`}
                  control={control}
                  rules={{
                    required: t('required'),
                    validate: (_, form) =>
                      validateDates(
                        form.dates[index].startDate,
                        form.dates[index].endDate,
                      ) || t('invalidDate'),
                  }}
                  render={({ field, fieldState }) => (
                    <Field
                      label={`${t(key)}: ${process.name}`}
                      required
                      type="date"
                      value={field.value}
                      onChange={field.onChange}
                      error={fieldState.error?.message}
                    />
                  )}
                />
              ))}
            </fieldset>
          ))}
        {mode === 'share' && (
          <Controller
            name="userIds"
            control={control}
            render={({ field }) => (
              <fieldset>
                <legend>{t('sharedWith')}</legend>
                {policy.assignees.map((person) => (
                  <CheckboxField
                    key={person.id}
                    label={person.name}
                    checked={field.value.includes(person.id)}
                    onChange={(checked) =>
                      setValue(
                        'userIds',
                        checked
                          ? [...field.value, person.id]
                          : field.value.filter((id) => id !== person.id),
                        { shouldDirty: true },
                      )
                    }
                  />
                ))}
              </fieldset>
            )}
          />
        )}
        {(mode === 'share' || mode === 'promote') && (
          <Controller
            name="reason"
            control={control}
            rules={{ required: policy.reasonRequired ? t('required') : false }}
            render={({ field, fieldState }) => (
              <TextAreaField
                label={t('reason', { ns: 'processDetail' })}
                required={policy.reasonRequired}
                value={field.value}
                onChange={field.onChange}
                error={fieldState.error?.message}
              />
            )}
          />
        )}
        {mode === 'promote' && canonical.isPending && (
          <p role="status">{t('loading', { ns: 'common' })}</p>
        )}
        {mode === 'promote' && !canonical.isPending && (
          <DataTable
            tableId="plan-drafts-2"
            rows={draft?.processes ?? []}
            rowKey={(process) => process.id}
            columns={[
              {
                key: 'target',
                label: t('name'),
                render: (process) => `${process.code} ${process.name}`,
              },
              {
                key: 'before',
                label: t('before', { ns: 'processDetail' }),
                render: (process) => {
                  const current = canonical.data?.find(
                    (row) => row.id === process.id,
                  )
                  return current
                    ? `${display.formatDate(current.startDate)} – ${display.formatDate(current.endDate)}`
                    : '—'
                },
              },
              {
                key: 'after',
                label: t('after', { ns: 'processDetail' }),
                render: (process) =>
                  `${display.formatDate(process.startDate)} – ${display.formatDate(process.endDate)}`,
              },
            ]}
          />
        )}
        <ApiFeedback
          error={save.error ?? receiptError ?? canonical.error}
          onRetry={
            canonical.isError ? () => void canonical.refetch() : undefined
          }
        />
        {save.isError && !unknown && (
          <Button onClick={onReload}>
            {t('reloadVersion', { ns: 'processDetail' })}
          </Button>
        )}
        {unknown && mode === 'promote' && (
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
                  )
                    void changed()
                  else {
                    setRefreshAllowed(receipt.status === 'not-found')
                    setReceiptMessage(
                      t(
                        receipt.status === 'not-found'
                          ? 'notReceived'
                          : 'unknown',
                        { ns: 'processDetail' },
                      ),
                    )
                  }
                })
                .catch(setReceiptError)
            }
          >
            {t('checkReceipt', { ns: 'processDetail' })}
          </Button>
        )}
        {receiptMessage && <p role="status">{receiptMessage}</p>}
        {unknown && refreshAllowed && (
          <Button
            pending={canonical.isFetching}
            onClick={() =>
              void canonical.refetch().then((result) => {
                if (!result.isError) {
                  save.reset()
                  setReceiptError(undefined)
                  setReceiptMessage('')
                  setRefreshAllowed(false)
                }
              })
            }
          >
            {t('refreshComparison')}
          </Button>
        )}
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
