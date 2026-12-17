import { env } from "cloudflare:workers"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  ADMIN_HEADERS,
  adminEnabled,
  handleAdminPost,
  isSignedIn
} from "@/lib/server/admin/auth"
import { parseCheckReport } from "@/lib/server/admin/scrapes"
const PASSWORD = "correct horse battery staple"
const SECRET = "test-session-secret"
const URL_ = "https://ntumods.com/cmd"
beforeEach(() => {
  env.ADMIN_PASSWORD = PASSWORD
  env.ADMIN_SESSION_SECRET = SECRET
})
afterEach(() => {
  delete env.ADMIN_PASSWORD
  delete env.ADMIN_SESSION_SECRET
  delete env.ADMIN_LOGIN_LIMITER
  vi.useRealTimers()
  vi.unstubAllEnvs()
})
const post = (body: string, headers: Record<string, string> = {}) =>
  handleAdminPost(
    new Request(URL_, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        ...headers
      },
      body
    })
  )
const login = (password: string, headers: Record<string, string> = {}) =>
  post(new URLSearchParams({ password }).toString(), headers)
const req = (cookie: string) => new Request(URL_, { headers: { cookie } })
const expectHeaders = (res: Response) => {
  for (const [name, value] of Object.entries(ADMIN_HEADERS))
    expect(res.headers.get(name)).toBe(value)
}
describe("adminEnabled", () => {
  it("is false when a secret is missing", () => {
    expect(adminEnabled()).toBe(true)
    delete env.ADMIN_PASSWORD
    expect(adminEnabled()).toBe(false)
    env.ADMIN_PASSWORD = PASSWORD
    delete env.ADMIN_SESSION_SECRET
    expect(adminEnabled()).toBe(false)
  })
  it("rejects a 15 character password outside dev", () => {
    env.ADMIN_PASSWORD = "123456789012345"
    vi.stubEnv("DEV", false)
    expect(adminEnabled()).toBe(false)
  })
})
describe("handleAdminPost", () => {
  it("signs in with the right password and rejects a wrong one", async () => {
    const ok = await login(PASSWORD)
    expect(ok.status).toBe(303)
    expect(ok.headers.get("location")).toBe("/cmd")
    expectHeaders(ok)
    const pair = ok.headers.get("set-cookie")?.split(";")[0] ?? ""
    expect(pair).toContain("ntumods_admin=")
    expect(await isSignedIn(req(pair))).toBe(true)
    const bad = await login("wrong")
    expect(bad.status).toBe(303)
    expect(bad.headers.get("location")).toBe("/cmd?error=1")
    expect(bad.headers.get("set-cookie")).toBeNull()
    expectHeaders(bad)
  })
  it("blocks cross-site posts", async () => {
    const res = await login(PASSWORD, { origin: "https://evil.example" })
    expect(res.status).toBe(403)
    expect(res.headers.get("set-cookie")).toBeNull()
    expectHeaders(res)
  })
  it("clears the cookie on logout", async () => {
    const res = await post(new URLSearchParams({ intent: "logout" }).toString())
    expect(res.status).toBe(303)
    expect(res.headers.get("location")).toBe("/cmd")
    expect(res.headers.get("set-cookie")).toMatch(/^ntumods_admin=;.*Max-Age=0/)
    expectHeaders(res)
  })
  it("rejects tampered and expired cookies", async () => {
    const ok = await login(PASSWORD)
    const pair = ok.headers.get("set-cookie")?.split(";")[0] ?? ""
    // Flip the signature's first character: all 6 of its bits are significant.
    // The last one carries 2 padding bits that base64 decoding ignores, so
    // swapping A for B there left the signature unchanged 1 run in 16.
    const dot = pair.indexOf(".") + 1
    const tampered =
      pair.slice(0, dot) + (pair[dot] === "A" ? "B" : "A") + pair.slice(dot + 1)
    expect(await isSignedIn(req(tampered))).toBe(false)
    vi.useFakeTimers()
    vi.setSystemTime(Date.now() + 8 * 24 * 60 * 60 * 1000)
    expect(await isSignedIn(req(pair))).toBe(false)
  })
})
describe("parseCheckReport", () => {
  const REPORT = [
    "[Check] 2026;2",
    "  note: mdata: live 1150 -> new 1152 | +3 -1 ~12",
    "  note: 14 slots with no scheduled day (day=0)",
    "  OK - safe to publish",
    "[Check] 2026;1",
    "  PROBLEM: mdata total below threshold",
    "  PROBLEM: exams ab1234: day=0",
    "  ... and 3 more problems",
    "  52 problem(s) - do not publish"
  ].join("\n")
  it("parses diffs, notes, problems and OK lines", () => {
    expect(parseCheckReport(REPORT)).toEqual([
      {
        acadsem: "2026;2",
        ok: true,
        diffs: [
          {
            kind: "mdata",
            live: 1150,
            next: 1152,
            added: 3,
            removed: 1,
            changed: 12
          }
        ],
        notes: ["14 slots with no scheduled day (day=0)"],
        problems: [],
        moreProblems: 0
      },
      {
        acadsem: "2026;1",
        ok: false,
        diffs: [],
        notes: [],
        problems: ["mdata total below threshold", "exams ab1234: day=0"],
        moreProblems: 3
      }
    ])
  })
})
