"use client"

import { MessageSquare } from "lucide-react"

import { cn } from "@/lib/utils"
import { usePathname } from "@/hooks/use-pathname"

import { ThemeSwitcher } from "./nav/theme-switcher"
import { Button } from "./ui/button"

// Grey like the nav text links, with the same background on hover.
export const NAV_ICON = "text-muted-foreground hover:text-foreground"

const NavActions = () => {
  const pathname = usePathname()

  return (
    <div className="flex items-center">
      <ThemeSwitcher />
      <Button
        asChild
        aria-label="Feedback"
        title="Feedback"
        variant="ghost"
        size="icon"
        className={cn(NAV_ICON, pathname === "/feedback" && "text-foreground")}>
        <a href="/feedback">
          <MessageSquare className="size-4" />
        </a>
      </Button>
    </div>
  )
}

export default NavActions
