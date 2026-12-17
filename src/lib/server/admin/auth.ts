import { env } from "cloudflare:workers"

import { bodyTooLarge, isCrossSite, rateLimit } from "@/lib/server/guard"

export const ADMIN_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer"
}
// prettier-ignore
const COOKIE = "ntumods_admin", TTL = 7 * 24 * 60 * 60 * 1000, MAX_AHEAD = 8 * 24 * 60 * 60 * 1000
const encoder = new TextEncoder()
const enc = (value: string) => encoder.encode(value)
export function adminEnabled(): boolean {
  const password = env.ADMIN_PASSWORD
  if (!password || !env.ADMIN_SESSION_SECRET) return false
  return import.meta.env.DEV || password.length >= 16
}
// prettier-ignore
const hmacKey = (secret: string, usage: KeyUsage) =>
  crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, [usage])
// prettier-ignore
const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
// prettier-ignore
function fromBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4)
  try { return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0)) } catch { return null }
}
// prettier-ignore
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0
// prettier-ignore
async function passwordMatches(input: string): Promise<boolean> {
  const { ADMIN_SESSION_SECRET: secret, ADMIN_PASSWORD: expected } = env
  if (!secret || !expected) return false
  const key = await hmacKey(secret, "sign")
  const [a, b] = await Promise.all([input, expected].map((value) => crypto.subtle.sign("HMAC", key, enc(value))))
  return sameBytes(new Uint8Array(a), new Uint8Array(b))
}
// prettier-ignore
export async function isSignedIn(request: Request): Promise<boolean> {
  if (!adminEnabled()) return false
  const secret = env.ADMIN_SESSION_SECRET
  const value = request.headers.get("cookie")?.match(/(?:^|;\s*)ntumods_admin=([^;]*)/)?.[1]
  if (!secret || !value) return false
  const [expPart, sigPart, ...rest] = value.split(".")
  if (!expPart || !sigPart || rest.length || !/^\d+$/.test(expPart)) return false
  const exp = Number(expPart)
  const now = Date.now()
  if (!Number.isSafeInteger(exp) || exp <= now || exp - now > MAX_AHEAD) return false
  const signature = fromBase64Url(sigPart)
  if (!signature) return false
  const key = await hmacKey(secret, "verify")
  return crypto.subtle.verify("HMAC", key, signature, enc(`admin:${expPart}`))
}
const secureSuffix = (url: URL) => (url.protocol === "https:" ? "; Secure" : "")
// prettier-ignore
async function sessionCookie(url: URL): Promise<string> {
  const secret = env.ADMIN_SESSION_SECRET
  if (!secret) throw new Error("ADMIN_SESSION_SECRET is not configured")
  const exp = Date.now() + TTL
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret, "sign"), enc(`admin:${exp}`))
  return `${COOKIE}=${exp}.${toBase64Url(new Uint8Array(signature))}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${TTL / 1000}${secureSuffix(url)}`
}
const clearCookie = (url: URL) =>
  `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureSuffix(url)}`
// prettier-ignore
export async function handleAdminPost(request: Request): Promise<Response> {
  const send = (status: number, extra: Record<string, string> = {}) =>
    new Response(null, { status, headers: { ...ADMIN_HEADERS, ...extra } })
  if (!adminEnabled()) return send(404)
  if (isCrossSite(request)) return send(403)
  if (bodyTooLarge(request, 4096)) return send(413)
  const form = await request.formData().catch(() => null)
  const url = new URL(request.url)
  if (form?.get("intent") === "logout") return send(303, { Location: "/cmd", "Set-Cookie": clearCookie(url) })
  const limited = await rateLimit("ADMIN_LOGIN_LIMITER", request)
  if (limited) {
    for (const [name, value] of Object.entries(ADMIN_HEADERS)) limited.headers.set(name, value)
    return limited
  }
  const password = form?.get("password")
  if (typeof password === "string" && (await passwordMatches(password))) {
    return send(303, { Location: "/cmd", "Set-Cookie": await sessionCookie(url) })
  }
  return send(303, { Location: "/cmd?error=1" })
}
