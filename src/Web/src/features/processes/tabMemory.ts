import { createContext } from 'react'
import type { TimelineScale, WeekLabelMode } from '../../shared/ui'
import type { DisplaySettings } from './SearchDrawer'
import type { WorkspaceState } from './workspace'

// Only navigation state belongs here. Never restore a batch selection, open
// dialog or unfinished edit when returning to the process tab.
export interface ProcessTab {
  url: string
  workspace: Omit<WorkspaceState, 'selectedIds' | 'drawerOpen'>
  settings: Partial<DisplaySettings>
  scale: TimelineScale
  weekLabelMode: WeekLabelMode
  listPaneRatio: number
  compress: boolean
  assigned: boolean
  showDependencies: boolean
  baselineId: string
}

export const ProcessTabContext = createContext<{
  userId: string | undefined
  byProject: Map<string, ProcessTab>
} | null>(null)
