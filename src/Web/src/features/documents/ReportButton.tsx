import { useLayoutEffect, useRef, useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { ApiError, useApi, useSession } from '../../shared/api'
import { registerNamespace, useTranslation } from '../../shared/i18n'
import { Button, Dialog, ErrorState, IconButton } from '../../shared/ui'
import { downloadFile } from './exports'
import {
  mayExport,
  prepareReport,
  ReportChanged,
  ReportForbidden,
  type ViewReport,
} from './viewReport'

const namespace = 'viewReport'
registerNamespace(namespace, {
  ja: {
    export: 'Excel に出力',
    empty: '出力できる行がありません',
    unavailable: 'データを取得できません。最新の情報に更新してください。',
    preparing: 'Excel ファイルを作成しています…',
    failed: 'Excel ファイルを作成できませんでした',
    changed: '表の内容が変わりました。最新の情報に更新してください。',
    denied:
      '出力権限を確認できません。再度サインインするか、参照できる案件を確認してください。',
    cancel: 'キャンセル',
    close: '閉じる',
  },
  en: {
    export: 'Export to Excel',
    empty: 'There are no rows to export',
    unavailable: 'Could not retrieve the data. Refresh the page and try again.',
    preparing: 'Creating the Excel file…',
    failed: 'Could not create the Excel file',
    changed: 'The table has changed. Refresh the page and try again.',
    denied:
      'Export access could not be verified. Sign in again or check which projects you can access.',
    cancel: 'Cancel',
    close: 'Close',
  },
})

interface Props {
  name: string
  scope: string
  empty: boolean
  busy?: boolean
  compact?: boolean
  unavailable?: boolean
  read: (signal: AbortSignal) => ViewReport | Promise<ViewReport>
}

export function ReportButton(props: Props) {
  const session = useSession()
  const { i18n } = useTranslation(namespace)
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const user = session.data?.user
  return (
    <Output
      key={JSON.stringify([
        props.name,
        props.scope,
        locale,
        user?.id,
        mayExport(session.data),
      ])}
      {...props}
      busy={session.isPending || props.busy}
      unavailable={session.isError || props.unavailable}
      locale={locale}
      userId={user?.id ?? ''}
      allowed={mayExport(session.data)}
    />
  )
}

function Output({
  name,
  empty,
  busy,
  compact,
  unavailable,
  read,
  locale,
  allowed,
  userId,
}: Props & {
  locale: 'en' | 'ja'
  userId: string
  allowed: boolean
}) {
  const { t } = useTranslation(namespace)
  const api = useApi()
  const active = useRef<AbortController | null>(null)
  const [state, setState] = useState<
    'idle' | 'preparing' | 'changed' | 'denied' | 'failed'
  >('idle')
  useLayoutEffect(() => () => active.current?.abort(), [])
  const close = () => {
    active.current?.abort()
    active.current = null
    setState('idle')
  }
  const start = async () => {
    if (active.current || !allowed || empty || busy || unavailable) return
    const controller = new AbortController()
    active.current = controller
    setState('preparing')
    try {
      const file = await prepareReport(
        api,
        userId,
        name,
        locale,
        read,
        controller.signal,
      )
      controller.signal.throwIfAborted()
      downloadFile(file)
      setState('idle')
    } catch (error) {
      if (controller.signal.aborted) return
      setState(
        error instanceof ReportForbidden ||
          (error instanceof ApiError &&
            [401, 403].includes(error.problem.status))
          ? 'denied'
          : error instanceof ReportChanged
            ? 'changed'
            : 'failed',
      )
    } finally {
      if (active.current === controller) active.current = null
    }
  }
  const reason = unavailable
    ? t('unavailable')
    : busy
      ? t('common:disabledReasons.pending')
      : !allowed
        ? t('common:disabledReasons.permission')
        : empty
          ? t('empty')
          : undefined
  return (
    <>
      <IconButton
        label={t('export')}
        onClick={() => void start()}
        disabled={!!reason}
        disabledReason={reason}
      >
        <FileSpreadsheet size={16} aria-hidden="true" />
        {!compact && t('export')}
      </IconButton>
      {state !== 'idle' && (
        <Dialog
          open
          title={t('export')}
          onClose={close}
          footer={
            <Button onClick={close}>
              {t(state === 'preparing' ? 'cancel' : 'close')}
            </Button>
          }
        >
          {state === 'preparing' ? (
            <p role="status">{t('preparing')}</p>
          ) : (
            <ErrorState
              title={t(state)}
              onRetry={state === 'failed' ? () => void start() : undefined}
            />
          )}
        </Dialog>
      )}
    </>
  )
}
