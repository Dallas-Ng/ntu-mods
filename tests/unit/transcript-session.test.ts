import { afterEach, describe, expect, it, vi } from "vitest"

import type { ParsedTranscript } from "@/lib/fgo"
import {
  clearSessionTranscript,
  readSessionTranscript,
  saveSessionTranscript,
  TRANSCRIPT_SESSION_KEY
} from "@/lib/transcript-session"

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => {
      data.delete(key)
    },
    setItem: (key, value) => {
      data.set(key, value)
    }
  }
}

const parsed: ParsedTranscript = {
  mods: [],
  statedCgpa: 4.1,
  format: "degree_audit",
  programme: "COMPUTER SCIENCE"
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("transcript session cache", () => {
  it("saves and reads a parsed transcript under the shared key", () => {
    const sessionStorage = memoryStorage()
    vi.stubGlobal("window", { sessionStorage })

    saveSessionTranscript("degree-audit.pdf", parsed)

    expect(JSON.parse(sessionStorage.getItem(TRANSCRIPT_SESSION_KEY)!)).toEqual(
      { fileName: "degree-audit.pdf", parsed }
    )
    expect(readSessionTranscript()).toEqual({
      fileName: "degree-audit.pdf",
      parsed
    })
  })

  it("clears the cached transcript", () => {
    const sessionStorage = memoryStorage()
    vi.stubGlobal("window", { sessionStorage })
    saveSessionTranscript("transcript.pdf", {
      mods: [],
      statedCgpa: null,
      format: "transcript"
    })

    clearSessionTranscript()

    expect(sessionStorage.getItem(TRANSCRIPT_SESSION_KEY)).toBeNull()
    expect(readSessionTranscript()).toBeNull()
  })

  it("ignores malformed or incomplete cached values", () => {
    const sessionStorage = memoryStorage()
    vi.stubGlobal("window", { sessionStorage })

    sessionStorage.setItem(TRANSCRIPT_SESSION_KEY, "not json")
    expect(readSessionTranscript()).toBeNull()

    sessionStorage.setItem(TRANSCRIPT_SESSION_KEY, JSON.stringify({}))
    expect(readSessionTranscript()).toBeNull()

    sessionStorage.setItem(
      TRANSCRIPT_SESSION_KEY,
      JSON.stringify({ fileName: "a.pdf", parsed: { mods: "no" } })
    )
    expect(readSessionTranscript()).toBeNull()
  })

  it("returns safely when window or sessionStorage is unavailable", () => {
    expect(readSessionTranscript()).toBeNull()
    expect(() => saveSessionTranscript("a.pdf", parsed)).not.toThrow()
    expect(() => clearSessionTranscript()).not.toThrow()

    vi.stubGlobal("window", {
      get sessionStorage() {
        throw new Error("blocked")
      }
    })
    expect(readSessionTranscript()).toBeNull()
    expect(() => saveSessionTranscript("a.pdf", parsed)).not.toThrow()
    expect(() => clearSessionTranscript()).not.toThrow()
  })
})
