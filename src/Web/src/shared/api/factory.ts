import type { WorkspaceApi } from './types'
import { createHttpApi } from './http'
import { createStubApi } from './stub'

export function createWorkspaceApi(
  mode: string | undefined,
  baseUrl?: string,
): WorkspaceApi {
  if (mode === 'stub') return createStubApi()
  if (mode === 'http') return createHttpApi({ baseUrl })
  throw new Error('VITE_API_MODE must be "stub" or "http".')
}
let selectedApi: WorkspaceApi | undefined
export function getConfiguredApi(): WorkspaceApi {
  selectedApi ??= createWorkspaceApi(
    import.meta.env.VITE_API_MODE,
    import.meta.env.VITE_API_BASE_URL,
  )
  return selectedApi
}
