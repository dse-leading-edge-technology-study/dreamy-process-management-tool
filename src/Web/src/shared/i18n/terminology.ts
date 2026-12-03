import type { FormatterModule } from 'i18next'

/** Company-wide name for the work unit, set by administrators (Issue #10). */
export type Terminology = {
  version: number
  ja: { project: string }
  en: { project: string; projects: string }
}

export type ProjectTerms = {
  project: string
  projects: string
  Project: string
  Projects: string
}

export const defaultTerminology: Terminology = {
  version: 0,
  ja: { project: '案件' },
  en: { project: 'Project', projects: 'Projects' },
}

export const terminologyLimit = 20

let current: Terminology = defaultTerminology

/** Lowercases the first letter for mid-sentence use, keeping acronyms. */
export const lowerFirst = (value: string) =>
  /^\p{Lu}\p{Lu}/u.test(value)
    ? value
    : value.charAt(0).toLocaleLowerCase('en') + value.slice(1)

export function projectTerms(locale: string | undefined): ProjectTerms {
  if (locale?.startsWith('en')) {
    const { project, projects } = current.en
    return {
      project: lowerFirst(project),
      projects: lowerFirst(projects),
      Project: project,
      Projects: projects,
    }
  }
  const term = current.ja.project
  return { project: term, projects: term, Project: term, Projects: term }
}

export function setTerminology(next: Terminology): void {
  current = next
}

const termKeys = new Set(['project', 'projects', 'Project', 'Projects'])

/**
 * Supplies `{{project}}`-style variables per language. i18next's
 * `defaultVariables` cannot vary by language, so the term is resolved in the
 * formatter, which always receives the language of the translation.
 */
export const terminologyFormatter: FormatterModule = {
  type: 'formatter',
  init() {},
  add() {},
  addCached() {},
  format(value, format, lng, options) {
    const key = (options as { interpolationkey?: string } | undefined)
      ?.interpolationkey
    if (!format && value == null && key && termKeys.has(key))
      return projectTerms(lng)[key as keyof ProjectTerms]
    return value
  },
}
