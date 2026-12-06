"use client"

import { lazy, Suspense, useRef, useState } from "react"
import { Menu as MenuIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

import { SITE_MENU_ID } from "./nav-shared"
import { usePreload } from "./use-preload"

const loadMenu = () => import("./mobile-menu")
// Everything the drawer needs, vaul and the accordion included, is only used
// on phones and only once someone reaches for the menu.
const MobileMenu = lazy(loadMenu)

/**
 * The phone menu trigger. The button is part of the first paint; the drawer it
 * opens loads while the browser is idle, or as soon as the button is pointed at
 * or focused, so the first tap opens without waiting.
 */
const MobileNav = () => {
  const [ready, preload] = usePreload(loadMenu)
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        aria-label="Open navigation menu"
        aria-haspopup="dialog"
        // Until the drawer has loaded there is nothing to point at.
        aria-expanded={open && ready}
        aria-controls={open && ready ? SITE_MENU_ID : undefined}
        aria-busy={open && !ready}
        onPointerDown={preload}
        onFocus={preload}
        onClick={() => {
          preload()
          setOpen(true)
        }}
        size="icon"
        variant="ghost"
        className="md:hidden">
        <MenuIcon className="size-4" />
      </Button>

      {ready && (
        <Suspense fallback={null}>
          <MobileMenu
            open={open}
            onOpenChange={setOpen}
            returnFocusTo={triggerRef}
          />
        </Suspense>
      )}
    </>
  )
}

export default MobileNav
