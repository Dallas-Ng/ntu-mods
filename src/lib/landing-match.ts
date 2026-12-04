/**
 * Which landing page, if any, covers the filters set on /mods. Kept apart from
 * `config/landing-pages.ts` so the /mods island does not bundle every page's
 * intro and FAQs; a test checks each path here exists there.
 */

export interface LandingMatch {
  path: string
  /** Link text, e.g. "Language BDEs". */
  name: string
  summary: string
}

const TOPIC_PAGES: Record<string, LandingMatch> = {
  languages: {
    path: "/bde/languages",
    name: "Language BDEs",
    summary: "Every language BDE this semester, with prerequisites explained."
  },
  sports: {
    path: "/bde/sports",
    name: "Sports BDEs",
    summary: "Every sports BDE this semester, with what to expect."
  },
  ai: {
    path: "/topics/ai",
    name: "AI modules",
    summary: "AI, machine learning and generative AI across every school."
  },
  sustainability: {
    path: "/topics/sustainability",
    name: "Sustainability modules",
    summary: "Climate, clean energy and the circular economy."
  },
  film: {
    path: "/topics/film",
    name: "Film modules",
    summary: "Film production, cinema studies and screenwriting."
  }
}

const NO_EXAM_BDE: LandingMatch = {
  path: "/bde/no-exam",
  name: "BDEs with no exam",
  summary: "BDEs not in the official exam timetable, with what that means."
}

const ALL_BDE: LandingMatch = {
  path: "/bde",
  name: "All BDEs",
  summary: "Every BDE this semester, with popular starting points."
}

export const LANDING_MATCH_PATHS = [
  ...Object.values(TOPIC_PAGES),
  NO_EXAM_BDE,
  ALL_BDE
].map((page) => page.path)

/**
 * The most specific page for the filters: a topic page first, then BDEs with no
 * exam, then all BDEs. Only the BDE type counts: adding another type, such as
 * core, makes a wider list than any page.
 */
export function matchLandingPage({
  moduleTypes,
  labels,
  topic
}: {
  moduleTypes: string[]
  labels: string[]
  topic?: string
}): LandingMatch | undefined {
  if (topic && TOPIC_PAGES[topic]) return TOPIC_PAGES[topic]
  const bdeOnly = moduleTypes.length === 1 && moduleTypes[0] === "GLOAD"
  if (!bdeOnly) return undefined
  if (labels.includes("noExam")) return NO_EXAM_BDE
  return ALL_BDE
}
