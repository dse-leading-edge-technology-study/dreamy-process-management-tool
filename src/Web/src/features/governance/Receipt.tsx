import { useMutation } from '@tanstack/react-query'
import { useApi } from '../../shared/api'
import type { OperationReceipt } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { Button } from '../../shared/ui'
import { Failure } from './Failure'

export function Receipt({
  operationId,
  onAccepted,
  onNotFound,
}: {
  operationId: string
  onAccepted: (receipt: OperationReceipt) => void
  onNotFound?: () => void
}) {
  const api = useApi()
  const { t } = useTranslation('approvals')
  const receipt = useMutation({
    mutationFn: () => api.getOperationReceipt(operationId),
    onSuccess: (result) => {
      if (result.status === 'accepted') onAccepted(result)
      else if (result.status === 'not-found') onNotFound?.()
    },
    retry: false,
  })
  return (
    <>
      <Button pending={receipt.isPending} onClick={() => receipt.mutate()}>
        {t('outcome')}
      </Button>
      {receipt.data && (
        <p role="status">{t(`receipt.${receipt.data.status}`)}</p>
      )}
      {receipt.error && (
        <Failure error={receipt.error} onReload={() => receipt.mutate()} />
      )}
    </>
  )
}
