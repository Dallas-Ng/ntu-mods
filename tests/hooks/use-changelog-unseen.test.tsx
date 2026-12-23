// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import {
  CHANGELOG_IDS_ELEMENT_ID,
  CHANGELOG_SEEN_EVENT,
  CHANGELOG_SEEN_KEY
} from "@/lib/changelog-unseen"

let root: Root

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.resetModules()
  window.history.replaceState(null, "", "/changelog")
  localStorage.setItem(CHANGELOG_SEEN_KEY, "old:1")
  document.body.innerHTML = `<script type="application/json" id="${CHANGELOG_IDS_ELEMENT_ID}">["new:1","old:1"]</script><div id="root"></div>`
})

afterEach(async () => {
  await act(async () => root.unmount())
  localStorage.clear()
  vi.unstubAllGlobals()
})

it("leaves the seen marker for the changelog page script, then clears on its event", async () => {
  const { useChangelogUnseenCount } =
    await import("@/hooks/use-changelog-unseen")
  const Count = () => <>{useChangelogUnseenCount()}</>
  const container = document.getElementById("root")!
  root = createRoot(container)

  await act(async () => root.render(<Count />))
  expect(localStorage.getItem(CHANGELOG_SEEN_KEY)).toBe("old:1")
  expect(container.textContent).toBe("1")

  await act(async () => {
    localStorage.setItem(CHANGELOG_SEEN_KEY, "new:1")
    window.dispatchEvent(new Event(CHANGELOG_SEEN_EVENT))
  })
  expect(container.textContent).toBe("0")
})
