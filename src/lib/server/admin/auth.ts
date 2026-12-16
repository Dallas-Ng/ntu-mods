import { env } from "cloudflare:workers"

const COOKIE_NAME = "ntumods_admin"
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
const MAX_SESSION_AHEAD_MS = 8 * 24 * 60 * 60 * 1000

const encoder = new TextEncoder()

export const ADMIN_NO_STORE = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex"
}

export function adminConfigured(): boolean {
  return Boolean(env.ADMIN_PASSWORD && env.ADMIN_SESSION_SECRET)
}

function sessionSecret(): string | null {
  return env.ADMIN_SESSION_SECRET || null
}

async function hmacKey(secret: string, usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usages
  )
}

/** Compares equal-length byte arrays without early exit. */
function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i]
  }
  return diff === 0
}

export async function checkPassword(input: string): Promise<boolean> {
  const secret = sessionSecret()
  const expected = env.ADMIN_PASSWORD
  if (!secret || !expected) return false

  const key = await hmacKey(secret, ["sign"])
  const [inputDigest, expectedDigest] = await Promise.all([
    crypto.subtle.sign("HMAC", key, encoder.encode(input)),
    crypto.subtle.sign("HMAC", key, encoder.encode(expected))
  ])
  return constantTimeEqual(
    new Uint8Array(inputDigest),
    new Uint8Array(expectedDigest)
  )
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "")
}

function fromBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null
  const padded =
    value.replaceAll("-", "+").replaceAll("_", "/") +
    "=".repeat((4 - (value.length % 4)) % 4)
  try {
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    return bytes
  } catch {
    return null
  }
}

function readSessionCookie(request: Request): string | null {
  const header = request.headers.get("cookie")
  if (!header) return null

  const values: string[] = []
  for (const part of header.split(";")) {
    const index = part.indexOf("=")
    if (index === -1) continue
    if (part.slice(0, index).trim() !== COOKIE_NAME) continue
    values.push(part.slice(index + 1).trim())
  }
  return values.length === 1 ? (values[0] ?? null) : null
}

export async function isAdminRequest(request: Request): Promise<boolean> {
  if (!adminConfigured()) return false
  const secret = sessionSecret()
  if (!secret) return false

  const value = readSessionCookie(request)
  if (!value) return false

  const dot = value.indexOf(".")
  if (dot <= 0 || value.indexOf(".", dot + 1) !== -1) return false
  const expPart = value.slice(0, dot)
  const sigPart = value.slice(dot + 1)
  if (!/^\d+$/.test(expPart)) return false

  const exp = Number(expPart)
  if (!Number.isSafeInteger(exp)) return false
  const now = Date.now()
  if (exp <= now) return false
  if (exp - now > MAX_SESSION_AHEAD_MS) return false

  const signature = fromBase64Url(sigPart)
  if (!signature) return false

  const key = await hmacKey(secret, ["verify"])
  return crypto.subtle.verify(
    "HMAC",
    key,
    signature,
    encoder.encode(`admin:${expPart}`)
  )
}

function secureSuffix(url: URL): string {
  return url.protocol === "https:" ? "; Secure" : ""
}

export async function sessionCookie(url: URL): Promise<string> {
  const secret = sessionSecret()
  if (!secret) throw new Error("ADMIN_SESSION_SECRET is not configured")

  const exp = Date.now() + SESSION_TTL_MS
  const key = await hmacKey(secret, ["sign"])
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`admin:${exp}`)
  )
  const value = `${exp}.${toBase64Url(new Uint8Array(signature))}`
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_MS / 1000}${secureSuffix(url)}`
}

export function clearSessionCookie(url: URL): string {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureSuffix(url)}`
}
