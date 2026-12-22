import { afterEach, describe, expect, it, vi } from "vitest"

import { runDeployChecks } from "../../scripts/deploy-checks.mjs"

const files = ["0001_init.sql", "0002_views.sql"]
const applied = (...names: string[]) =>
  vi.fn(() => names.map((name) => ({ name })))

describe("runDeployChecks", () => {
  afterEach(() => vi.restoreAllMocks())

  it("passes when every migration is applied", () => {
    expect(() =>
      runDeployChecks({ env: {}, files, query: applied(...files) })
    ).not.toThrow()
  })

  it("stops and names the command when a migration is pending", () => {
    expect(() =>
      runDeployChecks({ env: {}, files, query: applied("0001_init.sql") })
    ).toThrow(
      /missing 0002_views\.sql.*npx wrangler d1 migrations apply DB --remote/
    )
  })

  it("only warns when D1 cannot be read", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const query = vi.fn(() => {
      throw new Error("no permission")
    })
    expect(() => runDeployChecks({ env: {}, files, query })).not.toThrow()
    expect(warn).toHaveBeenCalledOnce()
  })

  it("stops on a missing required variable and warns on optional ones, in Workers Builds", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const env = { WORKERS_CI: "1", CLOUDFLARE_ACCOUNT_ID: "x" }
    expect(() =>
      runDeployChecks({ env, files, query: applied(...files) })
    ).toThrow("PUBLIC_POSTHOG_TOKEN")
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("CLOUDFLARE_PURGE_TOKEN")
    )
  })
})
