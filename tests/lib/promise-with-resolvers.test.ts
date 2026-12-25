import { afterEach, beforeEach, expect, it, vi } from "vitest"

const native = Object.getOwnPropertyDescriptor(Promise, "withResolvers")

// pdf.js needs this in browsers without it, such as Chrome 109 (issue #512).
beforeEach(async () => {
  vi.resetModules()
  Reflect.deleteProperty(Promise, "withResolvers")
  await import("@/lib/promise-with-resolvers")
})

afterEach(() => {
  if (native) Object.defineProperty(Promise, "withResolvers", native)
})

const withResolvers = () =>
  (
    Promise as unknown as {
      withResolvers: () => {
        promise: Promise<unknown>
        resolve: (value: unknown) => void
        reject: (reason: unknown) => void
      }
    }
  ).withResolvers()

it("resolves and rejects from outside the promise", async () => {
  const ok = withResolvers()
  ok.resolve(1)
  await expect(ok.promise).resolves.toBe(1)

  const failed = withResolvers()
  failed.reject(new Error("no"))
  await expect(failed.promise).rejects.toThrow("no")
})
