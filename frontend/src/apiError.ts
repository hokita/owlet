export class ApiError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`API error: ${status}`)
    this.name = 'ApiError'
    this.status = status
  }
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

export function isApiStatus(e: unknown, status: number): boolean {
  return e instanceof ApiError && e.status === status
}
