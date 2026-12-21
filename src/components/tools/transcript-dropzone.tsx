"use client"

import { useState } from "react"
import { FileUp, Lock, Upload } from "lucide-react"

import { cn } from "@/lib/utils"
import { useHydrated } from "@/hooks/use-hydrated"
import { Button } from "@/components/ui/button"
import { TextLink } from "@/components/ui/text-link"
import { ShareCheckbox } from "@/components/tools/share-checkbox"

export const TRANSCRIPT_URL =
  "https://wis.ntu.edu.sg/webexe/owa/request_transcript_und.LoginN?pType=SH"

export const DEGREE_AUDIT_URL =
  "https://wish.wis.ntu.edu.sg/pls/webexe/ldap_login.login?w_url=https://wish.wis.ntu.edu.sg/pls/webexe/dars_result_ro.main_display"

interface Props {
  busy: boolean
  error: string
  share?: boolean
  onShareChange?: (v: boolean) => void
  /** A dropped file. */
  onFile: (file: File | undefined) => void
  /** Open the parent's hidden file input. */
  onChoose: () => void
  onSample?: () => void
  onLinkClick?: () => void
  title?: string
  busyTitle?: string
  description: string
}

// Shared by the FGO, CGPA and AU tools so upload prompts look the same.
export function TranscriptDropzone({
  busy,
  error,
  share,
  onShareChange,
  onFile,
  onChoose,
  onSample,
  onLinkClick,
  title = "Upload your Degree Audit or transcript",
  busyTitle = "Reading your PDF...",
  description
}: Props) {
  const [dragging, setDragging] = useState(false)
  // The server-rendered buttons are visible before the file handlers attach.
  const hydrated = useHydrated()

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        onFile(e.dataTransfer.files[0])
      }}
      className={cn(
        "flex flex-col items-center gap-5 rounded-2xl border-2 border-dashed px-5 py-10 text-center transition-colors sm:py-14",
        dragging && "border-primary bg-primary-subtle"
      )}>
      <span className="bg-background flex size-14 items-center justify-center rounded-full">
        <FileUp className="text-muted-foreground size-6" />
      </span>
      <div className="space-y-2">
        <h2 className="text-2xl font-bold tracking-tighter">
          {busy ? busyTitle : title}
        </h2>
        <p className="text-muted-foreground mx-auto max-w-md text-sm leading-relaxed text-pretty">
          {description}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button disabled={busy || !hydrated} onClick={onChoose}>
          <Upload /> Choose PDF
        </Button>
        {onSample && (
          <Button
            variant="outline"
            disabled={busy || !hydrated}
            onClick={onSample}>
            Try with sample data
          </Button>
        )}
      </div>
      <p className="text-muted-foreground max-w-md text-xs text-pretty">
        <Lock className="mr-1.5 inline size-3 align-[-2px]" />
        Your PDF is read in your browser and never uploaded. Get your{" "}
        <TextLink
          href={DEGREE_AUDIT_URL}
          onClick={onLinkClick}
          target="_blank"
          rel="noopener noreferrer">
          Degree Audit (recommended)
        </TextLink>{" "}
        or{" "}
        <TextLink
          href={TRANSCRIPT_URL}
          onClick={onLinkClick}
          target="_blank"
          rel="noopener noreferrer">
          official transcript
        </TextLink>
        .
      </p>
      {onShareChange && (
        <ShareCheckbox checked={Boolean(share)} onChange={onShareChange} />
      )}
      {error && <p className="text-destructive text-sm">{error}</p>}
    </div>
  )
}
