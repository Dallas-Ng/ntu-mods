/**
 * Stale-while-revalidate reads of the published JSON data. The module list (1.3
 * MB) and the per-semester indexes (1.9 MB) barely change, so a repeat visit or
 * a jump to another page can resolve them from the browser's Cache API in a few
 * milliseconds while a fresh copy is checked in the background.
 *
 * The cache name is versioned: bump it when the stored response shape changes,
 * which drops every old entry instead of reading mismatched data.
 *
 * Each stored copy carries the time it was last confirmed against the network.
 * A copy confirmed within the last few minutes is served without a background
 * check, so moving between pages does not refetch 1-3 MB on every view (the
 * conditional headers skip the HTTP cache) or leave a request in flight when
 * the page unloads. The files change at most daily.
 *
 * A copy stored under this build's data version (a hash of the published files)
 * cannot be out of date while this page is current, so it skips the check for a
 * day instead, which removes the round trip on most visits.
 *
 * Everything degrades to a plain fetch when Cache Storage is missing or blocked
 * (SSR, JSDOM, private browsing, Workers without the cache binding).
 */
const CACHE_NAME = "ntumods-data-v1"
const STORED_AT_HEADER = "x-ntumods-stored-at"
const DATA_VERSION_HEADER = "x-ntumods-data-version"
export const REVALIDATE_AFTER_MS = 10 * 60 * 1000
export const SAME_VERSION_REVALIDATE_AFTER_MS = 24 * 60 * 60 * 1000

/** Read per call so tests can stub it. Empty outside a build. */
const dataVersion = () => import.meta.env.PUBLIC_DATA_VERSION ?? ""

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

/** A copy of `response` with `text` as its body, stamped with the store time. */
function stamped(response: Response, text: string): Response {
  const headers = new Headers(response.headers)
  headers.set(STORED_AT_HEADER, String(Date.now()))
  const version = dataVersion()
  if (version) headers.set(DATA_VERSION_HEADER, version)
  else headers.delete(DATA_VERSION_HEADER)
  return new Response(text, {
    status: response.status,
    statusText: response.statusText,
    headers
  })
}

async function store(cache: Cache, url: string, response: Response) {
  try {
    await cache.put(url, response)
  } catch {
    // A failed write only costs the next visit a network round trip.
  }
}

function isFresh(response: Response) {
  const storedAt = Number(response.headers.get(STORED_AT_HEADER))
  if (!storedAt) return false
  const age = Date.now() - storedAt
  const version = dataVersion()
  const limit =
    version && response.headers.get(DATA_VERSION_HEADER) === version
      ? SAME_VERSION_REVALIDATE_AFTER_MS
      : REVALIDATE_AFTER_MS
  return age >= 0 && age < limit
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
    // Anything non-ok other than a 304 is ignored: the cached copy keeps
    // serving and the next visit tries again.
    if (response.status !== 304 && !response.ok) return

    // 304, or a 200 with the same content: the cached copy is current, so
    // restamp it to skip the check for a while.
    const text = response.status === 304 ? null : await response.text()
    if (text === null || !changedSince(cached, response, text)) {
      await store(cache, url, stamped(cached.response, cached.text))
      return
    }

    const data = JSON.parse(text) as T
    await store(cache, url, stamped(response, text))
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
  // With a data version, bypass the HTTP cache: a copy it kept from before a
  // deploy would otherwise be stored as this build's data and trusted for a
  // day. A no-cache request is still answered 304 when nothing changed.
  const response = await (dataVersion()
    ? fetch(url, { cache: "no-cache" })
    : fetch(url))
  if (response.status === 404) {
    if (options.allow404) return null
    throw new Error(`${url} 404`)
  }
  if (!response.ok) throw new Error(`${url} ${response.status}`)

  const text = await response.text()
  const data = JSON.parse(text) as T
  // Store without holding up the caller; a failed write is not a failed read.
  if (cache) void store(cache, url, stamped(response, text))
  return data
}

export async function fetchCachedJson<T>(
  url: string,
  options: FetchCachedJsonOptions<T> = {}
): Promise<T | null> {
  const cache = await openCache()
  if (!cache) return fetchNetwork<T>(url, options, null)

  const cached = await readCached<T>(cache, url)
  if (!cached) return fetchNetwork<T>(url, options, cache)

  // Answer from cache now, refresh quietly in the background unless the copy
  // was confirmed moments ago.
  if (!isFresh(cached.response)) void revalidate(cache, url, cached, options)
  return cached.data
}
