import { siteConfig } from "@/config/site"
import { buttonVariants } from "@/components/ui/button"

export type RelatedToolHref =
  | "/tools/cgpa-planner"
  | "/tools/fgo-optimiser"
  | "/tools/degree-audit"
  | "/tools/au-requirements"
  | "/tools/compare-programmes"

const TOOL_NAMES = new Map<string, string>(
  siteConfig.tools.map((tool) => [tool.href, tool.name])
)

export function RelatedTools({
  tools,
  hrefOverrides
}: {
  tools: readonly RelatedToolHref[]
  hrefOverrides?: Partial<Record<RelatedToolHref, string>>
}) {
  return (
    <div className="space-y-2 border-t pt-4">
      <p className="text-muted-foreground text-xs font-medium">Related tools</p>
      <div className="flex flex-wrap items-center gap-2">
        {tools.map((href) => {
          const label = TOOL_NAMES.get(href)
          if (!label) return null
          return (
            <a
              key={href}
              href={hrefOverrides?.[href] ?? href}
              className={buttonVariants({ variant: "outline", size: "sm" })}>
              {label}
            </a>
          )
        })}
      </div>
    </div>
  )
}
