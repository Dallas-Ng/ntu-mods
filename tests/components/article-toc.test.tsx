// @vitest-environment jsdom
import { act, createElement, Profiler } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import ArticleToc from "@/components/articles/article-toc"
import { ChangelogToc } from "@/components/changelog/changelog-toc"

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

describe("ArticleToc / ChangelogToc measurement", () => {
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

  it("ChangelogToc renders without looping when headingsByFilter is empty", () => {
    let commits = 0

    act(() => {
      root.render(
        createElement(
          Profiler,
          { id: "toc", onRender: () => commits++ },
          createElement(ChangelogToc, { headingsByFilter: {} })
        )
      )
    })

    expect(commits).toBe(1)
    expect(container.textContent).toBe("")
  })

  it("ArticleToc does not re-render when ResizeObserver reports unchanged dimensions", () => {
    const headings = [
      { id: "one", depth: 2, text: "One" },
      { id: "two", depth: 2, text: "Two" }
    ]
    let commits = 0

    act(() => {
      root.render(
        createElement(
          Profiler,
          { id: "toc", onRender: () => commits++ },
          createElement(ArticleToc, { headings })
        )
      )
    })

    const afterMount = commits
    expect(afterMount).toBeGreaterThan(0)

    const observer = ResizeObserverStub.instances.at(-1)
    expect(observer).toBeDefined()

    // The first callback may flush a render before React bails out; repeated
    // callbacks with the same dimensions must not keep committing.
    act(() => observer!.trigger())
    const afterFirst = commits
    act(() => observer!.trigger())
    act(() => observer!.trigger())
    act(() => observer!.trigger())

    expect(afterFirst).toBeLessThanOrEqual(afterMount + 1)
    expect(commits).toBe(afterFirst)
  })
})
