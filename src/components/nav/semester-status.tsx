"use client"

import { ChevronDown } from "lucide-react"

import { track } from "@/lib/analytics"
import {
  LATEST_SEMESTER_LABEL,
  LATEST_SEMESTER_LABEL_SHORT
} from "@/lib/semesters"
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from "@/components/ui/popover"

import { StatusCard } from "./status-card"

/**
 * The semester pill in the navbar. Opens a small card saying what the data
 * covers, so "is this the right semester, are exams out yet" has an answer
 * without leaving the page.
 */
const SemesterStatus = () => (
  <Popover onOpenChange={(open) => open && track("semester_status_opened")}>
    <PopoverTrigger
      className="group text-muted-foreground hover:bg-accent data-[state=open]:bg-accent flex h-8 items-center gap-1.5 rounded-full px-2.5 text-sm whitespace-nowrap transition-colors"
      aria-label={`Data for ${LATEST_SEMESTER_LABEL}. Show what is covered`}>
      {LATEST_SEMESTER_LABEL_SHORT}
      <ChevronDown
        className="size-3 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
        aria-hidden
      />
    </PopoverTrigger>

    <PopoverContent align="end" sideOffset={8} className="w-80 rounded-xl p-3">
      <StatusCard />
    </PopoverContent>
  </Popover>
)

export default SemesterStatus
