"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Monitor, Moon, Sun } from "lucide-react"
import { flushSync } from "react-dom"

import { track } from "@/lib/analytics"
import type { Theme } from "@/lib/theme"
import { cn } from "@/lib/utils"
import { useTheme } from "@/hooks/use-theme"

const OPTIONS: { value: Theme; label: string; icon: typeof Moon }[] = [
  { value: "dark", label: "Dark", icon: Moon },
  { value: "light", label: "Light", icon: Sun },
  { value: "system", label: "System", icon: Monitor }
]

const useThemeChoice = () => {
  const { theme, setTheme } = useTheme()
  const index = Math.max(
    0,
    OPTIONS.findIndex((option) => option.value === theme)
  )
  const choose = (next: Theme) => {
    setTheme(next)
    track("settings_theme_changed", { theme: next })
  }
  return { index, choose }
}

// data-theme-motion keeps these moving while applyTheme has every other
// transition switched off (globals.css). Only put it on elements that
// transition no colours.
const EASE = "ease-(--ease-out-strong)"

// Same as the main nav menus, so crossing the bar does not open the panel.
const HOVER_DELAY_MS = 100

type OptionProps = {
  option: (typeof OPTIONS)[number]
  name: string
  checked: boolean
  onChoose: (theme: Theme) => void
  iconOnly?: boolean
  className?: string
}

/** A native radio, so arrow keys and screen readers work without any code. */
const ThemeOption = ({
  option: { value, label, icon: Icon },
  name,
  checked,
  onChoose,
  iconOnly,
  className
}: OptionProps) => (
  <label
    title={label}
    className={cn(
      "group/option has-focus-visible:ring-ring/50 relative flex cursor-pointer items-center justify-center rounded-lg text-sm font-medium transition-colors select-none has-focus-visible:ring-[3px]",
      checked
        ? "text-foreground"
        : "text-muted-foreground hover:text-foreground",
      className
    )}>
    <input
      type="radio"
      name={name}
      value={value}
      checked={checked}
      onChange={() => onChoose(value)}
      className="sr-only"
    />
    <span
      data-theme-motion
      className={cn(
        "flex items-center gap-2 transition-transform duration-160 motion-reduce:transition-none",
        EASE,
        // A bare 16px icon needs a deeper press to be seen at all.
        iconOnly
          ? "motion-safe:group-active/option:scale-90"
          : "motion-safe:group-active/option:scale-95"
      )}>
      <Icon aria-hidden className="size-4 shrink-0" />
      {/* The phone bar drops its labels when three will not fit. */}
      <span
        className={cn("sr-only", !iconOnly && "@min-[17.5rem]:not-sr-only")}>
        {label}
      </span>
    </span>
  </label>
)

/**
 * The navbar switcher: an icon that grows downwards into a stack of three on
 * hover. A tap or Enter opens it too. It stays open after a choice, until the
 * pointer leaves, focus moves on, or a press lands outside.
 */
