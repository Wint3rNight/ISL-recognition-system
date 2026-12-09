import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query'

import { getSign, listCategories, listSigns } from '../../core/api'
import type { Page, SignDetail, SignSummary } from '../../core/types'

// The dictionary's data, cached by TanStack Query (fresh for 5 minutes, set in app/providers.tsx).

// Signs matching a search and a category, one page of 50 at a time. `fetchNextPage` adds the next page ("Show more").
// While a new search loads, the previous results stay on screen instead of flashing back to skeletons.
export function useSigns(params: { search: string; category: string }) {
  return useInfiniteQuery({
    queryKey: ['signs', params.search, params.category],
    queryFn: ({ pageParam, signal }) => listSigns({ search: params.search, category: params.category, page: pageParam }, signal),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
    placeholderData: keepPreviousData,
  })
}

// One sign in full. Coming from the dictionary's grid, its name is already in the cache, so the page shows it at once
// (as placeholder data) while the rest loads.
export function useSign(slug: string) {
  const client = useQueryClient()
  return useQuery({
    queryKey: ['sign', slug],
    queryFn: ({ signal }) => getSign(slug, signal),
    placeholderData: () => fromList(client, slug),
  })
}

export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: ({ signal }) => listCategories(signal) })
}

// Looks for a sign in the dictionary pages already loaded, and fills in the fields a card doesn't carry with blanks.
function fromList(client: QueryClient, slug: string): SignDetail | undefined {
  for (const [, data] of client.getQueriesData<InfiniteData<Page<SignSummary>>>({ queryKey: ['signs'] })) {
    const found = data?.pages.flatMap((page) => page.results).find((sign) => sign.slug === slug)
    if (found) return { slug, name_en: found.name_en, name_hi: found.name_hi, category: null, notes: '', verification: 'unverified', related: [] }
  }
  return undefined
}
