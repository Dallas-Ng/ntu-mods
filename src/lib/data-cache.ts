/**
 * Stale-while-revalidate reads of the published JSON data. The module list (1.3
 * MB) and the per-semester indexes (1.9 MB) barely change, so a repeat visit or
 * a jump to another page can resolve them from the browser's Cache API in a few
 * milliseconds while a fresh copy is checked in the background.
 *
 * The cache name is versioned: bump it when the stored response shape changes,
 * which drops every old entry instead of reading mismatched data.
 *
 * Everything degrades to a plain fetch when Cache Storage is missing or blocked
 * (SSR, JSDOM, private browsing, Workers without the cache binding).
 */
const CACHE_NAME = "ntumods-data-v1"

export type FetchCachedJsonOptions<T> = {
  /** Receives fresher data when the background revalidation finds a change. */
  onUpdate?: (data: T) => void
  /** Resolve a 404 as `null` instead of rejecting. */
  allow404?: boolean
}

type CachedEntry<T> = {
  response: Response
  text: string
  data: T
}

async function openCache(): Promise<Cache | null> {
  if (typeof caches === "undefined") return null
  try {
    return await caches.open(CACHE_NAME)
  } catch {
    return null
  }
}

async function readCached<T>(
  cache: Cache,
  url: string
): Promise<CachedEntry<T> | null> {
  try {
    const response = await cache.match(url)
    if (!response?.ok) return null
    const text = await response.text()
    return { response, text, data: JSON.parse(text) as T }
  } catch {
    // A malformed or unreadable entry is a miss; the network path replaces it.
    return null
  }
}

function conditionalHeaders(response: Response): Record<string, string> {
  const etag = response.headers.get("etag")
  if (etag) return { "If-None-Match": etag }
  const lastModified = response.headers.get("last-modified")
  if (lastModified) return { "If-Modified-Since": lastModified }
  return {}
}

function changedSince<T>(
  cached: CachedEntry<T>,
  response: Response,
  text: string
) {
  const cachedEtag = cached.response.headers.get("etag")
  const freshEtag = response.headers.get("etag")
  if (cachedEtag || freshEtag) return cachedEtag !== freshEtag

  const cachedModified = cached.response.headers.get("last-modified")
  const freshModified = response.headers.get("last-modified")
  if (cachedModified || freshModified) return cachedModified !== freshModified

  // No validators (static JSON often has none), so compare the payload.
  return text !== cached.text
}

async function revalidate<T>(
  cache: Cache,
  url: string,
  cached: CachedEntry<T>,
  options: FetchCachedJsonOptions<T>
) {
  try {
    const response = await fetch(url, {
      headers: conditionalHeaders(cached.response)
    })
    // 304 means the cached copy is current; anything else non-ok is ignored
    // and the cached copy keeps serving until a later revalidation.
    if (response.status === 304 || !response.ok) return

    const stored = response.clone()
    const text = await response.text()
    if (!changedSince(cached, response, text)) return

    const data = JSON.parse(text) as T
    try {
      await cache.put(url, stored)
    } catch {
      // A failed write only costs the next visit a network round trip.
    }
    options.onUpdate?.(data)
  } catch {
    // Revalidation is best effort: the stale copy already answered the call.
  }
}

async function fetchNetwork<T>(
  url: string,
  options: FetchCachedJsonOptions<T>,
  cache: Cache | null
): Promise<T | null> {
  const response = await fetch(url)
  if (response.status === 404) {
    if (options.allow404) return null
    throw new Error(`${url} 404`)
  }
  if (!response.ok) throw new Error(`${url} ${response.status}`)

  if (cache) {
    try {
      await cache.put(url, response.clone())
    } catch {
      // Not being able to store is not a reason to fail the read.
    }
  }

  return (await response.json()) as T
}

export async function fetchCachedJson<T>(
  url: string,
  options: FetchCachedJsonOptions<T> = {}
): Promise<T | null> {
  const cache = await openCache()
  if (!cache) return fetchNetwork<T>(url, options, null)

  const cached = await readCached<T>(cache, url)
  if (!cached) return fetchNetwork<T>(url, options, cache)

  // Answer from cache now, refresh quietly in the background.
  void revalidate(cache, url, cached, options)
  return cached.data
}
