import { LinkArrow } from "@/components/ui/text-link"

export const BANNER_TEXT = "New: index vacancies, BDE pages and a faster site"
export const BANNER_HREF =
  "/changelog#index-vacancies-bde-pages-and-a-faster-site-2026-12-05"

/**
 * Derived from the text, so editing the banner re-shows it to people who closed
 * the previous one.
 */
export const BANNER_ID = (() => {
  let h = 0
  for (const c of BANNER_TEXT + BANNER_HREF) h = (h * 31 + c.charCodeAt(0)) | 0
  return (h >>> 0).toString(36)
})()

export const Banner = () => (
  <a href={BANNER_HREF} className="group">
    <div
      data-nosnippet
      className="bg-primary relative z-10 flex items-center justify-center px-2 py-1.5 md:p-1">
      <p className="text-primary-foreground text-center text-sm leading-[1.2] font-medium text-balance md:leading-5">
        {BANNER_TEXT}
        <LinkArrow className="ml-1 inline align-[-3px]" />
      </p>
    </div>
  </a>
)
