// @vitest-environment jsdom
import { act, createElement, Profiler } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import ModsPrerequisiteGraph from "@/components/mods/mods-prerequisite-graph"
import type { DbPrerequisiteNode } from "@/lib/server/db/types"

class ResizeObserverStub {
  static instances: ResizeObserverStub[] = []
  callback: ResizeObserverCallback

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
    ResizeObserverStub.instances.push(this)
  }

  observe() {}
  unobserve() {}
  disconnect() {}

  trigger() {
    this.callback([], this as unknown as ResizeObserver)
  }
}

const NODE: DbPrerequisiteNode = {
  title: "Example module",
  requires: ["CS0001"],
  requiredBy: ["CS2000"]
}

describe("ModsPrerequisiteGraph measurement", () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    vi.stubGlobal("ResizeObserver", ResizeObserverStub)
    ResizeObserverStub.instances = []
    container = document.createElement("div")
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it("does not re-render when ResizeObserver reports unchanged geometry", () => {
    let commits = 0

    act(() => {
      root.render(
        createElement(
          Profiler,
          { id: "graph", onRender: () => commits++ },
          createElement(ModsPrerequisiteGraph, {
            moduleCode: "CS1000",
            node: NODE,
            graph: {}
          })
        )
      )
    })

    const afterMount = commits
    expect(afterMount).toBeGreaterThan(0)

    const observer = ResizeObserverStub.instances.at(-1)
    expect(observer).toBeDefined()

    act(() => observer!.trigger())
    const afterFirst = commits
    act(() => observer!.trigger())
    act(() => observer!.trigger())
    act(() => observer!.trigger())

    expect(afterFirst).toBeLessThanOrEqual(afterMount + 1)
    expect(commits).toBe(afterFirst)
  })
})
