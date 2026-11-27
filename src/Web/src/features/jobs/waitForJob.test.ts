import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Job, WorkspaceApi } from '../../shared/api'
import { waitForJob } from './waitForJob'
afterEach(() => vi.useRealTimers())
const job = { id: 'job', status: 'pending' } as Job
describe('bounded export waiting', () => {
  it('follows pending/running/completed without submitting again', async () => {
    vi.useFakeTimers()
    const get = vi
      .fn()
      .mockResolvedValueOnce(job)
      .mockResolvedValueOnce({ ...job, status: 'running' })
      .mockResolvedValue({ ...job, status: 'completed' })
    const result = waitForJob({ get } as unknown as WorkspaceApi, 'job', {
      pollMs: 10,
      timeoutMs: 100,
    })
    await vi.advanceTimersByTimeAsync(30)
    expect((await result).status).toBe('completed')
    expect(get).toHaveBeenCalledTimes(3)
  })
  it('rejects failed and times out without retrying writes', async () => {
    const get = vi.fn().mockResolvedValue({ ...job, status: 'failed' })
    await expect(
      waitForJob({ get } as unknown as WorkspaceApi, 'job'),
    ).rejects.toMatchObject({ problem: { code: 'download-unavailable' } })
    vi.useFakeTimers()
    get.mockResolvedValue(job)
    const pending = waitForJob({ get } as unknown as WorkspaceApi, 'job', {
      pollMs: 10,
      timeoutMs: 20,
    })
    const rejected = expect(pending).rejects.toMatchObject({
      problem: { code: 'job-timeout' },
    })
    await vi.advanceTimersByTimeAsync(30)
    await rejected
  })
  it('aborts a pending wait promptly', async () => {
    const controller = new AbortController()
    const get = vi.fn().mockResolvedValue(job)
    const pending = waitForJob({ get } as unknown as WorkspaceApi, 'job', {
      signal: controller.signal,
    })
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    })
    controller.abort()
    await rejected
  })
})
