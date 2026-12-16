import {
  discardPendingAnalytics,
  getPageViewProperties,
  setAnalyticsClient,
  track
} from "@/lib/analytics"
import {
  hasAnalyticsConsent,
  onConsentChange,
  whenConsented
} from "@/lib/consent"
import { observeWebVitals } from "@/astro/lib/web-vitals"

const token = import.meta.env.PUBLIC_POSTHOG_TOKEN

// Errors thrown by scripts that browser extensions, in-app browsers and proxies
// inject into the page. They aren't from our code, so they only add noise to
// error tracking.
//
// Source: Sentry's "browser extensions" inbound filter, EXTENSION_EXC_VALUES
// (lines 10-61) and EXTENSION_EXC_SOURCES (lines 63-81), copied from
// https://github.com/getsentry/relay/blob/5b91b7b1ddb52bf58fc2e539a2b263fb94f3487b/relay-filter/src/browser_extensions.rs
// Pinned to that commit and frozen on purpose: it's a snapshot, not a live
// copy, so it only changes when we deliberately re-sync from a newer commit.
// Entries under "Not in Sentry's list" below are our own additions.
const INJECTED_MESSAGE = new RegExp(
  Object.freeze([
    // Random plugins/extensions
    "top\\.GLOBALS",
    "originalCreateNotification",
    "canvas.contentDocument",
    "MyApp_RemoveAllHighlights",
    "http://tt\\.epicplay\\.com",
    "Can't\\sfind\\svariable:\\sZiteReader",
    "jigsaw\\sis\\snot\\sdefined",
    "ComboSearch\\sis\\snot\\sdefined",
    "http://loading\\.retry\\.widdit\\.com/",
    "atomicFindClose",
    // Facebook
    "fb_xd_fragment",
    // ISP "optimizing" proxies
    "bmi_SafeAddOnload",
    "EBCallBackMessageReceived",
    // Chrome on iOS
    "_gCrWeb",
    "conduitPage",
    // Google Search app (iOS)
    "null\\sis\\snot\\san\\sobject\\s\\(evaluating\\s'elt.parentNode'\\)",
    "Can't\\sfind\\svariable:\\sgmo",
    // Dragon Web Extension
    "plugin\\.setSuspendState\\sis\\snot\\sa\\sfunction",
    // Chrome extension message passing failure
    "Extension\\scontext\\sinvalidated",
    "webkit-masked-url:",
    // Firefox extension touching a removed DOM node
    "can't\\saccess\\sdead\\sobject",
    // Wallet and ad-block extensions
    "Cannot\\sredefine\\sproperty:\\s(solana|ethereum|googletag)",
    // Chrome on iOS translation
    "undefined\\sis\\snot\\san\\sobject\\s\\(evaluating\\s'a\\..'\\)",
    // Cross-origin access denied, usually extensions
    "Permission\\sdenied\\sto\\saccess\\sproperty\\s",
    // Not in Sentry's list (ours): wallet extensions assigning window.ethereum
    // (issue #311), and other in-app browser bridges
    "window\\.ethereum",
    "\\bselectedAddress\\b",
    // Chrome's cross-origin frame error (issue #318); we never touch frames
    "Blocked\\sa\\sframe\\swith\\sorigin\\s.*\\sfrom\\saccessing\\sa\\scross-origin\\sframe",
    // Stale chunk after a deploy (issue #322); StaleChunkReload.astro reloads
    // onto the new build, so the rejection itself carries no signal
    "Failed\\sto\\sfetch\\sdynamically\\simported\\smodule",
    "error\\sloading\\sdynamically\\simported\\smodule",
    "Importing\\sa\\smodule\\sscript\\sfailed",
    "_AutofillCallbackHandler",
    "window\\.webkit\\.messageHandlers",
    "Java\\sobject\\sis\\sgone"
  ]).join("|"),
  "i"
)
const INJECTED_SOURCE = new RegExp(
  Object.freeze([
    "graph\\.facebook\\.com",
    "connect\\.facebook\\.net",
    "eatdifferent\\.com\\.woopra-ns\\.com",
    "static\\.woopra\\.com/js/woopra\\.js",
    "^chrome(-extension)?://",
    "^moz-extension://",
    "^safari(-web)?-extension://",
    "webkit-masked-url",
    "127\\.0\\.0\\.1:4001/isrunning",
    "webappstoolbarba\\.texthelp\\.com/",
    "metrics\\.itunes\\.apple\\.com\\.edgesuite\\.net/",
    "kaspersky-labs\\.com"
  ]).join("|"),
  "i"
)

