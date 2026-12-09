// Talks to the catalog API. Every call returns parsed JSON or throws an ApiError, so callers only handle one kind of
// failure. Like the rest of core/, nothing here imports React.

import { API_URL } from './config'
import type { Category, Page, Phrase, SignDetail, SignSummary } from './types'

// `status` is the HTTP status, or 0 when the server couldn't be reached at all.
export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function getJSON<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers: { Accept: 'application/json', ...init?.headers } })
  } catch (error) {
    // A cancelled request isn't a failure: pass it on untouched so the caller can ignore it.
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(0, "Couldn't reach the server.")
  }
  if (!response.ok) {
    // DRF puts its reason in `detail`; anything else falls back to the status text.
    const body = await response.json().catch(() => null)
    throw new ApiError(response.status, body?.detail ?? (response.statusText || `HTTP ${response.status}`))
  }
  return response.json() as Promise<T>
}

// Builds "?a=1&b=2" from the values that are set, or "" when none are.
function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(key, String(value))
  const text = search.toString()
  return text ? `?${text}` : ''
}

// Signs in pages of 50. `search` matches part of the English or Hindi name; `category` is a category slug.
export function listSigns(params: { search?: string; category?: string; page?: number }, signal?: AbortSignal): Promise<Page<SignSummary>> {
  return getJSON(`/api/v1/signs${query(params)}`, { signal })
}

export function getSign(slug: string, signal?: AbortSignal): Promise<SignDetail> {
  return getJSON(`/api/v1/signs/${encodeURIComponent(slug)}`, { signal })
}

export function listCategories(signal?: AbortSignal): Promise<Category[]> {
  return getJSON('/api/v1/categories', { signal })
}

export function listPhrases(situation?: string, signal?: AbortSignal): Promise<Phrase[]> {
  return getJSON(`/api/v1/phrases${query({ situation })}`, { signal })
}
