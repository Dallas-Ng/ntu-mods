import { describe, expect, it } from "vitest"

import pkg from "../../packages/cli/package.json"
import {
  findTool,
  run,
  toArguments,
  VERSION
} from "../../packages/cli/src/index.mjs"

const tools = [
  {
    name: "get_module",
    inputSchema: {
      properties: { code: { type: "string" } },
      required: ["code"]
    }
  },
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
      properties: {
        query: { type: "string" },
        limit: { type: "integer" },
        noExam: { type: "boolean" }
      }
    }
  }
]

/** Answers tools/list with `tools` and tools/call with `result`, as SSE. */
function server(result: unknown, init: ResponseInit = {}) {
  const calls: Record<string, unknown>[] = []
  const fetchImpl = async (_url: string, req: RequestInit) => {
    const body = JSON.parse(String(req.body))
    calls.push(body)
    const reply = body.method === "tools/list" ? { tools } : result
    return new Response(
      `event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: 1, result: reply })}\n\n`,
      {
        headers: { "content-type": "text/event-stream" },
        ...init
      }
    )
  }
  const out: string[] = []
  const err: string[] = []
  return {
    calls,
    out,
    err,
    io: {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      out: (t: string) => void out.push(t),
      err: (t: string) => void err.push(t),
      env: {}
    }
  }
}

describe("ntumods CLI", () => {
  it("keeps its version in step with package.json", () => {
    expect(VERSION).toBe(pkg.version)
  })

  it("finds a tool by its full name or its last words", () => {
    expect(findTool(tools, "get_module")?.name).toBe("get_module")
    expect(findTool(tools, "module")?.name).toBe("get_module")
    expect(findTool(tools, "indexes")?.name).toBe("get_module_indexes")
    expect(findTool(tools, "modules")?.name).toBe("search_modules")
    expect(findTool(tools, "nope")).toBeUndefined()
  })

  it("types options from the input schema and fills the main argument", () => {
    expect(
      toArguments(tools[2], ["data", "structures", "--limit", "5", "--no-exam"])
    ).toEqual({
      query: "data structures",
      limit: 5,
      noExam: true
    })
    expect(toArguments(tools[2], ["--no-exam", "false"])).toEqual({
      noExam: false
    })
    expect(toArguments(tools[0], ["SC1003"])).toEqual({ code: "SC1003" })
    expect(() => toArguments(tools[0], ["--bogus", "1"])).toThrow(
      /no option --bogus/
    )
  })

  it("calls the tool and prints its JSON", async () => {
    const s = server({ content: [{ type: "text", text: '{"code":"SC1003"}' }] })
    expect(await run(["module", "SC1003"], s.io)).toBe(0)
    expect(s.calls[1]).toMatchObject({
      method: "tools/call",
      params: { name: "get_module", arguments: { code: "SC1003" } }
    })
    expect(s.out).toEqual(['{\n  "code": "SC1003"\n}'])
  })

  it("exits 1 on a tool or HTTP error and 2 on bad usage", async () => {
    const toolError = server({
      isError: true,
      content: [{ type: "text", text: "No module" }]
    })
    expect(await run(["module", "ZZ9999"], toolError.io)).toBe(1)
    expect(toolError.err).toEqual(["No module"])

    const limited = server(
      {},
      { status: 429, headers: { "retry-after": "30" } }
    )
    expect(await run(["module", "SC1003"], limited.io)).toBe(1)
    expect(limited.err[0]).toMatch(/HTTP 429, retry after 30s/)

    const usage = server({})
    expect(await run(["nope"], usage.io)).toBe(2)
    expect(usage.calls).toHaveLength(1)
  })
})
