import type { APIRoute } from "astro"
import { env, waitUntil } from "cloudflare:workers"

import type { AnalyticsEvent } from "@/lib/analytics-events"
import { createPostHogClient, reportServerError } from "@/lib/posthog-server"
import {
  bodyTooLarge,
  isCrossSite,
  isJsonContentType,
  rateLimit,
  readTextLimited
} from "@/lib/server/guard"
import { json } from "@/lib/server/json"

export const prerender = false

const MAX_FEEDBACK_LENGTH = 10_000
const MAX_LOCAL_DATA_LENGTH = 200_000

// Feedback text plus the optional local-data dump, with room for JSON escaping.
const MAX_BODY_BYTES = 500_000

const reply = (body: unknown, status: number, extra?: HeadersInit) =>
  json(body, status, { "Cache-Control": "no-store", ...extra })

export const POST: APIRoute = async ({ request, url: requestUrl }) => {
  // Each accepted request sends an email, so refuse cross-site, oversized and
  // repeated posts before doing any work.
  if (isCrossSite(request, requestUrl.origin))
    return reply({ success: false, error: "Forbidden" }, 403)
  if (!isJsonContentType(request)) {
    return reply({ success: false, error: "Send application/json." }, 415)
  }
  if (bodyTooLarge(request, MAX_BODY_BYTES)) {
    return reply({ success: false, error: "Request too large" }, 413)
  }
  const limited = await rateLimit("FEEDBACK_LIMITER", request)
  if (limited) {
    return reply(
      { success: false, error: "Rate limit exceeded. Retry in a minute." },
      429,
      { "Retry-After": limited.headers.get("retry-after") ?? "60" }
    )
  }

  // Bindings, not process.env — Cloudflare only populates process.env through
  // nodejs_compat's process shim, which this worker deliberately runs an older
  // version of (see disable_nodejs_process_v2 in wrangler.jsonc). Astro v6
  // removed Astro.locals.runtime.env, so cloudflare:workers is the way in.
  const { RESEND_KEY, PUBLIC_POSTHOG_TOKEN } = env

  const raw = await readTextLimited(request, MAX_BODY_BYTES)
  if (raw === null) {
    return reply({ success: false, error: "Request too large" }, 413)
  }
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return reply({ success: false, error: "Invalid JSON body" }, 400)
  }

  const { feedback, author, distinctId, url, localData } = (data ?? {}) as {
    feedback?: unknown
    author?: unknown
    distinctId?: unknown
    url?: unknown
    localData?: unknown
  }

  if (typeof feedback !== "string" || feedback.trim() === "") {
    return reply({ success: false, error: "Feedback is required" }, 400)
  }
  if (feedback.length > MAX_FEEDBACK_LENGTH) {
    return reply({ success: false, error: "Feedback is too long" }, 400)
  }

  const authorLine = typeof author === "string" ? author.slice(0, 200) : ""
  const posthogDistinctId =
    typeof distinctId === "string" ? distinctId.slice(0, 128) : ""
  const pageUrl = typeof url === "string" ? url.slice(0, 2000) : ""
  const localDataLine =
    typeof localData === "string"
      ? localData.slice(0, MAX_LOCAL_DATA_LENGTH)
      : ""

  if (!RESEND_KEY) {
    reportServerError(
      PUBLIC_POSTHOG_TOKEN,
      waitUntil,
      "feedback",
      new Error("RESEND_KEY is not bound")
    )
    return reply({ success: false, error: "Feedback is not configured" }, 500)
  }

  const emailLines = [
    `From: ${authorLine}`,
    `PostHog distinct_id: ${posthogDistinctId || "unknown"}`,
    `Page: ${pageUrl || "unknown"}`,
    "",
    feedback
  ]
  if (localDataLine) {
    emailLines.push("", "--- Local data ---", localDataLine)
  }

  let res: Response
  try {
    res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_KEY}`
      },
      body: JSON.stringify({
        from: "feedback@ntumods.com",
        to: "ngdallas1@gmail.com",
        subject: "New Feedback on NTUMods",
        text: emailLines.join("\n")
      }),
      signal: AbortSignal.timeout(15_000)
    })
  } catch (error) {
    reportServerError(PUBLIC_POSTHOG_TOKEN, waitUntil, "feedback", error)
    return reply({ success: false, error: "Failed to send feedback" }, 502)
  }

  if (!res.ok) {
    const error = await res.text()
    reportServerError(
      PUBLIC_POSTHOG_TOKEN,
      waitUntil,
      "feedback",
      new Error(`Resend ${res.status}: ${error.slice(0, 500)}`)
    )
    // Production visitors get a plain message. Previews are behind Cloudflare
    // Access, so Resend's own words are only read by us, and they are the
    // fastest way to tell a stale key from an unverified sending domain.
    const isProduction =
      requestUrl.hostname === "ntumods.com" ||
      requestUrl.hostname === "www.ntumods.com"
    const reason = isProduction
      ? `Resend ${res.status}`
      : `Resend ${res.status}: ${error.slice(0, 300)}`
    return reply(
      { success: false, error: `Failed to send feedback (${reason})` },
      500
    )
  }

  // The feedback form only sends the visitor's PostHog ID with consent.
  if (PUBLIC_POSTHOG_TOKEN && posthogDistinctId) {
    const posthog = createPostHogClient(PUBLIC_POSTHOG_TOKEN)
    posthog.capture({
      distinctId: posthogDistinctId,
      event: "feedback_submitted" satisfies AnalyticsEvent,
      properties: {
        has_email: !!authorLine && authorLine !== "anon",
        feedback_length: feedback.length,
        included_local_data: Boolean(localDataLine),
        $current_url: pageUrl || undefined
      }
    })
    // Flush after the response is sent instead of blocking on it.
    waitUntil(posthog.shutdown())
  }

  return reply({ success: true }, 200)
}
