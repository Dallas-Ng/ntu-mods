import { siteConfig } from "@/config/site"
import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"
import { cardVariants, controlOnCard } from "@/components/ui/card"
import { TextLink, CardCta } from "@/components/ui/text-link"
import { NewBadge } from "@/components/new-dot"
import { TOOL_PREVIEWS } from "@/components/tools/tool-previews"

// The two tools students ask about most, as large tiles with their guide.
const FEATURED: string[] = ["/tools/fgo-optimiser", "/tools/cgpa-planner"]

// Additional degree and audit tools, shown as a compact row underneath.
const SECONDARY: string[] = [
  "/tools/degree-audit",
  "/tools/au-requirements",
  "/tools/compare-programmes"
]

const LandingTools = () => {
  const featured = siteConfig.tools.filter((t) => FEATURED.includes(t.href))
  const secondary = siteConfig.tools.filter((t) => SECONDARY.includes(t.href))

  return (
    <section className="mx-auto max-w-7xl px-4">
      <div className="mb-10 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <h2 className="landing-reveal max-w-2xl text-3xl leading-none font-bold tracking-tighter md:text-4xl">
          Tools for your grades and degree
        </h2>
        <TextLink href="/tools" variant="action" className="text-base">
          All student tools
        </TextLink>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {featured.map((tool) => {
          const Preview = TOOL_PREVIEWS[tool.href]
          return (
            <div
              key={tool.href}
              className={cn(
                cardVariants(),
                "landing-reveal group flex flex-col justify-between gap-6 p-5 md:p-6"
              )}>
              <div className="space-y-5">
                {Preview && (
                  <div className="bg-background flex h-44 items-center justify-center overflow-hidden rounded-xl px-5 py-4 md:h-48 md:px-6">
                    <Preview />
                  </div>
                )}
                <div>
                  <h3 className="text-2xl leading-tight font-bold tracking-tight md:text-3xl">
                    {tool.name}
                    {tool.isNew && (
                      <NewBadge size="lg" className="ml-3 align-middle" />
                    )}
                  </h3>
                  <p className="mt-3 max-w-md text-sm md:text-base">
                    {tool.desc}
                  </p>
                </div>
              </div>
              <div className="grid gap-3 sm:w-fit sm:auto-cols-fr sm:grid-flow-col">
                <a href={tool.href} className={buttonVariants({ size: "xl" })}>
                  Open the tool
                </a>
                {tool.guide && (
                  <a
                    href={tool.guide.href}
                    className={cn(
                      controlOnCard,
                      "inline-flex h-12 items-center justify-center rounded-md px-6 text-sm font-semibold whitespace-nowrap md:px-8"
                    )}>
                    {tool.guide.label}
                  </a>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {secondary.map((tool) => {
          const Preview = TOOL_PREVIEWS[tool.href]
          return (
            <a
              key={tool.href}
              href={tool.href}
              className={cn(
                cardVariants({ interactive: true }),
                "landing-reveal group flex flex-col justify-between gap-4 p-5"
              )}>
              <div className="space-y-4">
                {Preview && (
                  <div className="bg-background flex h-36 items-center justify-center overflow-hidden rounded-xl px-4 py-3">
                    <Preview compact />
                  </div>
                )}
                <div>
                  <h3 className="text-base leading-snug font-bold">
                    {tool.name}
                    {tool.isNew && (
                      <NewBadge size="md" className="ml-2 align-middle" />
                    )}
                  </h3>
                  <p className="text-muted-foreground mt-2 text-sm">
                    {tool.desc}
                  </p>
                </div>
              </div>
              <CardCta>Open</CardCta>
            </a>
          )
        })}
      </div>
    </section>
  )
}

export default LandingTools
