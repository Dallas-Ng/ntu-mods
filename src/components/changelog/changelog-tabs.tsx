import { cn } from "@/lib/utils"

type ChangelogTab = "product" | "data"

const TABS: { id: ChangelogTab; label: string; href: string }[] = [
  { id: "product", label: "Product updates", href: "/changelog" },
  { id: "data", label: "Data updates", href: "/changelog/data" }
]

/**
 * Zero-JS static switcher between the product changelog and data updates pages,
 * styled to match `TabsList` and `TabsTrigger` from `@/components/ui/tabs`.
 */
export const ChangelogTabs = ({ active }: { active: ChangelogTab }) => (
  <nav
    aria-label="Changelog sections"
    className="bg-muted text-muted-foreground inline-flex h-9 w-fit items-center justify-center rounded-lg p-[3px]">
    {TABS.map((tab) => {
      const isActive = tab.id === active
      return (
        <a
          key={tab.id}
          href={tab.href}
          aria-current={isActive ? "page" : undefined}
          className={cn(
            "focus-visible:ring-ring inline-flex h-[calc(100%-1px)] items-center justify-center rounded-md px-3 py-1 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:outline-none",
            isActive
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}>
          {tab.label}
        </a>
      )
    })}
  </nav>
)
