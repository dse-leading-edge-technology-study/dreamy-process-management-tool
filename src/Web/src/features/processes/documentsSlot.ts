import { createContext, type ReactNode } from 'react'

export type ProcessDocumentsSlot = (props: {
  projectId: string
  processId: string
  readOnly?: boolean
  onBack?: () => void
}) => ReactNode
export const ProcessDocumentsContext =
  createContext<ProcessDocumentsSlot | null>(null)
