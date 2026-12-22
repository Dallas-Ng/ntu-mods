import type { ReactNode } from "react"
import { CircleCheck, FlaskConical, Info, Upload, X } from "lucide-react"

import type { TranscriptFormat } from "@/lib/fgo"
import { Button } from "@/components/ui/button"

interface Props {
  /** Example data rather than the student's own transcript. */
  sample: boolean
  fileName: string
  format?: TranscriptFormat
  summary: string
  onUpload: () => void
  onClear?: () => void
  /** Optional warning strip attached to the bottom of the banner. */
  notice?: { title: string; body: ReactNode }
}

const FORMAT_LABEL: Record<TranscriptFormat, string> = {
  degree_audit: "Degree Audit",
  transcript: "Transcript"
}

// Replaces the drop zone once data is loaded. Sample data keeps nudging the
// student to upload their own transcript; a real upload just confirms it.
// Both states share one fixed-height row so swapping between them never
// shifts the page.
export function TranscriptSource({
  sample,
  fileName,
  format,
  summary,
  onUpload,
  onClear,
  notice
}: Props) {
  return (
    <div className="overflow-hidden rounded-2xl">
      <div className="bg-primary-subtle flex h-[4.5rem] items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-3">
          {sample ? (
            <FlaskConical className="text-primary size-5 shrink-0" />
          ) : (
            <CircleCheck className="text-success size-5 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <p className="truncate text-sm font-semibold">
                {sample ? (
                  <>
                    <span className="sm:hidden">Sample data</span>
                    <span className="hidden sm:inline">
                      You are viewing sample data
                    </span>
                  </>
                ) : (
                  fileName
                )}
              </p>
              {!sample && format && (
                <span className="bg-background text-muted-foreground shrink-0 rounded-full px-2 py-0.5 text-xs font-medium">
                  {FORMAT_LABEL[format]}
                </span>
              )}
            </div>
            <p className="text-muted-foreground truncate text-xs">
              {sample ? (
                <>
                  <span className="sm:hidden">
                    Upload yours for real results
                  </span>
                  <span className="hidden sm:inline">
                    Upload your own transcript to see your real results.
                  </span>
                </>
              ) : (
                `${summary} · Read in your browser, never uploaded`
              )}
            </p>
          </div>
        </div>
        {sample ? (
          <Button size="sm" onClick={onUpload} className="shrink-0">
            <Upload />
            <span className="sm:hidden">Upload</span>
            <span className="hidden sm:inline">Upload your transcript</span>
          </Button>
        ) : (
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={onUpload}
              className="bg-background shrink-0">
              Change
            </Button>
            {onClear && (
              <Button
                variant="outline"
                size="sm"
                onClick={onClear}
                className="bg-background size-8 shrink-0"
                aria-label="Clear uploaded PDF">
                <X className="size-4" />
              </Button>
            )}
          </div>
        )}
      </div>
      {notice && (
        <div
          role="note"
          className="bg-warning-subtle text-warning flex items-center gap-3 px-4 py-3">
          <Info className="size-5 shrink-0" aria-hidden />
          <div className="min-w-0">
            <p className="text-sm font-medium">{notice.title}</p>
            <p className="text-xs leading-relaxed">{notice.body}</p>
          </div>
        </div>
      )}
    </div>
  )
}
