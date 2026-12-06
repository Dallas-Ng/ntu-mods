/**
 * `client:interaction` hydrates an island on the first pointerdown, focusin,
 * keydown or touchstart inside it, instead of when it scrolls into view.
 *
 * The island is still rendered on the server, so it paints and can be read
 * before any of its JavaScript arrives. Two things would otherwise be lost in
 * the gap between the first interaction and React taking over:
 *
 * - A click on a starter or the submit button, which is caught, cancelled and
 *   replayed on the same element once React has adopted it;
 * - Text typed into a controlled field, which React resets while hydrating, so
 *   the latest value, caret and focus are restored afterwards.
 *
 * `pointerenter` starts the import without hydrating, to shave a little off the
 * wait for a mouse user who is about to click.
 */
import type { ClientDirective } from "astro"

const INTERACTION_EVENTS = ["pointerdown", "focusin", "keydown", "touchstart"]
const PRELOAD_EVENTS = ["pointerenter"]
const FIELD_EVENTS = ["input", "keyup", "select", "focusin", "focusout"]
const SETTLE_TIMEOUT = 4000

type Field = HTMLInputElement | HTMLTextAreaElement

interface FieldSnapshot {
  path: number[]
  value: string
  start: number | null
  end: number | null
  focused: boolean
  scrollTop: number
}

const isField = (node: EventTarget | null): node is Field =>
  node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement

/** Index path from the island root to a descendant. */
const pathOf = (node: Element, root: Element): number[] | undefined => {
  const path: number[] = []
  let current: Element | null = node
  while (current && current !== root) {
    const parent: Element | null = current.parentElement
    if (!parent) return undefined
    path.unshift(Array.prototype.indexOf.call(parent.children, current))
    current = parent
  }
  return current === root ? path : undefined
}

const at = (root: Element, path: number[]): Element | null => {
  let current: Element | null = root
  for (const index of path) current = current?.children[index] ?? null
  return current
}

/**
 * React stamps a DOM node with a `__reactFiber$` key once it has adopted it
 * during hydration. Astro's `hydrate()` resolves before React's transition
 * runs, so this is what "the handlers are attached" looks like from outside.
 */
const adopted = (node: Element): boolean =>
  Object.keys(node).some((key) => key.startsWith("__reactFiber$"))

const frame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()))

const settle = async (node: Element): Promise<void> => {
  const deadline = performance.now() + SETTLE_TIMEOUT
  while (!adopted(node) && performance.now() < deadline) await frame()
}

/**
 * Set the value through the prototype setter, which React's own tracker does
 * not see. The `input` event dispatched afterwards then reads as a real change
 * and updates React state.
 */
const setValue = (field: Field, value: string): void => {
  const prototype =
    field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set
  if (setter) setter.call(field, value)
  else field.value = value
}

const interactionDirective: ClientDirective = (load, _options, el) => {
  let imported: ReturnType<typeof load> | undefined
  let started = false
  let finished = false
  const clicks: number[][] = []
  const fields = new Map<string, FieldSnapshot>()

  const importOnce = (): ReturnType<typeof load> => (imported ??= load())

  const snapshot = (field: Field): void => {
    const path = pathOf(field, el)
    if (!path) return
    const focused = document.activeElement === field
    fields.set(path.join("."), {
      path,
      value: field.value,
      start: focused ? field.selectionStart : null,
      end: focused ? field.selectionEnd : null,
      focused,
      scrollTop: field.scrollTop
    })
  }

  const onFieldEvent = (event: Event): void => {
    if (finished) return
    if (isField(event.target)) snapshot(event.target)
  }

  const onClick = (event: MouseEvent): void => {
    if (finished) return
    const target = event.target
    if (!(target instanceof Element)) return
    // Links work without React, and a replayed click could not carry a
    // modifier (open in a new tab) or user activation (target="_blank"), so
    // the browser handles those itself.
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      target.closest("a[href]")
    )
      return
    const path = pathOf(target, el)
    if (!path) return
    // React already owns this node, so its real handler will run normally.
    const node = at(el, path)
    if (node && adopted(node)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (clicks.length < 20) clicks.push(path)
    void run()
  }

  const restore = async (): Promise<void> => {
    for (const key of fields.keys()) {
      const before = fields.get(key)
      if (!before) continue
      const field = at(el, before.path)
      if (!isField(field)) continue
      await settle(field)
      // Take the value again: typing may have continued while React loaded.
      const latest = fields.get(key) ?? before
      if (field.value !== latest.value) {
        setValue(field, latest.value)
        field.dispatchEvent(new Event("input", { bubbles: true }))
      } else if (latest.value !== "") {
        // React leaves a value typed before hydration in the DOM but starts
        // its state empty, and its tracker adopts the typed value, so setting
        // the same value would not register as a change. Clear it and put it
        // back in the same task: the second input event carries the final
        // text, and the browser never paints the intermediate state.
        setValue(field, "")
        field.dispatchEvent(new Event("input", { bubbles: true }))
        setValue(field, latest.value)
        field.dispatchEvent(new Event("input", { bubbles: true }))
      }
      if (!latest.focused) continue
      field.focus({ preventScroll: true })
      try {
        field.setSelectionRange(
          latest.start ?? latest.value.length,
          latest.end ?? latest.value.length
        )
      } catch {
        // Number and email inputs have no text selection.
      }
      field.scrollTop = latest.scrollTop
    }
  }

  const replay = async (): Promise<void> => {
    // A click can land while hydration is still running. Replay each on the
    // same element, in order, once React owns it. The guard stops a replay
    // from feeding itself if hydration never finishes.
    let guard = 0
    while (clicks.length > 0 && guard++ < 20) {
      const batch = clicks.splice(0)
      for (const path of batch) {
        // A click can land on an icon inside the button; replay its nearest
        // HTML ancestor, which owns the handler and the activation behaviour.
        let target = at(el, path)
        while (target && !(target instanceof HTMLElement))
          target = target.parentElement
        if (!target) continue
        await settle(target)
        await frame()
        target.click()
      }
    }
  }

  const cleanup = (): void => {
    for (const name of INTERACTION_EVENTS)
      el.removeEventListener(name, onFirst, { capture: true })
    for (const name of PRELOAD_EVENTS) el.removeEventListener(name, preload)
    el.removeEventListener("click", onClick, { capture: true })
    for (const name of FIELD_EVENTS)
      el.removeEventListener(name, onFieldEvent, { capture: true })
  }

  async function run(): Promise<void> {
    if (started) return
    started = true
    for (const field of el.querySelectorAll<Field>("input, textarea"))
      snapshot(field)
    try {
      const hydrate = await importOnce()
      await hydrate()
    } catch (error) {
      // Astro already reports this as astro:hydration-error. Stop catching
      // clicks so the browser's own behaviour at least still works, and do
      // not replay: nothing would handle the clicks but a native submit.
      console.error("[interaction] hydration failed", error)
      finished = true
      cleanup()
      return
    }
    await restore()
    await replay()
    finished = true
    cleanup()
  }

  const onFirst = (): void => {
    void run()
  }

  const preload = (): void => {
    void importOnce()
  }

  for (const name of INTERACTION_EVENTS)
    el.addEventListener(name, onFirst, { capture: true })
  for (const name of PRELOAD_EVENTS) el.addEventListener(name, preload)
  el.addEventListener("click", onClick, { capture: true })
  for (const name of FIELD_EVENTS)
    el.addEventListener(name, onFieldEvent, { capture: true })
}

export default interactionDirective
