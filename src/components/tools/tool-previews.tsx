import { cn } from "@/lib/utils"
import AssistantPreview from "@/components/tools/assistant-preview"

export type ToolPreviewProps = {
  compact?: boolean
}

// Static miniatures of each tool so cards read differently at a glance.
// Sized to fit cleanly inside an h-36 compact stage and an h-44/h-48 landing stage.
export const FgoPreview = ({ compact = false }: ToolPreviewProps) => (
  <div
    className={cn(
      "w-full max-w-xs text-xs",
      compact ? "space-y-1" : "space-y-1.5"
    )}
    aria-hidden>
    {!compact && (
      <div className="text-muted-foreground flex justify-between px-2.5 pb-0.5 font-medium tracking-wide uppercase">
        <span>Module</span>
        <span>Result</span>
      </div>
    )}
    {[
      ["CSC1001", "D+", true],
      ["MAT2002", "B+", false],
      ["ECO1003", "C", true]
    ].map(([code, grade, picked]) => (
      <div
        key={code as string}
        className={cn(
          "flex items-center justify-between rounded-lg px-2.5 transition-colors duration-200 motion-reduce:transition-none",
          compact ? "py-1" : "py-1.5",
          picked
            ? "bg-primary-subtle group-hover:bg-accent"
            : "bg-muted group-hover:bg-accent"
        )}>
        <span className="font-mono">
          {code}{" "}
          <span className="text-muted-foreground ml-1 font-sans">{grade}</span>
        </span>
        <span
          className={cn(
            "w-10 rounded-full py-0.5 text-center font-semibold",
            picked
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground"
          )}>
          {picked ? "P" : "Keep"}
        </span>
      </div>
    ))}
    <p className="flex justify-between px-2.5 pt-0.5">
      <span className="text-muted-foreground">Projected CGPA</span>
      <span className="tabular-nums">
        <span className="text-muted-foreground line-through">3.72</span>{" "}
        <span className="text-success font-semibold">3.91</span>
      </span>
    </p>
  </div>
)

export const CgpaPreview = ({ compact = false }: ToolPreviewProps) => (
  <div
    className={cn(
      "w-full max-w-xs text-xs",
      compact ? "space-y-2" : "space-y-2.5"
    )}
    aria-hidden>
    {[
      {
        label: "Highest Distinction",
        min: "4.50+",
        status: "Out of reach",
        color: "bg-muted-foreground",
        widthClass: "w-[35%] group-hover:w-[40%]"
      },
      {
        label: "Distinction",
        min: "4.00+",
        status: "Within reach",
        color: "bg-primary",
        widthClass: "w-[72%] group-hover:w-[82%]"
      },
      {
        label: "Merit",
        min: "3.50+",
        status: "Secured",
        color: "bg-success",
        widthClass: "w-full"
      }
    ].map(({ label, min, status, color, widthClass }) => (
      <div key={label} className="space-y-1">
        <div className="flex justify-between gap-2">
          <span className="truncate font-medium">
            {label}{" "}
            {!compact && <span className="text-muted-foreground">{min}</span>}
          </span>
          <span className="text-muted-foreground shrink-0">{status}</span>
        </div>
        <div className="bg-muted h-1.5 overflow-hidden rounded-full">
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none",
              color,
              widthClass
            )}
          />
        </div>
      </div>
    ))}
    {!compact && (
      <p className="bg-muted text-muted-foreground rounded-lg px-2.5 py-1.5">
        Average grade needed:{" "}
        <span className="text-foreground font-semibold">B+</span> over 54 AU
      </p>
    )}
  </div>
)

export const DegreeAuditPreview = ({ compact = false }: ToolPreviewProps) => (
  <div
    className={cn(
      "w-full max-w-xs text-xs",
      compact ? "space-y-2" : "space-y-2.5"
    )}
    aria-hidden>
    {[
      {
        label: "Core",
        value: "70 / 70 AU",
        status: "Done",
        color: "bg-success",
        widthClass: "w-full"
      },
      {
        label: "ICC",
        value: "24 / 32 AU",
        status: "8 AU left",
        color: "bg-primary",
        widthClass: "w-[75%] group-hover:w-[82%]"
      },
      {
        label: "BDE",
        value: "6 / 18 AU",
        status: "12 AU left",
        color: "bg-warning",
        widthClass: "w-[33%] group-hover:w-[42%]"
      }
    ].map(({ label, value, status, color, widthClass }) => (
      <div key={label} className="space-y-1">
        <div className="flex justify-between gap-2">
          <span className="font-medium">
            {label}{" "}
            <span className="text-muted-foreground tabular-nums">{value}</span>
          </span>
          <span className="text-muted-foreground shrink-0">{status}</span>
        </div>
        <div className="bg-muted h-1.5 overflow-hidden rounded-full">
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none",
              color,
              widthClass
            )}
          />
        </div>
      </div>
    ))}
    {!compact && (
      <p className="bg-muted text-muted-foreground rounded-lg px-2.5 py-1.5">
        Source:{" "}
        <span className="text-foreground font-semibold">Degree Audit PDF</span>
      </p>
    )}
  </div>
)

