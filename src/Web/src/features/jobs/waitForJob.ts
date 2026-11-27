import { ApiError } from '../../shared/api'
import type { Job, WorkspaceApi } from '../../shared/api'

export interface WaitForJobOptions {
  signal?: AbortSignal
  timeoutMs?: number
  pollMs?: number
}
export async function waitForJob(
  api: WorkspaceApi,
  id: string,
  { signal, timeoutMs = 30000, pollMs = 250 }: WaitForJobOptions = {},
): Promise<Job> {
  signal?.throwIfAborted()
  const controller = new AbortController()
  let timedOut = false
  const abort = () =>
    controller.abort(
      signal?.reason ?? new DOMException('Aborted', 'AbortError'),
    )
  signal?.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort(new DOMException('Timeout', 'TimeoutError'))
  }, timeoutMs)
  const aborted = new Promise<never>((_, reject) =>
    controller.signal.addEventListener(
      'abort',
      () => reject(controller.signal.reason),
      { once: true },
    ),
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    for (;;) {
      const job = await Promise.race([
        api.get('jobs', id, controller.signal),
        aborted,
      ])
      if (job.status === 'completed') return job
      if (job.status === 'failed' || job.status === 'unknown')
        throw new ApiError({
          type: 'urn:workspace:download-unavailable',
          title: 'download-unavailable',
          status: 409,
          code: 'download-unavailable',
          correlationId: job.operationId,
        })
      await Promise.race([
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, pollMs)
        }),
        aborted,
      ])
    }
  } catch (error) {
    if (timedOut)
      throw new ApiError({
        type: 'urn:workspace:job-timeout',
        title: 'job-timeout',
        status: 408,
        code: 'job-timeout',
        correlationId: id,
      })
    throw error
  } finally {
    clearTimeout(timeout)
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}
