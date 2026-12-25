"use client"

import { Smartphone } from "lucide-react"

import { track } from "@/lib/analytics"
import { useSearchParams } from "@/hooks/use-search-params"
import ButtonCollapsable from "@/components/button-collapsable"

interface Props {
  persistQuerystring?: boolean // typically used for share page
  /** Show the label on phones too, stretching to share the row. */
  labelled?: boolean
}

/**
 * Links to the screenshot page
 *
 * @param persistQuerystring - A boolean indicating whether to persist the
 *   querystring to the screenshot page.
 */
const StarsScreenshotButton = ({ persistQuerystring, labelled }: Props) => {
  let href = `/screenshot`
  const searchParams = useSearchParams()

  if (persistQuerystring) {
    href += `?${searchParams.toString()}`
  }

  return (
    <a
      href={href}
      onClick={() => track("timetable_screenshot_clicked")}
      className={labelled ? "flex-1 sm:flex-none" : undefined}>
      <ButtonCollapsable
        icon={Smartphone}
        text={
          labelled ? (
            <>
              <span className="sm:hidden">Wallpaper</span>
              <span className="hidden sm:inline">Make Wallpaper</span>
            </>
          ) : (
            "Make Wallpaper"
          )
        }
        aria-label="Make Wallpaper"
        labelled={labelled}
        className={labelled ? "w-full sm:w-auto" : undefined}
      />
    </a>
  )
}

export default StarsScreenshotButton