export const ThemeSwitcher = () => {
  const { index, choose } = useThemeChoice()
  const [open, setOpen] = useState(false)
  // Off until first use, so the saved theme's icon does not slide in on load.
  const [animate, setAnimate] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const name = useId()

  const show = () => {
    clearTimeout(hoverTimer.current)
    setAnimate(true)
    setOpen(true)
  }
  const hide = () => {
    clearTimeout(hoverTimer.current)
    // The options turn inert, which would drop the keyboard's place.
    if (rootRef.current?.contains(document.activeElement)) {
      triggerRef.current?.focus({ preventScroll: true })
    }
    setOpen(false)
  }

  useEffect(() => () => clearTimeout(hoverTimer.current), [])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) hide()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide()
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  // Leaving is quicker than arriving. Reduced motion keeps only the fades.
  const fade = animate
    ? cn(EASE, open ? "duration-250" : "duration-150")
    : "transition-none"
  const move = cn(fade, "motion-reduce:transition-none")

  return (
    <div
      ref={rootRef}
      className="relative h-9 w-10 shrink-0"
      // Touch fires these around every tap; there the button's click opens it.
      onPointerEnter={(event) => {
        if (event.pointerType === "touch") return
        clearTimeout(hoverTimer.current)
        hoverTimer.current = setTimeout(show, HOVER_DELAY_MS)
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch") hide()
      }}
      onBlur={(event) => {
        // Safari does not focus a clicked button, so no target is not "left".
        const next = event.relatedTarget
        if (next && !event.currentTarget.contains(next)) setOpen(false)
      }}>
      {/* Full height at once, so a fast pointer cannot outrun the growing
          panel and close it. */}
      <div
        className={cn(
          "absolute inset-x-0 -top-0.5 z-50",
          open ? "h-26" : "pointer-events-none h-10"
        )}>
        <div
          data-theme-motion
          className={cn(
            "relative transition-[height]",
            move,
            open ? "h-26" : "h-10"
          )}>
          <div
            data-theme-motion
            className={cn(
              "bg-popover absolute inset-0 rounded-xl border shadow-lg transition-opacity",
              fade,
              !open && "opacity-0"
            )}
          />
          {/* Clip, not hidden: focusing an option must not scroll it. */}
          <div className="absolute inset-0 overflow-clip rounded-xl p-1">
            {/* Closed, the stack is shifted so the current theme fills the
                button; opening slides every option to its own place. */}
            <div
              data-theme-motion
              role="radiogroup"
              aria-label="Theme"
              inert={!open}
              className={cn("relative transition-transform", move)}
              style={{
                transform: `translateY(${open ? 0 : index * -2}rem)`
              }}>
              <div
                data-theme-motion
                className={cn(
                  "bg-accent absolute inset-x-0 top-0 h-8 rounded-lg transition-[transform,opacity]",
                  animate && "motion-reduce:transition-opacity",
                  fade,
                  !open && "opacity-0"
                )}
                style={{ transform: `translateY(${index * 100}%)` }}
              />
              {OPTIONS.map((option, i) => (
                <ThemeOption
                  key={option.value}
                  option={option}
                  name={name}
                  checked={i === index}
                  onChoose={choose}
                  iconOnly
                  className={cn(
                    "h-8",
                    !open && i === index && "text-muted-foreground"
                  )}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      <button
        ref={triggerRef}
        type="button"
        aria-label={`Theme: ${OPTIONS[index].label}`}
        aria-expanded={open}
        tabIndex={open ? -1 : undefined}
        onClick={() => {
          flushSync(show)
          rootRef.current
            ?.querySelector<HTMLInputElement>("input:checked")
            ?.focus({ preventScroll: true })
        }}
        className={cn(
          "focus-visible:ring-ring/50 absolute inset-0 rounded-md outline-none focus-visible:ring-[3px]",
          open && "pointer-events-none"
        )}
      />
    </div>
  )
}

/** The phone menu's version: all three in view, one tap. */
export const ThemeSegments = () => {
  const { index, choose } = useThemeChoice()
  // Off until a choice: the menu mounts this on every opening, and the saved
  // theme arrives just after, which would slide the highlight each time.
  const [animate, setAnimate] = useState(false)
  const name = useId()

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      // A thumb that slides while tapping would swipe the drawer shut.
      data-vaul-no-drag
      className="bg-muted @container relative grid grid-cols-3 rounded-xl p-1">
      <div aria-hidden className="absolute inset-1">
        <div
          data-theme-motion
          className={cn(
            "bg-background dark:bg-accent h-full w-1/3 rounded-lg shadow-sm",
            animate &&
              cn(
                "transition-transform duration-250 motion-reduce:transition-none",
                EASE
              )
          )}
          style={{ transform: `translateX(${index * 100}%)` }}
        />
      </div>
      {OPTIONS.map((option, i) => (
        <ThemeOption
          key={option.value}
          option={option}
          name={name}
          checked={i === index}
          onChoose={(theme) => {
            setAnimate(true)
            choose(theme)
          }}
          className="h-8"
        />
      ))}
    </div>
  )
}
