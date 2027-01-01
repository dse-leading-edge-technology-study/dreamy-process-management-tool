import { createContext, useContext } from 'react'

// Share the breadcrumb's localized, authorized name with the browser tab.
export const ProjectNameContext = createContext<string | undefined>(undefined)

export const ProjectHeaderActionsContext = createContext<HTMLElement | null>(
  null,
)

// Global list pages show their heading in the app header instead of the body.
export const AppHeaderTitleContext = createContext<HTMLElement | null>(null)

/** Whether the page heading is shown in the page body rather than the app header or project bar. */
export function useInlinePageTitle() {
  const projectActions = useContext(ProjectHeaderActionsContext)
  const appTitle = useContext(AppHeaderTitleContext)
  return !projectActions && !appTitle
}
