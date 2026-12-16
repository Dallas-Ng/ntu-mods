import { MODULE_CODE_RE } from "@/lib/module-constants"
import { MODULE_LABELS } from "@/lib/module-labels"
import type { DbExam, DbModule } from "@/lib/server/db/types"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"
import { TextLink } from "@/components/ui/text-link"
import { ModuleLabelChips } from "@/components/mods/module-label-chips"

interface Props {
  module: DbModule
  exam?: DbExam | null
  /** Codes that have a module page; prerequisites outside it stay plain text. */
  knownCodes?: string[]
}

const FIELDS: Array<{ key: keyof DbModule; label: string }> = [
  { key: "gradeType", label: "Grade Type" },
  { key: "prerequisite", label: "Prerequisite" }
]

export function hasValue(value: unknown): boolean {
  if (value === null || value === undefined) return false
  if (Array.isArray(value)) return value.length > 0
  return true
}

export function renderModuleValue(
  key: keyof DbModule,
  value: unknown,
  knownCodes?: ReadonlySet<string>
) {
  if (key === "prerequisite" && Array.isArray(value)) {
    const allCodes = (value as string[][]).flat()
    const unique = Array.from(new Set(allCodes))
    return unique.map((item, idx) => (
      <span key={item}>
        {MODULE_CODE_RE.test(item) && (!knownCodes || knownCodes.has(item)) ? (
          <TextLink href={`/mods/${item}`}>{item}</TextLink>
        ) : (
          item
        )}
        {idx < unique.length - 1 && ", "}
      </span>
    ))
  }
  if (Array.isArray(value)) return value.join(", ")
  if (key === "notOfferedAsBde" || key === "notOfferedAsUe") return "Yes"
  return String(value)
}

export const ROW_CLASS =
  "grid grid-cols-1 gap-0.5 sm:grid-cols-[9rem_1fr] sm:gap-4"

/**
 * The page gets the raw record, not AllModule, so the labels are rebuilt from
 * it. `noExam` is deliberately left off: a null exam row here could also mean
 * NTU has not released the timetable yet, and only the build knows which. That
 * label still shows on /mods, where the flag is precomputed.
 */
const moduleLabelsFor = ({ prerequisite, gradeType }: DbModule) =>
  MODULE_LABELS.filter(({ id }) =>
    id === "noPrerequisites"
      ? prerequisite === undefined
      : id === "passFail" && gradeType === "Pass/Fail"
  )

// Prerendering 4,420 /mods/[module] pages passes the same knownCodes array
// each time; cache its Set so we don't rebuild 4,420 entries per page.
const knownCodeSets = new WeakMap<readonly string[], Set<string>>()
function knownCodeSet(knownCodes: readonly string[]): Set<string> {
  let set = knownCodeSets.get(knownCodes)
  if (!set) {
    set = new Set(knownCodes)
    knownCodeSets.set(knownCodes, set)
  }
  return set
}

const ModsInfoTable = ({ module, exam, knownCodes }: Props) => {
  const labels = moduleLabelsFor(module)

  return (
    <div className="space-y-3">
      <dl className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <div className={ROW_CLASS}>
          <dt className="text-muted-foreground">AUs</dt>
          <dd>{module.au} AUs</dd>
        </div>

        {FIELDS.map(({ key, label }) => {
          const value = module[key]
          const has = hasValue(value)
          return (
            <div key={key} className={ROW_CLASS}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words">
                {has
                  ? renderModuleValue(
                      key,
                      value,
                      knownCodes && knownCodeSet(knownCodes)
                    )
                  : "None"}
              </dd>
            </div>
          )
        })}

        {labels.length > 0 && (
          <div className={ROW_CLASS}>
            <dt className="text-muted-foreground">Labels</dt>
            <dd className="min-w-0 space-y-1.5">
              <ModuleLabelChips labels={labels} tooltip={false} />
              <ul className="text-muted-foreground space-y-0.5 text-xs">
                {labels.map((label) => (
                  <li key={label.id}>
                    <span className="text-foreground">{label.label}:</span>{" "}
                    {label.description}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}

        <div className={ROW_CLASS}>
          <dt className="text-muted-foreground">Exam</dt>
          <dd>
            {exam
              ? `${exam.date}, ${exam.start_time} - ${exam.end_time}`
              : "None"}
          </dd>
        </div>
      </dl>

      {exam && (
        <p className="text-muted-foreground px-1 text-xs text-pretty">
          The Exam information shown may be subject to changes. Students are to
          check the finalised exam timetable with exam seat information, which
          will be available at the &apos;Examination Seating Arrangement&apos;
          webpage, 2 weeks before start of examination.
        </p>
      )}
    </div>
  )
}

export default ModsInfoTable
