import {
  BookOpen,
  Calculator,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Library,
  Map as MapIcon,
  Shapes,
  Tags,
  TrendingUp,
  Users,
  type LucideIcon
} from "lucide-react"

import type { SemesterPhase } from "@/lib/semester-now"

interface SemesterLink {
  label: string
  href: string
  desc: string
  icon: LucideIcon
}

const TIMETABLE: SemesterLink = {
  label: "Timetable planner",
  href: "/timetable",
  desc: "Compare indexes and check for clashes",
  icon: CalendarDays
}
const VACANCIES: SemesterLink = {
  label: "Index vacancies",
  href: "/articles/ntu-index-vacancies",
  desc: "How to check which indexes are open",
  icon: Users
}
const BDES: SemesterLink = {
  label: "BDEs",
  href: "/bde",
  desc: "Find an elective for this semester",
  icon: Shapes
}
const ADD_DROP: SemesterLink = {
  label: "Add/drop guide",
  href: "/articles/ntu-add-drop-period-guide",
  desc: "How to change modules and indexes",
  icon: CalendarCheck
}
const EXAMS: SemesterLink = {
  label: "Exam schedule",
  href: "/exams",
  desc: "Look up your papers by module code",
  icon: GraduationCap
}
const STUDY_SPACES: SemesterLink = {
  label: "Study spaces",
  href: "/maps?cat=study",
  desc: "Libraries and study lounges",
  icon: Library
}

/**
 * The links below the calendar. Every phase has four, so the page does not move
 * when the phase is worked out in the browser.
 */
export const SEMESTER_LINKS: Record<
  SemesterPhase,
  {
    title: string
    links: [SemesterLink, SemesterLink, SemesterLink, SemesterLink]
  }
> = {
  prepare: {
    title: "Get ready for the semester",
    links: [TIMETABLE, VACANCIES, BDES, ADD_DROP]
  },
  addDrop: {
    title: "Sort out your modules",
    links: [VACANCIES, ADD_DROP, TIMETABLE, BDES]
  },
  teaching: {
    title: "Useful this week",
    links: [
      { ...TIMETABLE, desc: "See your classes and walking times" },
      {
        label: "Campus map",
        href: "/maps",
        desc: "Find a room or lecture theatre",
        icon: MapIcon
      },
      EXAMS,
      STUDY_SPACES
    ]
  },
  recess: {
    title: "Plan ahead this recess",
    links: [
      {
        label: "Degree Audit Checker",
        href: "/tools/degree-audit",
        desc: "See which AUs you have left",
        icon: ClipboardCheck
      },
      {
        label: "AU requirements",
        href: "/tools/au-requirements",
        desc: "For the AY2026-27 intake",
        icon: BookOpen
      },
      {
        label: "Module topics",
        href: "/topics",
        desc: "Find ideas for your next elective",
        icon: Tags
      },
      EXAMS
    ]
  },
  exams: {
    title: "Get through exams",
    links: [
      EXAMS,
      {
        label: "Exam halls",
        href: "/maps?cat=exam",
        desc: "Find where your papers are held",
        icon: MapIcon
      },
      STUDY_SPACES,
      {
        label: "Seating and past papers",
        href: "/articles/ntu-exam-timetable-seating-past-papers",
        desc: "Where to find both on NTU's sites",
        icon: FileText
      }
    ]
  },
  results: {
    title: "Results and what comes next",
    links: [
      {
        label: "Results release guide",
        href: "/articles/ntu-results-release-date-check-gpa",
        desc: "When grades come out and where to look",
        icon: FileText
      },
      {
        label: "FGO Optimiser",
        href: "/tools/fgo-optimiser",
        desc: "Find which modules to Flexible-Grade",
        icon: TrendingUp
      },
      {
        label: "CGPA Planner",
        href: "/tools/cgpa-planner",
        desc: "Grades needed for each honours class",
        icon: Calculator
      },
      VACANCIES
    ]
  }
}