export const AuRequirementsPreview = ({
  compact = false
}: ToolPreviewProps) => (
  <div
    className={cn(
      "w-full max-w-xs text-xs",
      compact ? "space-y-2" : "space-y-2.5"
    )}
    aria-hidden>
    <div className="flex h-2.5 w-full overflow-hidden rounded-full">
      <div className="bg-primary w-[44%]" />
      <div className="bg-foreground w-[20%]" />
      <div className="bg-success w-[19%]" />
      <div className="bg-warning w-[17%]" />
    </div>
    <div className="grid grid-cols-2 gap-1.5">
      {[
        { label: "Core", au: "70 AU", swatch: "bg-primary" },
        { label: "Major PE", au: "32 AU", swatch: "bg-foreground" },
        { label: "ICC", au: "30 AU", swatch: "bg-success" },
        { label: "BDE", au: "28 AU", swatch: "bg-warning" }
      ].map(({ label, au, swatch }) => (
        <div
          key={label}
          className={cn(
            "bg-muted group-hover:bg-accent flex items-center justify-between gap-1 rounded-lg px-2 transition-colors duration-200 motion-reduce:transition-none",
            compact ? "py-1" : "py-1.5"
          )}>
          <span className="flex min-w-0 items-center gap-1.5 truncate font-medium">
            <span className={cn("size-2 shrink-0 rounded-full", swatch)} />
            {label}
          </span>
          <span className="text-muted-foreground shrink-0 tabular-nums">
            {au}
          </span>
        </div>
      ))}
    </div>
    <p className="flex justify-between px-1">
      <span className="text-muted-foreground">Total</span>
      <span className="font-semibold tabular-nums">160 AU</span>
    </p>
  </div>
)

export const CompareProgrammesPreview = ({
  compact = false
}: ToolPreviewProps) => {
  const rows = [
    { label: "Total AU", cs: "160", dsai: "160", highlight: false },
    { label: "Core", cs: "70", dsai: "70", highlight: false },
    { label: "BDE", cs: "12", dsai: "15", highlight: false },
    { label: "Minor", cs: "Short", dsai: "Fits", highlight: true }
  ]
  const visibleRows = compact ? rows.slice(1) : rows

  return (
    <div
      className={cn(
        "w-full max-w-xs text-xs",
        compact ? "space-y-1" : "space-y-1.5"
      )}
      aria-hidden>
      <div className="flex items-center px-2.5 pb-0.5">
        <span className="flex-1" />
        <span className="w-12 text-right font-medium">CS</span>
        <span className="w-12 text-right font-medium">DSAI</span>
      </div>
      {visibleRows.map(({ label, cs, dsai, highlight }) => (
        <div
          key={label}
          className={cn(
            "flex items-center rounded-lg px-2.5 transition-colors duration-200 motion-reduce:transition-none",
            compact ? "py-1" : "py-1.5",
            highlight
              ? "bg-primary-subtle group-hover:bg-accent"
              : "bg-muted group-hover:bg-accent"
          )}>
          <span className="text-muted-foreground flex-1">{label}</span>
          <span className="w-12 text-right tabular-nums">{cs}</span>
          <span className="w-12 text-right font-medium tabular-nums">
            {dsai}
          </span>
        </div>
      ))}
    </div>
  )
}

export const WallpaperPreview = ({ compact = false }: ToolPreviewProps) => (
  <div
    className={cn(
      "flex h-full items-end justify-center",
      compact ? "-mb-3" : "-mb-4"
    )}
    aria-hidden>
    <div
      className={cn(
        "bg-muted border-border space-y-1.5 rounded-t-[1.75rem] border-2 border-b-0 px-2.5 pt-2.5 pb-0",
        compact ? "w-32" : "w-36"
      )}>
      <div className="bg-muted-foreground mx-auto h-1 w-10 rounded-full" />
      <div className="text-muted-foreground text-center text-xs font-medium">
        Mon
      </div>
      <div className="bg-primary h-4 rounded" />
      <div className="bg-success h-6 rounded" />
      <div className="bg-warning h-5 rounded" />
      <div className="bg-destructive h-6 rounded" />
    </div>
  </div>
)

export const TOOL_PREVIEWS: Record<
  string,
  (props: ToolPreviewProps) => React.JSX.Element
> = {
  "/tools/fgo-optimiser": FgoPreview,
  "/tools/cgpa-planner": CgpaPreview,
  "/tools/degree-audit": DegreeAuditPreview,
  "/tools/au-requirements": AuRequirementsPreview,
  "/tools/compare-programmes": CompareProgrammesPreview,
  "/screenshot": WallpaperPreview,
  "/developers/mcp": ({ compact }) => <AssistantPreview compact={compact} />
}
