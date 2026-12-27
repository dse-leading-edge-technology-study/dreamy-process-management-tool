import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, invalidateFresh, useApi } from '../../shared/api'
import type { MyApprovalRule, DelegatePeriod } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  ComboBoxField,
  Dialog,
  Field,
  SelectField,
} from '../../shared/ui'
import styles from './myDelegation.module.css'

function DelegationDialog({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation('approvals')
  const locale = i18n.language === 'en' ? 'en' : 'ja'
  const api = useApi()
  const client = useQueryClient()
  const options = useQuery({
    queryKey: ['workspace', 'my-approval-delegations'],
    queryFn: ({ signal }) => api.getMyApprovalDelegations(signal),
    retry: false,
  })
  const [selected, setSelected] = useState<string>()
  const [draft, setDraft] = useState<{
    rule: MyApprovalRule
    period: DelegatePeriod
  } | null>(null)
  const [badStart, setBadStart] = useState(false)
  const [badEnd, setBadEnd] = useState(false)
  const rules = options.data?.rules ?? []
  const rule =
    draft?.rule ?? rules.find((item) => item.id === selected) ?? rules[0]
  const original = rule?.delegate
  const period = draft?.period ??
    original ?? { userId: '', from: '', through: '' }
  const { userId, from, through } = period
  const invalid = Boolean(
    userId && (!from || !through || from > through || badStart || badEnd),
  )
  const dirty = Boolean(
    draft &&
    (userId !== (original?.userId ?? '') ||
      from !== (original?.from ?? '') ||
      through !== (original?.through ?? '')),
  )
  const save = useMutation({
    mutationFn: () =>
      api.setMyApprovalDelegate({
        policyId: rule.id,
        version: rule.version,
        delegate: userId ? period : null,
      }),
    onSuccess: async () => {
      await invalidateFresh(client, { queryKey: ['workspace'] })
      onClose()
    },
    retry: false,
  })
  const failed =
    save.error instanceof ApiError &&
    [403, 412].includes(save.error.problem.status)
  const reset = () => {
    setDraft(null)
    setBadStart(false)
    setBadEnd(false)
    save.reset()
  }
  const change = (patch: Partial<DelegatePeriod>) => {
    if (rule && !rule.locked)
      setDraft({ rule, period: { ...period, ...patch } })
  }
  return (
    <Dialog
      open
      title={t('myDelegate')}
      onClose={onClose}
      pending={save.isPending}
      dirty={dirty}
      footer={
        rule &&
        !rule.locked && (
          <>
            {save.error && (
              <span role="alert" className={styles.failure}>
                {t(failed ? 'delegationChanged' : 'delegationFailed')}
              </span>
            )}
            {dirty && (
              <Button
                disabled={save.isPending}
                disabledReason={t('common:disabledReasons.pending')}
                onClick={() => {
                  reset()
                  void options.refetch()
                }}
              >
                {t('discardDelegation')}
              </Button>
            )}
            <Button
              variant="primary"
              pending={save.isPending}
              disabled={!dirty || invalid || failed}
              disabledReason={t(
                failed
                  ? 'delegationChanged'
                  : invalid
                    ? 'delegationPeriod'
                    : 'unchangedDelegate',
              )}
              onClick={() => save.mutate()}
            >
              {t(userId || !original ? 'saveDelegate' : 'removeDelegate')}
            </Button>
          </>
        )
      }
    >
      {options.isPending ? (
        <p role="status">{t('loading')}</p>
      ) : options.isError ? (
        <>
          <p role="alert">{t('error')}</p>
          <Button onClick={() => void options.refetch()}>{t('retry')}</Button>
        </>
      ) : !rule ? (
        <p>{t('noDelegation')}</p>
      ) : (
        <div className={styles.form}>
          <SelectField
            label={t('delegationRule')}
            value={rule.id}
            disabled={dirty || save.isPending || rules.length === 1}
            onChange={(value) => {
              reset()
              setSelected(value)
            }}
            options={rules.map((item) => ({
              value: item.id,
              label: item.names[locale] + ' · ' + item.targetNames[locale],
            }))}
          />
          {rule.locked ? (
            <p role="status">
              {t(
                rule.locked === 'admin-only'
                  ? 'delegationAdmin'
                  : rule.locked === 'draft'
                    ? 'delegationDraft'
                    : 'delegationUnavailable',
              )}
            </p>
          ) : original && !userId ? (
            <p role="status">{t('removeDelegateHelp')}</p>
          ) : (
            <>
              <p>{t('delegationHelp')}</p>
              <ComboBoxField
                label={t('delegateName')}
                value={userId}
                emptyLabel={t('noDelegate')}
                disabled={save.isPending}
                options={(options.data?.candidates ?? []).map((item) => ({
                  value: item.id,
                  label: item.names[locale],
                }))}
                onChange={(id) =>
                  change(
                    id ? { userId: id } : { userId: '', from: '', through: '' },
                  )
                }
              />
              <div className={styles.dates}>
                <Field
                  label={t('delegateFrom')}
                  type="date"
                  required={!!userId}
                  disabled={!userId || save.isPending}
                  value={from}
                  onChange={(value) => change({ from: value })}
                  onInvalidChange={setBadStart}
                />
                <Field
                  label={t('delegateTo')}
                  type="date"
                  required={!!userId}
                  disabled={!userId || save.isPending}
                  value={through}
                  onChange={(value) => change({ through: value })}
                  onInvalidChange={setBadEnd}
                />
              </div>
              {invalid && (
                <span role="status" className={styles.failure}>
                  {t('delegationPeriod')}
                </span>
              )}
            </>
          )}
        </div>
      )}
    </Dialog>
  )
}
export function MyDelegation() {
  const { t } = useTranslation('approvals')
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('myDelegate')}</Button>
      {open && <DelegationDialog onClose={() => setOpen(false)} />}
    </>
  )
}
