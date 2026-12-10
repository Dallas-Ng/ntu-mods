import { expect, it } from "vitest"

import pkg from "../../packages/cli/package.json"
import {
  findTool,
  run,
  toArguments,
  VERSION
} from "../../packages/cli/src/index.mjs"

const tools = [
  {
    name: "get_module_indexes",
    inputSchema: {
      properties: { code: { type: "string" } },
      required: ["code"]
    }
  },
  {
    name: "search_modules",
    inputSchema: {
      properties: { limit: { type: "integer" }, noExam: { type: "boolean" } }
    }
  }
]

it("keeps its version in step with package.json", () => {
  expect(VERSION).toBe(pkg.version)
})

it("finds tools by their last words and types options from the schema", () => {
  expect(findTool(tools, "indexes")).toBe(tools[0])
  expect(findTool(tools, "modules")).toBe(tools[1])
  expect(toArguments(tools[0], ["SC1003"])).toEqual({ code: "SC1003" })
  expect(
    toArguments(tools[1], ["data", "structures", "--limit", "5", "--no-exam"])
  ).toEqual({ query: "data structures", limit: 5, noExam: true })
  expect(toArguments(tools[1], ["--no-exam", "false"])).toEqual({
    noExam: false
  })
  expect(() => toArguments(tools[1], ["--bogus"])).toThrow(/--bogus/)
})

it("calls the tool over SSE, prints its JSON and exits 1 on a tool error", async () => {
  const sent: { method: string; params?: unknown }[] = []
  const reply = (result: unknown) =>
    new Response(
      `event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: 1, result })}\n\n`
    )
  let isError = false
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    sent.push(body)
    return reply(
      body.method === "tools/list"
        ? { tools }
        : { isError, content: [{ type: "text", text: '{"code":"SC1003"}' }] }
    )
  }) as unknown as typeof fetch
  const out: string[] = []
  const io = {
    fetchImpl,
    out: (t: string) => void out.push(t),
    err: (t: string) => void out.push(t),
    env: {}
  }

  expect(await run(["indexes", "SC1003"], io)).toBe(0)
  expect(sent[1].params).toEqual({
    name: "get_module_indexes",
    arguments: { code: "SC1003" }
  })
  expect(out).toEqual(['{\n  "code": "SC1003"\n}'])

  isError = true
  expect(await run(["indexes", "SC1003"], io)).toBe(1)
})
