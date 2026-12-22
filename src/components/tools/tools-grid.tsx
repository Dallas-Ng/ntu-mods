"use client"

import {
  BookOpen,
  Bot,
  Calculator,
  ClipboardCheck,
  GraduationCap,
  Scale,
  Smartphone,
  TrendingUp,
  type LucideIcon
} from "lucide-react"

import { siteConfig } from "@/config/site"
import { track } from "@/lib/analytics"
import { cn } from "@/lib/utils"
import { cardVariants, controlOnCard } from "@/components/ui/card"
import { CardCta } from "@/components/ui/text-link"
import { SectionHeading } from "@/components/header"
import { NewBadge } from "@/components/new-dot"
import { TOOL_PREVIEWS } from "@/components/tools/tool-previews"

const TOOL_ICONS: Record<string, LucideIcon> = {
  "/tools/fgo-optimiser": TrendingUp,
  "/tools/cgpa-planner": Calculator,
  "/tools/degree-audit": ClipboardCheck,
  "/tools/au-requirements": GraduationCap,
  "/tools/compare-programmes": Scale,
  "/screenshot": Smartphone,
  "/developers/mcp": Bot
}

const CATEGORIES = [
  {
    key: "grades",
    title: "Grades and results",
    subtitle:
      "For all batches. Use after results release, or to track graduation progress."
  },
  {
    key: "degree",
    title: "Degree planning",
    subtitle:
      "For incoming AY2026-27 Year 1 students checking AU budgets and comparing tracks."
  },
  {
    key: "utilities",
    title: "Timetable and AI",
    subtitle: "Export your schedule or connect an AI assistant to NTUMods."
  }
] as const

const ToolsGrid = () => (
  <div className="space-y-8">
    {CATEGORIES.map(({ key, title, subtitle }) => {
      const tools = siteConfig.tools.filter((tool) => tool.category === key)
      return (
        <section
          key={key}
          className="space-y-3"
          aria-labelledby={`tools-${key}`}>
          <div className="space-y-1">
            <SectionHeading id={`tools-${key}`}>{title}</SectionHeading>
            <p className="text-muted-foreground text-sm">{subtitle}</p>
          </div>
          <div
            className={cn(
              "grid gap-3 sm:grid-cols-2",
              tools.length >= 3 && "lg:grid-cols-3"
            )}>
            {tools.map((tool) => {
              const Icon = TOOL_ICONS[tool.href]
              const Preview = TOOL_PREVIEWS[tool.href]
              return (
                <div
                  key={tool.href}
                  className={cn(
                    cardVariants({ interactive: true }),
                    "group relative isolate flex flex-col justify-between gap-4 p-4 sm:p-5"
                  )}>
                  <div className="space-y-3">
                    {Preview && (
                      <div className="bg-background flex h-36 items-center justify-center overflow-hidden rounded-xl px-4 py-3">
                        <Preview compact />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {Icon && (
                            <Icon
                              className="text-muted-foreground size-4 shrink-0"
                              aria-hidden
                            />
                          )}
                          <h3 className="text-base leading-snug font-semibold">
                            <a
                              href={tool.href}
                              onClick={() =>
                                track("tool_opened", {
                                  tool: tool.name,
                                  source: "tools_page"
                                })
                              }
                              className="after:absolute after:inset-0 after:rounded-2xl">
                              {tool.name}
                            </a>
                          </h3>
                        </div>
                        {tool.isNew && <NewBadge size="sm" />}
                      </div>
                      <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
                        {tool.desc}
                      </p>
                    </div>
                    <p className="text-muted-foreground text-xs">
                      {[...tool.facts, tool.time].join(", ")}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <CardCta className="whitespace-nowrap">Open</CardCta>
                    {tool.guide && tool.guide.href !== tool.href && (
                      <a
                        href={tool.guide.href}
                        onClick={() =>
                          track("tool_guide_clicked", {
                            tool: tool.name,
                            source: "tools_page"
                          })
                        }
                        className={cn(
                          controlOnCard,
                          "relative z-10 inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap"
                        )}>
                        <BookOpen className="text-primary size-3" />
                        Guide
                      </a>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )
    })}
  </div>
)

export default ToolsGrid
