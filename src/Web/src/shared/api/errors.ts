import type { ProblemDetails } from './types'

export class ApiError extends Error {
  readonly problem: ProblemDetails
  constructor(problem: ProblemDetails) {
    super(problem.detail ?? problem.title)
    this.name = 'ApiError'
    this.problem = problem
  }
}
export function problem(
  status: number,
  code: string,
  errors?: Record<string, string[]>,
): ApiError {
  return new ApiError({
    type: `urn:workspace:${code}`,
    title: code,
    status,
    code,
    errors,
    correlationId: crypto.randomUUID(),
  })
}
