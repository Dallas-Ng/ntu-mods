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
      { code: "CSC1001", grade: "D+", picked: true, delay: "delay-0" },
      { code: "MAT2002", grade: "B+", picked: false, delay: "delay-0" },
      { code: "ECO1003", grade: "C", picked: true, delay: "delay-150" }
    ].map(({ code, grade, picked, delay }) => (
      <div
        key={code}
        className={cn(
          "bg-muted flex items-center justify-between rounded-lg px-2.5 transition-colors duration-300 ease-out motion-reduce:transition-none",
          compact ? "py-1" : "py-1.5",
          picked && ["group-hover:bg-primary-subtle", delay]
        )}>
        <span className="font-mono">
          {code}{" "}
          <span className="text-muted-foreground ml-1 font-sans">{grade}</span>
        </span>
        <span
          className={cn(
            "w-10 rounded-full py-0.5 text-center font-semibold transition-colors duration-300 ease-out motion-reduce:transition-none",
            picked
              ? [
                  "bg-primary-subtle text-primary group-hover:bg-primary group-hover:text-primary-foreground",
                  delay
                ]
              : "text-muted-foreground"
          )}>
          {picked ? "P" : "Keep"}
        </span>
      </div>
    ))}
    <p className="flex items-center justify-between px-2.5 pt-0.5">
      <span className="text-muted-foreground">Projected CGPA</span>
      <span className="flex items-center gap-1.5 tabular-nums">
        <span className="text-muted-foreground line-through">3.72</span>
        <span className="text-success group-hover:bg-success-subtle rounded px-1 font-semibold opacity-70 transition-[background-color,opacity] delay-200 duration-300 ease-out group-hover:opacity-100 motion-reduce:transition-none">
          3.91
        </span>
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
        widthClass: "w-[28%] group-hover:w-[40%]",
        delay: "delay-0"
      },
      {
        label: "Distinction",
        min: "4.00+",
        status: "Within reach",
        color: "bg-primary",
        widthClass: "w-[62%] group-hover:w-[82%]",
        delay: "delay-75"
      },
      {
        label: "Merit",
        min: "3.50+",
        status: "Secured",
        color: "bg-success",
        widthClass: "w-[88%] group-hover:w-full",
        delay: "delay-150"
      }
    ].map(({ label, min, status, color, widthClass, delay }) => (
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
              "h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none",
              color,
              widthClass,
              delay
            )}
          />
        </div>
      </div>
    ))}
    {!compact && (
      <p className="bg-muted text-muted-foreground group-hover:bg-primary-subtle rounded-lg px-2.5 py-1.5 transition-colors delay-150 duration-300 ease-out motion-reduce:transition-none">
        Average grade needed:{" "}
        <span className="text-foreground group-hover:text-primary font-semibold transition-colors delay-150 duration-300 ease-out motion-reduce:transition-none">
          B+
        </span>{" "}
        over 54 AU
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
        widthClass: "w-[88%] group-hover:w-full",
        delay: "delay-0"
      },
      {
        label: "ICC",
        value: "24 / 32 AU",
        status: "8 AU left",
        color: "bg-primary",
        widthClass: "w-[60%] group-hover:w-[75%]",
        delay: "delay-75"
      },
      {
        label: "BDE",
        value: "6 / 18 AU",
        status: "12 AU left",
        color: "bg-warning",
        widthClass: "w-[22%] group-hover:w-[33%]",
        delay: "delay-150"
      }
    ].map(({ label, value, status, color, widthClass, delay }) => (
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
              "h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none",
              color,
              widthClass,
              delay
            )}
          />
        </div>
      </div>
    ))}
    {!compact && (
      <p className="bg-muted text-muted-foreground group-hover:bg-success-subtle rounded-lg px-2.5 py-1.5 transition-colors delay-150 duration-300 ease-out motion-reduce:transition-none">
        Source:{" "}
        <span className="text-foreground group-hover:text-success font-semibold transition-colors delay-150 duration-300 ease-out motion-reduce:transition-none">
          Degree Audit PDF
        </span>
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
    <div className="bg-muted flex h-2.5 w-full overflow-hidden rounded-full">
      <div className="bg-primary w-[38%] transition-[width] duration-500 ease-out group-hover:w-[44%] motion-reduce:transition-none" />
      <div className="bg-foreground w-[18%] transition-[width] delay-75 duration-500 ease-out group-hover:w-[20%] motion-reduce:transition-none" />
      <div className="bg-success w-[16%] transition-[width] delay-100 duration-500 ease-out group-hover:w-[19%] motion-reduce:transition-none" />
      <div className="bg-warning w-[14%] transition-[width] delay-150 duration-500 ease-out group-hover:w-[17%] motion-reduce:transition-none" />
    </div>
    <div className="grid grid-cols-2 gap-1.5">
      {[
        {
          label: "Core",
          au: "70 AU",
          swatch: "bg-primary",
          hoverBg: "group-hover:bg-primary-subtle",
          delay: "delay-0"
        },
        {
          label: "Major PE",
          au: "32 AU",
          swatch: "bg-foreground",
          hoverBg: "group-hover:bg-accent",
          delay: "delay-75"
        },
        {
          label: "ICC",
          au: "30 AU",
          swatch: "bg-success",
          hoverBg: "group-hover:bg-success-subtle",
          delay: "delay-100"
        },
        {
          label: "BDE",
          au: "28 AU",
          swatch: "bg-warning",
          hoverBg: "group-hover:bg-warning-subtle",
          delay: "delay-150"
        }
      ].map(({ label, au, swatch, hoverBg, delay }) => (
        <div
          key={label}
          className={cn(
            "bg-muted flex items-center justify-between gap-1 rounded-lg px-2 transition-colors duration-300 ease-out motion-reduce:transition-none",
            compact ? "py-1" : "py-1.5",
            hoverBg,
            delay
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
      <span className="group-hover:text-primary font-semibold tabular-nums transition-colors delay-150 duration-300 ease-out motion-reduce:transition-none">
        160 AU
      </span>
    </p>
  </div>
)

export const CompareProgrammesPreview = ({
  compact = false
}: ToolPreviewProps) => {
  const rows = [
    { label: "Total AU", cs: "135", dsai: "134", ce: "136" },
    { label: "Core", cs: "46", dsai: "60", ce: "64" },
    { label: "Major PE", cs: "35", dsai: "21", ce: "18" },
    { label: "BDE", cs: "20", dsai: "19", ce: "20" }
  ]
  const visibleRows = compact ? rows.slice(0, 3) : rows

  const slideDsai =
    "max-w-0 overflow-hidden opacity-0 transition-[max-width,opacity] duration-300 ease-out group-hover:max-w-11 group-hover:opacity-100 motion-reduce:max-w-11 motion-reduce:opacity-100 motion-reduce:transition-none"
  const slideCe =
    "max-w-0 overflow-hidden opacity-0 transition-[max-width,opacity] duration-300 delay-150 ease-out group-hover:max-w-11 group-hover:opacity-100 motion-reduce:max-w-11 motion-reduce:opacity-100 motion-reduce:transition-none"

  return (
    <div
      className={cn(
        "w-full max-w-xs text-xs",
        compact ? "space-y-1" : "space-y-1.5"
      )}
      aria-hidden>
      <div className="flex items-center px-2.5 pb-0.5">
        <span className="flex-1" />
        <span className="w-11 text-right font-medium">CS</span>
        <span className={slideDsai}>
          <span className="text-primary inline-block w-11 text-right font-medium">
            DSAI
          </span>
        </span>
        <span className={slideCe}>
          <span className="text-success inline-block w-11 text-right font-medium">
            CE
          </span>
        </span>
      </div>
      {visibleRows.map(({ label, cs, dsai, ce }) => (
        <div
          key={label}
          className={cn(
            "bg-muted flex items-center rounded-lg px-2.5",
            compact ? "py-1" : "py-1.5"
          )}>
          <span className="text-muted-foreground flex-1">{label}</span>
          <span className="w-11 text-right font-medium tabular-nums">{cs}</span>
          <span className={slideDsai}>
            <span className="text-primary inline-block w-11 text-right font-medium tabular-nums">
              {dsai}
            </span>
          </span>
          <span className={slideCe}>
            <span className="text-success inline-block w-11 text-right font-medium tabular-nums">
              {ce}
            </span>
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
      <div className="bg-muted-foreground group-hover:bg-foreground mx-auto h-1 w-10 rounded-full transition-colors duration-300 ease-out motion-reduce:transition-none" />
      <div className="text-muted-foreground group-hover:text-foreground text-center text-xs font-medium transition-colors duration-300 ease-out motion-reduce:transition-none">
        Mon
      </div>
      <div className="bg-primary h-4 w-[75%] rounded opacity-80 transition-[width,opacity] duration-300 ease-out group-hover:w-full group-hover:opacity-100 motion-reduce:transition-none" />
      <div className="bg-success h-6 w-[88%] rounded opacity-80 transition-[width,opacity] delay-75 duration-300 ease-out group-hover:w-full group-hover:opacity-100 motion-reduce:transition-none" />
      <div className="bg-warning h-5 w-[68%] rounded opacity-80 transition-[width,opacity] delay-150 duration-300 ease-out group-hover:w-full group-hover:opacity-100 motion-reduce:transition-none" />
      <div className="bg-destructive h-6 w-[80%] rounded opacity-80 transition-[width,opacity] delay-200 duration-300 ease-out group-hover:w-full group-hover:opacity-100 motion-reduce:transition-none" />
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
