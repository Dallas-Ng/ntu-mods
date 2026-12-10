import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

import { MCP_TOOL_NAMES } from "@/lib/mcp/tools"

import {
  COMMANDS,
  DEFAULT_ENDPOINT,
  parseCommand,
  readRpcResponse,
  run,
  VERSION
} from "../../packages/cli/src/index.mjs"

const pkg = JSON.parse(
  readFileSync(
    new URL("../../packages/cli/package.json", import.meta.url),
    "utf8"
  )
)

/** A fetch stub that records the request and answers with one SSE message. */
function stubFetch(
  message: unknown,
  { status = 200, headers = {} as Record<string, string> } = {}
) {
  const calls: { url: string; init: RequestInit }[] = []
  const fetchImpl = async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(
      `event: message\ndata: ${JSON.stringify(message)}\n\n`,
      {
        status,
        headers: { "content-type": "text/event-stream", ...headers }
      }
    )
  }
  return { calls, fetchImpl }
}

function capture() {
  const out: string[] = []
  const err: string[] = []
  return {
    out,
    err,
    io: {
      stdout: (t: string) => void out.push(t),
      stderr: (t: string) => void err.push(t),
      env: {}
    }
  }
}

describe("ntumods CLI commands", () => {
  it("cover every public MCP tool and call no other", () => {
    const tools = Object.values(COMMANDS).map((c) => c.tool)
    expect(tools.sort()).toEqual([...MCP_TOOL_NAMES].sort())
  })

  it("keeps the version in step with package.json", () => {
    expect(VERSION).toBe(pkg.version)
    expect(pkg.bin.ntumods).toBe("bin/ntumods.mjs")
  })

  it("maps search text and filters onto search_modules arguments", () => {
    expect(
      parseCommand([
        "search",
        "data",
        "structures",
        "--school",
        "CSC",
        "--category",
        "gload",
        "--au",
        "3",
        "--no-exam",
        "--all-semesters",
        "--limit",
        "5"
      ])
    ).toMatchObject({
      kind: "call",
      tool: "search_modules",
      args: {
        query: "data structures",
        school: "CSC",
        category: "GLOAD",
        au: 3,
        noExam: true,
        currentSemesterOnly: false,
        limit: 5
      }
    })
  })

  it("sends only the arguments that were given", () => {
    expect(parseCommand(["search"])).toMatchObject({ args: {} })
    expect(
      parseCommand(["indexes", "mh1810", "--semester", "2"])
    ).toMatchObject({
      tool: "get_module_indexes",
      args: { code: "MH1810", semester: "2" }
    })
  })

  it("rejects bad usage", () => {
    expect(() => parseCommand(["module"])).toThrow(/one module code/)
    expect(() => parseCommand(["module", "A", "B"])).toThrow(/one module code/)
    expect(() => parseCommand(["search", "--limit", "many"])).toThrow(/number/)
    expect(() => parseCommand(["frobnicate"])).toThrow(/Unknown command/)
    expect(() => parseCommand(["search", "--bogus"])).toThrow()
    expect(() => parseCommand(["call", "get_module", "[1]"])).toThrow(/object/)
  })

  it("passes raw JSON arguments through call", () => {
    expect(
      parseCommand(["call", "get_module", '{"code":"SC1003"}'])
    ).toMatchObject({ tool: "get_module", args: { code: "SC1003" } })
  })
})

describe("readRpcResponse", () => {
  it("reads the matching message from an event stream", () => {
    const body =
      'event: message\ndata: {"jsonrpc":"2.0","method":"notifications/x"}\n\n' +
      'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}\n\n'
    expect(readRpcResponse(body, "text/event-stream", 1).result).toEqual({
      ok: true
    })
  })

  it("reads a plain JSON response", () => {
    const body = '{"jsonrpc":"2.0","id":1,"result":{"ok":true}}'
    expect(readRpcResponse(body, "application/json", 1).result).toEqual({
      ok: true
    })
  })

  it("fails when no message answers the request", () => {
    expect(() =>
      readRpcResponse(
        '{"jsonrpc":"2.0","id":2,"result":{}}',
        "application/json",
        1
      )
    ).toThrow(/no response/)
  })
})

describe("run", () => {
  it("posts a tools/call to the public endpoint and prints pretty JSON", async () => {
    const { calls, fetchImpl } = stubFetch({
      jsonrpc: "2.0",
      id: 1,
      result: { content: [{ type: "text", text: '{"code":"SC1003"}' }] }
    })
    const { out, io } = capture()
    expect(await run(["module", "sc1003"], { ...io, fetchImpl })).toBe(0)
    expect(calls[0].url).toBe(DEFAULT_ENDPOINT)
    const headers = calls[0].init.headers as Record<string, string>
    expect(headers.Accept).toBe("application/json, text/event-stream")
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({
      method: "tools/call",
      params: { name: "get_module", arguments: { code: "SC1003" } }
    })
    expect(out.join("\n")).toBe('{\n  "code": "SC1003"\n}')
  })

  it("exits 1 with the tool's message when the tool reports an error", async () => {
    const { fetchImpl } = stubFetch({
      jsonrpc: "2.0",
      id: 1,
      result: {
        isError: true,
        content: [{ type: "text", text: "No module ZZ9999 exists" }]
      }
    })
    const { err, io } = capture()
    expect(await run(["module", "ZZ9999"], { ...io, fetchImpl })).toBe(1)
    expect(err).toEqual(["No module ZZ9999 exists"])
  })

  it("reports a rate limit with its Retry-After", async () => {
    const { fetchImpl } = stubFetch(
      {},
      { status: 429, headers: { "retry-after": "30" } }
    )
    const { err, io } = capture()
    expect(await run(["semesters"], { ...io, fetchImpl })).toBe(1)
    expect(err[0]).toMatch(/HTTP 429.*Retry after 30 seconds/)
  })

  it("honours --endpoint and NTUMODS_MCP_URL", async () => {
    const reply = { jsonrpc: "2.0", id: 1, result: { content: [] } }
    const a = stubFetch(reply)
    await run(["semesters", "--endpoint", "http://localhost:4321/mcp"], {
      ...capture().io,
      fetchImpl: a.fetchImpl
    })
    expect(a.calls[0].url).toBe("http://localhost:4321/mcp")

    const b = stubFetch(reply)
    await run(["semesters"], {
      ...capture().io,
      env: { NTUMODS_MCP_URL: "http://example.test/mcp" },
      fetchImpl: b.fetchImpl
    })
    expect(b.calls[0].url).toBe("http://example.test/mcp")
  })

  it("exits 2 on bad usage without making a request", async () => {
    const { calls, fetchImpl } = stubFetch({})
    const { err, io } = capture()
    expect(await run(["exam"], { ...io, fetchImpl })).toBe(2)
    expect(calls).toHaveLength(0)
    expect(err[0]).toMatch(/^ntumods: /)
  })

  it("prints help and the version without a request", async () => {
    const { out, io } = capture()
    expect(await run([], io)).toBe(0)
    expect(out[0]).toMatch(/Usage: ntumods <command>/)
    expect(await run(["--version"], io)).toBe(0)
    expect(out[1]).toBe(VERSION)
  })
})