type ExceptionFrame = { filename?: unknown }

type ExceptionEntry = {
  type?: unknown
  value?: unknown
  stacktrace?: { frames?: ExceptionFrame[] }
}

const IOS_WEBVIEW_BROWSERS = new Set(["Chrome iOS", "Google Search App"])

function isNamedFrame(
  frame: ExceptionFrame | undefined
): frame is { filename: string } {
  return (
    typeof frame?.filename === "string" &&
    frame.filename !== "<anonymous>" &&
    frame.filename !== "[native code]"
  )
}

// iOS WKWebView browsers (Chrome iOS, Google Search App, etc.) inject user
// scripts that can overflow the stack. WebKit reports them with the page URL
// as the frame filename instead of a .js file (issues #325, #380). Real stack
// overflows in our bundles always include a .js/.mjs frame.
function isIosInjectedOverflow(properties: Record<string, unknown>) {
  if (
    properties.$os !== "iOS" &&
    (typeof properties.$browser !== "string" ||
      !IOS_WEBVIEW_BROWSERS.has(properties.$browser))
  ) {
    return false
  }
  const list = properties.$exception_list
  if (!Array.isArray(list) || list.length === 0) return false
  return (list as ExceptionEntry[]).every((e) => {
    if (typeof e?.value !== "string" || !/call stack size/i.test(e.value))
      return false
    const named = (e.stacktrace?.frames ?? []).filter(isNamedFrame)
    return (
      named.length > 0 &&
      named.every((f) => !/\.m?js([?#]|$)/i.test(f.filename))
    )
  })
}

function isInjectedError(event: {
  event: string
  properties?: Record<string, unknown>
}) {
  if (event.event !== "$exception") return false
  if (event.properties && isIosInjectedOverflow(event.properties)) return true
  const list = event.properties?.$exception_list
  if (!Array.isArray(list)) return false
  return (list as ExceptionEntry[]).some((e) => {
    if (typeof e?.value === "string" && INJECTED_MESSAGE.test(e.value))
      return true
    // Like Sentry, judge by the throwing (last non-anonymous) frame, so an
    // extension further up the stack doesn't hide an error from our code.
    const frames = e?.stacktrace?.frames ?? []
    const last = frames.findLast(isNamedFrame)
    return (
      typeof last?.filename === "string" && INJECTED_SOURCE.test(last.filename)
    )
  })
}

// A promise rejected with something that isn't an Error (a DOM event, a bare
// object: issues #343 and #344) becomes PostHog's "<type> captured as exception
// with keys: …" placeholder, with no message and no stack — nothing to act on.
// Nothing here rejects with a non-Error, and every one of our catch handlers
// passes an Error to reportError, so these come from scripts in the page.
const NON_ERROR_VALUE = / captured as exception with keys: /

function isNonErrorException(properties: Record<string, unknown>) {
  const list = properties.$exception_list
  if (!Array.isArray(list) || list.length === 0) return false
  return (list as ExceptionEntry[]).every((e) => {
    if (typeof e?.value !== "string" || !NON_ERROR_VALUE.test(e.value))
      return false
    // A stack means something threw a real object we could look at; keep it.
    return (e.stacktrace?.frames ?? []).length === 0
  })
}

// Transient browser network noise that says nothing about our code: PostHog's
// own request timeout (issue #412), requests the browser aborted on navigation
// or unload (issue #434), and offline/blocked fetch failures (issue #413, the
// same patterns reportError skips in src/lib/analytics.ts). Real TypeErrors and
// DOMExceptions carry other messages or types and are kept.
const POSTHOG_REQUEST_TIMEOUT = /^PostHog request timed out after \d+ms$/
const ABORTED_REQUEST =
  /^(AbortError:\s*)?(The user aborted a request\.?|signal is aborted without reason)/i
const TRANSIENT_FETCH_FAILURE = /^(Failed to fetch|Load failed|NetworkError)/

function isTransientNetworkOrAbortError(properties: Record<string, unknown>) {
  const list = properties.$exception_list
  if (!Array.isArray(list) || list.length === 0) return false
  return (list as ExceptionEntry[]).some((e) => {
    if (typeof e?.value === "string" && POSTHOG_REQUEST_TIMEOUT.test(e.value))
      return true
    if (e?.type === "AbortError") return true
    if (typeof e?.value === "string" && ABORTED_REQUEST.test(e.value))
      return true
    return (
      e?.type === "TypeError" &&
      typeof e?.value === "string" &&
      TRANSIENT_FETCH_FAILURE.test(e.value)
    )
  })
}

/** `before_send`: true drops the event. */
export function isNoise(event: {
  event: string
  properties?: Record<string, unknown>
}) {
  if (isInjectedError(event)) return true
  return (
    event.event === "$exception" &&
    !!event.properties &&
    (isNonErrorException(event.properties) ||
      isTransientNetworkOrAbortError(event.properties))
  )
}

function routeProperties(pathname: string): Record<string, unknown> {
  const mod = /^\/mods\/([^/]+)\/?$/.exec(pathname)
  if (mod) return { page_type: "module", module_code: mod[1].toUpperCase() }
  const article = /^\/articles\/([^/]+)\/?$/.exec(pathname)
  if (article) return { page_type: "article", article_slug: article[1] }
  if (/^\/map\/?$/.test(pathname)) return { page_type: "map" }
  if (/^\/timetable\/share\/?$/.test(pathname))
    return { page_type: "shared_timetable" }
  return {}
}

/** Adds page-view context and URL-derived route fallbacks to $pageview. */
export function enrichPageView<
  T extends { event: string; properties?: Record<string, unknown> }
>(event: T, pathname?: string): T & { properties?: Record<string, unknown> } {
  if (event.event !== "$pageview") return event
  const properties: Record<string, unknown> = {
    ...getPageViewProperties(),
    ...event.properties
  }
  const path =
    pathname ?? (typeof location !== "undefined" ? location.pathname : "")
  for (const [key, value] of Object.entries(routeProperties(path))) {
    if (properties[key] === undefined) properties[key] = value
  }
  return { ...event, properties }
}

function initPosthog(posthog: typeof import("posthog-js").default) {
  posthog.init(token, {
    api_host: "/ingest",
    ui_host: "https://us.posthog.com",
    defaults: "2026-08-30",
    person_profiles: "identified_only",
    advanced_disable_feature_flags: true,
    capture_exceptions: true,
    autocapture: false,
    capture_pageleave: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_performance: false,
    debug: import.meta.env.DEV,
    disable_session_recording: true,
    request_batching: false,
    opt_out_persistence_by_default: true,
    before_send: (event) => {
      if (!event || !hasAnalyticsConsent() || isNoise(event)) return null
      return event.event === "$pageview" ? enrichPageView(event) : event
    },
    loaded: (ph) => {
      // Init only runs once consent is granted, but an earlier withdrawal
      // may have left PostHog's own opt-out flag set.
      ph.opt_in_capturing()
      setAnalyticsClient(ph)
      if (Math.random() < 0.1)
        observeWebVitals((report) => track("web_vital", report))
      // Withdrawing (or re-accepting) in the footer takes effect at once.
      onConsentChange((granted) => {
        if (granted) ph.opt_in_capturing()
        else ph.opt_out_capturing()
      })
    }
  })
}

// Skip entirely when the token is unset (local dev, forks, previews without it) —
// initialising with an undefined token still wires up autocapture and fires
// requests at /ingest that can never be attributed to a project.
//
// Waits for the window load event and then an idle moment, so PostHog never
// competes with the page's own loading, hydration or first interactions —
// the same deferral as GA in Analytics.astro.
//
// The SDK is downloaded and initialised only after explicit consent.
if (token) {
  onConsentChange((granted) => {
    if (!granted) discardPendingAnalytics()
  })
  const schedule = () => {
    const run = () =>
      whenConsented(() => {
        void import("posthog-js")
          .then(({ default: posthog }) => {
            whenConsented(() => initPosthog(posthog))
          })
          .catch(() => setAnalyticsClient(null))
      })
    if (typeof requestIdleCallback === "function") requestIdleCallback(run)
    else setTimeout(run, 0)
  }
  const afterLoad = () => whenConsented(schedule)
  if (document.readyState === "complete") afterLoad()
  else window.addEventListener("load", afterLoad, { once: true })
} else {
  setAnalyticsClient(null)
}
