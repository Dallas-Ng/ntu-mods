import { buttonVariants } from "@/components/ui/button"

export interface RelatedToolLink {
  href: string
  label: string
}

export function RelatedTools({ links }: { links: RelatedToolLink[] }) {
  return (
    <div className="space-y-2 border-t pt-4">
      <p className="text-muted-foreground text-xs font-medium">Related tools</p>
      <div className="flex flex-wrap items-center gap-2">
        {links.map((link) => (
          <a
            key={link.href}
            href={link.href}
            className={buttonVariants({ variant: "outline", size: "sm" })}>
            {link.label}
          </a>
        ))}
      </div>
    </div>
  )
}
