import { useState } from 'react'
import type { ReactNode } from 'react'
import type { WorkspaceApi } from './types'
import { ApiContext } from './context'
import { getConfiguredApi } from './factory'

export function ApiProvider({
  children,
  api,
}: {
  children: ReactNode
  api?: WorkspaceApi
}) {
  const [selected] = useState(() => api ?? getConfiguredApi())
  return <ApiContext.Provider value={selected}>{children}</ApiContext.Provider>
}
