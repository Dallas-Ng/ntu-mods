import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ORDER_STEPS, serveTakeaway } from "@/astro/lib/console-takeaway"
import { fetchAllModules } from "@/hooks/use-all-modules"
import type { AllModule } from "@/types/mods"

vi.mock("@/hooks/use-all-modules", () => ({ fetchAllModules: vi.fn() }))

const MODULES = [
  { code: "OLD100", title: "Retired", au: "3.0", isCurrentSemester: false },
  { code: "SC1003", title: "100% Code", au: "3.0", isCurrentSemester: true }
] as AllModule[]

describe("takeaway()", () => {
  let log: ReturnType<typeof vi.spyOn>

  const order = async (code?: unknown) => {
    const done = serveTakeaway(code)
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

  it("shows every pair of order messages once before repeating", async () => {
    for (const _ of ORDER_STEPS) await order()
    const logged: string[] = log.mock.calls.map((args: unknown[]) =>
      String(args[0])
    )
    for (const step of ORDER_STEPS.flat()) {
      expect(logged.filter((line) => line === `%c${step}`)).toHaveLength(1)
    }
  })

  it("serves a chosen module in any case, offered or not", async () => {
    expect(await order(" old100 ")).toContain("OLD100")
  })

  it("says so when the code is unknown or the list fails to load", async () => {
    expect(await order("zz9999")).toContain("ZZ9999")
    vi.mocked(fetchAllModules).mockResolvedValue([])
    expect((await order())[0]).toContain("kitchen is closed")
  })
})
