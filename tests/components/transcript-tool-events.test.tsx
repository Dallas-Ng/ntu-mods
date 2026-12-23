// @vitest-environment jsdom
import { act, createElement, type ComponentType } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { ParsedTranscript } from "@/lib/fgo"
import { saveSessionTranscript } from "@/lib/transcript-session"
import CgpaPlanner from "@/components/cgpa/cgpa-planner"
import FgoOptimiser from "@/components/fgo/fgo-optimiser"
import AuProgress from "@/components/programme-au/au-progress"

const { track, readTranscriptPdf } = vi.hoisted(() => ({
  track: vi.fn(),
  readTranscriptPdf: vi.fn()
}))

vi.mock("@/lib/analytics", () => ({ track, reportError: vi.fn() }))
vi.mock("@/lib/fgo", async (original) => ({
  ...(await original<typeof import("@/lib/fgo")>()),
  readTranscriptPdf
}))
vi.mock("@/hooks/use-timetable", () => ({
  useTimetable: () => ({ stateTimetable: {}, timetableIndex: 0 })
}))
vi.mock("@/hooks/use-all-modules", () => ({
  useAllModules: () => ({ modules: [] })
}))

const AUDIT: ParsedTranscript = {
  mods: [
    {
      id: "SC1003-1",
      code: "SC1003",
      name: "Introduction to Computational Thinking",
      term: "2024-2025 SEMESTER 1",
      au: 3,
      grade: "A",
      gp: 5,
      status: "graded",
      locked: false,
      courseGroup: "CORE"
    }
  ],
  statedCgpa: 5,
  format: "degree_audit",
  programme: "Computer Science (CSC)",
  requiredAu: { core: 58, majorPe: 24, icc: 32, bde: 21, total: 135 }
}

const TOOLS: [string, ComponentType][] = [
  ["cgpa", CgpaPlanner],
  ["fgo", FgoOptimiser],
  ["degree_audit", AuProgress]
]

let root: Root
let container: HTMLElement

const render = async (Tool: ComponentType) => {
  await act(async () => root.render(createElement(Tool)))
}

const upload = async () => {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
  Object.defineProperty(input, "files", {
    configurable: true,
    value: [new File(["pdf"], "audit.pdf", { type: "application/pdf" })]
  })
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }))
  })
}

const events = () => track.mock.calls.map(([name]) => name)

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
  sessionStorage.clear()
  track.mockClear()
  readTranscriptPdf.mockReset()
  container = document.body.appendChild(document.createElement("div"))
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe.each(TOOLS)("%s upload events", (prefix, Tool) => {
  it("sends one loaded event per upload", async () => {
    readTranscriptPdf.mockResolvedValue(AUDIT)
    await render(Tool)
    await upload()
    expect(events()).toEqual([`${prefix}_transcript_loaded`])
  })

  it("sends one failed event when the PDF cannot be read", async () => {
    readTranscriptPdf.mockRejectedValue(new Error("broken"))
    await render(Tool)
    await upload()
    expect(events()).toEqual([`${prefix}_upload_failed`])
  })

  it("explains and records a drop with no file, and counts attempts", async () => {
    readTranscriptPdf.mockRejectedValue(new Error("broken"))
    await render(Tool)
    const drop = new Event("drop", { bubbles: true, cancelable: true })
    Object.defineProperty(drop, "dataTransfer", {
      value: { files: [], types: ["text/uri-list"], items: [] }
    })
    await act(async () => {
      container.querySelector(".border-dashed")!.dispatchEvent(drop)
    })
    expect(container.textContent).toContain("There was no file")
    await upload()
    expect(track.mock.calls).toEqual([
      [
        `${prefix}_upload_failed`,
        {
          stage: "no_file",
          source: "drop",
          drop_files: 0,
          drop_from_page: true,
          drop_folder: false,
          attempt: 1
        }
      ],
      [`${prefix}_upload_failed`, expect.objectContaining({ attempt: 2 })]
    ])
  })

  it("ignores a cancelled file picker", async () => {
    await render(Tool)
    const input =
      container.querySelector<HTMLInputElement>('input[type="file"]')!
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }))
    })
    expect(events()).toEqual([])
  })

  it("records how a failed file was dropped", async () => {
    readTranscriptPdf.mockRejectedValue(new Error("broken"))
    await render(Tool)
    const drop = new Event("drop", { bubbles: true, cancelable: true })
    Object.defineProperty(drop, "dataTransfer", {
      value: {
        files: [new File([], "Jane Tan.html", { type: "text/html" })],
        types: ["text/uri-list", "Files"],
        items: []
      }
    })
    await act(async () => {
      container.querySelector(".border-dashed")!.dispatchEvent(drop)
    })
    const props = track.mock.calls[0][1]
    expect(props).toMatchObject({
      bytes: 0,
      file_ext: "web_page",
      source: "drop",
      drop_files: 1,
      drop_from_page: true,
      drop_folder: false
    })
    expect(JSON.stringify(props)).not.toContain("Jane")
  })

  it("sends nothing when it reuses a PDF loaded in another tool", async () => {
    saveSessionTranscript("audit.pdf", AUDIT)
    await render(Tool)
    expect(container.textContent).toContain("audit.pdf")
    expect(events()).toEqual([])
  })
})

describe("degree_audit events", () => {
  it("never sends the programme, module codes or grades", async () => {
    readTranscriptPdf.mockResolvedValue(AUDIT)
    await render(AuProgress)
    await upload()
    expect(track.mock.calls[0][1]).toEqual({
      attempt: 1,
      format: "degree_audit",
      modules: 1,
      required_au_read: true,
      programme_matched: true
    })
  })

  it("sends one edited event when edited AUs are saved", async () => {
    saveSessionTranscript("audit.pdf", AUDIT)
    await render(AuProgress)
    const edit = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Edit AUs")
    )!
    await act(async () => edit.click())
    expect(events()).toEqual([])
    await act(async () => {
      container
        .querySelector("form")!
        .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    })
    expect(track.mock.calls).toEqual([
      ["degree_audit_au_edited", { total_only: false }]
    ])
  })
})
