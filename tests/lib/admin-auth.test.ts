import { env } from "cloudflare:workers"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { POST as login } from "@/astro/pages/api/admin/login"
import {
  adminConfigured,
  checkPassword,
  isAdminRequest,
  sessionCookie
} from "@/lib/server/admin/auth"

const PASSWORD = "correct horse battery staple"
const SECRET = "test-session-secret"
const URL_ = new URL("https://ntumods.com/api/admin/login")

beforeEach(() => {
  env.ADMIN_PASSWORD = PASSWORD
  env.ADMIN_SESSION_SECRET = SECRET
})

afterEach(() => {
  delete env.ADMIN_PASSWORD
  delete env.ADMIN_SESSION_SECRET
  delete env.ADMIN_LOGIN_LIMITER
})

function base64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "")
}

async function signCookie(expMs: number, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  )
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`admin:${expMs}`)
    )
  )
  return `ntumods_admin=${expMs}.${base64Url(signature)}`
}

const requestWithCookie = (cookie: string) =>
  new Request("https://ntumods.com/command-center", { headers: { cookie } })

const cookiePair = (setCookie: string) => setCookie.split(";")[0]

const loginRequest = (init: RequestInit = {}) =>
  new Request(URL_, { method: "POST", ...init })

const submitPassword = (
  password: string,
  headers: Record<string, string> = {}
) =>
  loginRequest({
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      ...headers
    },
    body: new URLSearchParams({ password }).toString()
  })

const callLogin = async (request: Request) =>
  (await login({ request } as Parameters<typeof login>[0])) as Response

describe("checkPassword", () => {
  it("accepts the configured password", async () => {
    expect(await checkPassword(PASSWORD)).toBe(true)
  })

  it("rejects a wrong password", async () => {
    expect(await checkPassword("wrong password")).toBe(false)
  })

  it("rejects an empty password", async () => {
    expect(await checkPassword("")).toBe(false)
  })
})

describe("adminConfigured", () => {
  it("is true when both password and session secret are set", () => {
    expect(adminConfigured()).toBe(true)
  })

  it("is false when the password is missing", () => {
    delete env.ADMIN_PASSWORD
    expect(adminConfigured()).toBe(false)
  })

  it("is false when the session secret is missing", () => {
    delete env.ADMIN_SESSION_SECRET
    expect(adminConfigured()).toBe(false)
  })
})

describe("admin session cookie", () => {
  it("round-trips through sessionCookie and isAdminRequest", async () => {
    const setCookie = await sessionCookie(URL_)
    expect(setCookie).toContain("HttpOnly")
    expect(setCookie).toContain("SameSite=Strict")
    expect(setCookie).toContain("Path=/")
    expect(setCookie).toContain("Secure")

    const request = requestWithCookie(cookiePair(setCookie))
    expect(await isAdminRequest(request)).toBe(true)
  })

  it("omits Secure on plain http", async () => {
    const setCookie = await sessionCookie(new URL("http://localhost:4321/"))
    expect(setCookie).not.toContain("Secure")
  })

  it("rejects a tampered signature", async () => {
    const pair = cookiePair(await sessionCookie(URL_))
    const dot = pair.indexOf(".")
    const last = pair.at(-1) === "A" ? "B" : "A"
    const tampered = pair.slice(0, dot + 1) + pair.slice(dot + 1, -1) + last

    expect(await isAdminRequest(requestWithCookie(tampered))).toBe(false)
  })

  it("rejects an expired cookie", async () => {
    const cookie = await signCookie(Date.now() - 1000, SECRET)
    expect(await isAdminRequest(requestWithCookie(cookie))).toBe(false)
  })

  it("rejects a cookie more than eight days ahead", async () => {
    const cookie = await signCookie(
      Date.now() + 9 * 24 * 60 * 60 * 1000,
      SECRET
    )
    expect(await isAdminRequest(requestWithCookie(cookie))).toBe(false)
  })

  it("rejects a cookie signed with a different secret", async () => {
    env.ADMIN_SESSION_SECRET = "another-secret"
    const cookie = cookiePair(await sessionCookie(URL_))
    env.ADMIN_SESSION_SECRET = SECRET

    expect(await isAdminRequest(requestWithCookie(cookie))).toBe(false)
  })

  it("rejects malformed cookies", async () => {
    expect(
      await isAdminRequest(requestWithCookie("ntumods_admin=abc.def"))
    ).toBe(false)
    expect(
      await isAdminRequest(requestWithCookie("ntumods_admin=123.not-base64!"))
    ).toBe(false)
  })
})

describe("POST /api/admin/login", () => {
  it("redirects with a session cookie on the correct password", async () => {
    const res = await callLogin(submitPassword(PASSWORD))

    expect(res.status).toBe(303)
    expect(res.headers.get("location")).toBe("/command-center")
    expect(res.headers.get("cache-control")).toBe("private, no-store")
    expect(res.headers.get("x-robots-tag")).toBe("noindex")

    const setCookie = res.headers.get("set-cookie")
    expect(setCookie).toContain("ntumods_admin=")
    expect(
      await isAdminRequest(requestWithCookie(cookiePair(setCookie ?? "")))
    ).toBe(true)
  })

  it("redirects with an error on the wrong password", async () => {
    const res = await callLogin(submitPassword("wrong"))

    expect(res.status).toBe(303)
    expect(res.headers.get("location")).toBe("/command-center?error=1")
    expect(res.headers.get("set-cookie")).toBeNull()
    expect(res.headers.get("cache-control")).toBe("private, no-store")
    expect(res.headers.get("x-robots-tag")).toBe("noindex")
  })

  it("answers 404 when admin is unconfigured", async () => {
    delete env.ADMIN_PASSWORD
    const res = await callLogin(submitPassword(PASSWORD))

    expect(res.status).toBe(404)
    expect(res.headers.get("cache-control")).toBe("private, no-store")
  })

  it("answers 403 for a cross-site post", async () => {
    const res = await callLogin(
      submitPassword(PASSWORD, { origin: "https://evil.example" })
    )

    expect(res.status).toBe(403)
    expect(res.headers.get("cache-control")).toBe("private, no-store")
    expect(res.headers.get("set-cookie")).toBeNull()
  })

  it("keeps the auth headers when rate limited", async () => {
    env.ADMIN_LOGIN_LIMITER = { limit: async () => ({ success: false }) }
    const res = await callLogin(submitPassword(PASSWORD))

    expect(res.status).toBe(429)
    expect(res.headers.get("cache-control")).toBe("private, no-store")
    expect(res.headers.get("x-robots-tag")).toBe("noindex")
  })
})
