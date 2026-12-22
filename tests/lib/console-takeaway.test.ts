import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { serveTakeaway } from "@/astro/lib/console-takeaway"
import { fetchAllModules } from "@/hooks/use-all-modules"
import type { AllModule } from "@/types/mods"

vi.mock("@/hooks/use-all-modules", () => ({ fetchAllModules: vi.fn() }))

const MODULES = [
  { code: "OLD100", title: "Retired", au: "3.0", isCurrentSemester: false },
  { code: "SC1003", title: "100% Code", au: "3.0", isCurrentSemester: true }
] as AllModule[]

describe("takeaway()", () => {
  let log: ReturnType<typeof vi.spyOn>

  const order = async () => {
    const done = serveTakeaway()
    await vi.runAllTimersAsync()
    await done
    return log.mock.calls.at(-1) as string[]
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal("location", { origin: "https://example.test" })
    vi.mocked(fetchAllModules).mockResolvedValue(MODULES)
    log = vi.spyOn(console, "log").mockImplementation(() => {})
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("serves a random module offered this semester", async () => {
    const [format, ...args] = await order()
    expect(args).toContain("SC1003")
    expect(args).toContain("100% Code")
    expect(args).toContain("https://example.test/mods/SC1003")
    // One argument per %c or %s, or the message prints misaligned.
    expect(format.match(/%./g)).toHaveLength(args.length)
  })
})
