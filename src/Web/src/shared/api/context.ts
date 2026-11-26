import { createContext } from 'react'
import type { WorkspaceApi } from './types'

export const ApiContext = createContext<WorkspaceApi | null>(null)
