import { getAllAcademicYearCalendars } from "@/lib/academic-calendar"
import { semesterNow } from "@/lib/semester-now"
import { singaporeToday } from "@/lib/singapore-time"

import { useHydrated } from "./use-hydrated"

/** Undefined until the browser knows the date: /calendar is prerendered. */
export const useSemesterNow = () =>
  useHydrated()
    ? semesterNow(getAllAcademicYearCalendars(), singaporeToday())
    : undefined
