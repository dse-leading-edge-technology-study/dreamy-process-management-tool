import { useLayoutEffect, useState } from 'react'
import { useLocation, useOutletContext } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  useApi,
  type Job,
  type ListFilters,
  type ProcessExportLayout,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { Button, Dialog, ErrorState } from '../../shared/ui'
import { decodeDownload, downloadFile } from '../documents/exports'
import { ExportDialog } from './ExportDialog'
import { waitForJob } from './waitForJob'
import type { ProcessViewRef } from './processView'

export function ProcessViewExport({
  filters,
  layout,
  enabled,
}: {
  filters: ListFilters
  layout: ProcessExportLayout
  enabled: boolean
}) {
  const { t } = useTranslation('jobs')
  const sharedRef = useOutletContext<ProcessViewRef | null>()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [job, setJob] = useState<Job>()
  // Hand off only the query and layout when opening Jobs from this project.
  // Keep the data and search terms out of browser storage and its history.
  useLayoutEffect(() => {
    if (sharedRef) sharedRef.current = { filters, layout, source: location.key }
  }, [sharedRef, filters, layout, location.key])
  if (!filters.projectId) return null
  return (
    <>
      <Button
        disabled={!enabled}
        disabledReason={t('common:disabledReasons.permission')}
        onClick={() => setOpen(true)}
      >
        {t('toExcel')}
      </Button>
      {open && (
        <ExportDialog
          projectId={filters.projectId}
          initialConditions={filters}
          initialView={layout}
          onClose={() => setOpen(false)}
          onCreated={(created) => {
            setOpen(false)
            setJob(created)
          }}
        />
      )}
      {job && <DownloadResult job={job} onClose={() => setJob(undefined)} />}
    </>
  )
}

function DownloadResult({ job, onClose }: { job: Job; onClose: () => void }) {
  const { t } = useTranslation('jobs')
  const api = useApi()
  const ready = useQuery({
    queryKey: ['workspace', 'jobs', job.id, 'download-ready'],
    queryFn: ({ signal }) => waitForJob(api, job.id, { signal }),
    retry: false,
    refetchOnWindowFocus: false,
  })
  const download = useMutation({
    mutationFn: () => api.downloadJob(job.id),
    retry: false,
  })
  return (
    <Dialog
      open
      title={t('exportConditions')}
      onClose={onClose}
      pending={download.isPending}
      footer={
        <>
          <Button
            onClick={onClose}
            disabled={download.isPending}
            disabledReason={t('common:disabledReasons.pending')}
          >
            {t('back')}
          </Button>
          {ready.isSuccess && (
            <Button
              variant="primary"
              pending={download.isPending}
              onClick={() =>
                download.mutate(undefined, {
                  onSuccess: (file) => downloadFile(decodeDownload(file)),
                })
              }
            >
              {t('download')}
            </Button>
          )}
        </>
      }
    >
      {ready.isPending && <p role="status">{t('preparing')}</p>}
      {ready.isSuccess && (
        <p role="status">
          {job.rowCount === 0
            ? t('noMatches')
            : t('downloadReady', { count: job.rowCount })}
        </p>
      )}
      {(ready.error || download.error) && (
        <ErrorState
          description={t('downloadFailure')}
          onRetry={ready.error ? () => void ready.refetch() : undefined}
        />
      )}
    </Dialog>
  )
}
