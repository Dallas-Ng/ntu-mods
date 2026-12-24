import type React from "react"
import { createContext, useContext } from "react"

import { parseDisplayDateUtc } from "@/lib/format"
import { TextLink } from "@/components/ui/text-link"

export type ChangelogCategory =
  "New Feature" | "Improvement" | "Bug Fix" | "Content" | "Data" | "Performance"

export interface ChangelogItem {
  category: ChangelogCategory
  content: React.ReactNode
}

export interface ChangelogRelease {
  id: string
  title: string
  date: string
  note?: string
  /**
   * Pull requests the items describe, so the day's "other changes" leave them
   * out. The one that adds the release is left out by itself.
   */
  covers?: number[]
  items: ChangelogItem[]
}

// The ID includes items.length, so adding an item to a published release marks
// it unread again for everyone who has seen it.
const hashRelease = ({
  title,
  date,
  items
}: Pick<ChangelogRelease, "title" | "date" | "items">): string => {
  const str = `${title}::${date}`
  let hash = 5381
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 33) ^ str.charCodeAt(i)
  }
  const baseHash = (hash >>> 0).toString(36)
  return `${baseHash}:${items.length}`
}

/**
 * Supplied by a pre-render-only renderer (the changelog page) with the
 * build-time module check. The default accepts every href, so the worker and
 * client bundles never import the course data behind the check.
 */
const ChangelogLinkCheck = createContext<(href: string) => boolean>(() => true)

export const ChangelogLinkCheckProvider = ChangelogLinkCheck.Provider

export const ChangelogLink = ({
  href,
  children
}: {
  href: string
  children: React.ReactNode
}) => {
  const isKnownModulePath = useContext(ChangelogLinkCheck)
  return isKnownModulePath(href) ? (
    <TextLink href={href}>{children}</TextLink>
  ) : (
    <>{children}</>
  )
}

export const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
]

// "Landing page redesign" + "17 Oct 2026" -> "landing-page-redesign-2026-10-17"
export const getReleaseSlug = ({ title, date }: ChangelogRelease) => {
  const [day, month, year] = date.split(" ")
  const monthNumber = String(MONTHS.indexOf(month.slice(0, 3)) + 1).padStart(
    2,
    "0"
  )
  const titleSlug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")

  return `${titleSlug}-${year}-${monthNumber}-${day.padStart(2, "0")}`
}

const CHANGELOG_BASE: Omit<ChangelogRelease, "id">[] = [
  {
    title: "See what NTU changed in your timetable",
    date: "24 Dec 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            When NTU changes a class or exam in your saved plan, or drops an
            index, your{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink> now shows
            what it was and what it is now. Keep the index, switch to another or
            remove the course, then confirm to update your plan.
          </>
        )
      }
    ]
  },
  {
    title: "Ready-made prompts for ChatGPT and Claude",
    date: "24 Dec 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            The{" "}
            <ChangelogLink href="/timetable">timetable planner</ChangelogLink>,{" "}
            <ChangelogLink href="/mods">module browser</ChangelogLink>, module
            pages and <ChangelogLink href="/tools">degree tools</ChangelogLink>{" "}
            now have a prompt you can open in ChatGPT or Claude. It works best
            with{" "}
            <ChangelogLink href="/developers/mcp">
              NTUMods connected
            </ChangelogLink>
            . Without it, the prompt points your assistant to our public pages.
          </>
        )
      }
    ]
  },
  {
    title: "Plan your degree with ChatGPT or Claude",
    date: "23 Dec 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Connect{" "}
            <ChangelogLink href="/developers/mcp">NTUMods</ChangelogLink> to
            your AI assistant and it can now build clash-free timetables, choose
            modules for FGO (S/U), work out CGPA targets, count the AU you have
            left, compare programmes and check the academic calendar. It
            receives only the values you give your assistant, and we do not log
            or store them.
          </>
        )
      },
      {
        category: "Content",
        content: (
          <>
            A new guide on{" "}
            <ChangelogLink href="/articles/ntu-chatgpt-claude-module-planning">
              planning with ChatGPT and Claude
            </ChangelogLink>
            , and a worked example in the{" "}
            <ChangelogLink href="/articles/ntu-fgo-su-option-guide">
              FGO guide
            </ChangelogLink>
            .
          </>
        )
      },
      {
        category: "Bug Fix",
        content:
          "Generate Timetable now applies your back-to-back, minimum gap and daily hours settings correctly. Before, some had no effect and others hid timetables that fit. It also ranks timetables more accurately when a class is listed more than once for different weeks."
      }
    ]
  },
  {
    title: "Redesigned academic calendar",
    date: "23 Dec 2026",
    items: [
      {
        category: "Improvement",
        content: (
          <>
            The{" "}
            <ChangelogLink href="/calendar">academic calendar</ChangelogLink>{" "}
            now opens on the current teaching week, or a countdown to the next
            semester, and shows the next day off. You can switch between Month
            and Week views.
          </>
        )
      }
    ]
  },
  {
    title: "Programme AU tools and Degree Audit Checker",
    date: "22 Dec 2026",
    covers: [481],
    items: [
      {
        category: "New Feature",
        content: (
          <>
            For incoming AY2026-27 Year 1 students: look up the AUs of 600+
            programme tracks in{" "}
            <ChangelogLink href="/tools/au-requirements">
              Programme AU Requirements
            </ChangelogLink>
            , or put them next to each other in{" "}
            <ChangelogLink href="/tools/compare-programmes">
              Compare Programmes
            </ChangelogLink>
            .
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Upload your Degree Audit or transcript PDF to the{" "}
            <ChangelogLink href="/tools/degree-audit">
              Degree Audit Checker
            </ChangelogLink>{" "}
            to see which AUs you have completed and which are left. It works for
            all batches.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Upload a PDF once and use it in the{" "}
            <ChangelogLink href="/tools/degree-audit">
              Degree Audit Checker
            </ChangelogLink>
            ,{" "}
            <ChangelogLink href="/tools/cgpa-planner">
              CGPA Planner
            </ChangelogLink>{" "}
            and{" "}
            <ChangelogLink href="/tools/fgo-optimiser">
              FGO Optimiser
            </ChangelogLink>
            .
          </>
        )
      },
      {
        category: "Data",
        content: (
          <>
            Added NTU&apos;s AY2026-27 Programme AU Requirements dataset to the{" "}
            <ChangelogLink href="/developers/api/files">
              public JSON files
            </ChangelogLink>
            , <ChangelogLink href="/developers/data">data model</ChangelogLink>,{" "}
            <code>/api/programme-au</code> endpoint and the{" "}
            <code>get_programme_au</code>{" "}
            <ChangelogLink href="/developers/mcp/tools">MCP tool</ChangelogLink>
            .
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            The{" "}
            <ChangelogLink href="/developers/mcp/tools">AI tools</ChangelogLink>{" "}
            now write semesters the same way, and exam search understands short
            dates such as 23 Nov 2026.
          </>
        )
      }
    ]
  },
  {
    title: "Anonymous API and MCP usage counts",
    date: "18 Dec 2026",
    items: [
      {
        category: "Content",
        content: (
          <>
            The <ChangelogLink href="/privacy">privacy policy</ChangelogLink>{" "}
            now covers the anonymous usage counts we keep for the public API and
            MCP server. They never include IP addresses, cookies or what you
            searched for.
          </>
        )
      }
    ]
  },
  {
    title: "Redesigned developer docs and friendlier data freshness",
    date: "18 Dec 2026",
    note: "Thank you to everyone using the NTUMods MCP server, with 72 installs on ChatGPT and 149 installs on Claude so far!",
    items: [
      {
        category: "Improvement",
        content: (
          <>
            The <ChangelogLink href="/developers">developer docs</ChangelogLink>{" "}
            are now in plain language, with a clearer overview and tooltips for
            technical terms.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            The{" "}
            <ChangelogLink href="/developers/api">API reference</ChangelogLink>{" "}
            and{" "}
            <ChangelogLink href="/developers/data">data model</ChangelogLink>{" "}
            are now separate pages, and the{" "}
            <ChangelogLink href="/developers/mcp">MCP</ChangelogLink> and{" "}
            <ChangelogLink href="/developers/webmcp">WebMCP</ChangelogLink>{" "}
            guides start with setup.
          </>
        )
      },
      {
        category: "Performance",
        content: (
          <>
            Code blocks and setup guides in the developer docs load without
            extra JavaScript.
          </>
        )
      }
    ]
  },
  {
    title: "More filters on BDE and topic pages, and a faster MCP server",
    date: "16 Dec 2026",
    items: [
      {
        category: "Bug Fix",
        content: (
          <>
            Asking the{" "}
            <ChangelogLink href="/developers/mcp">MCP server</ChangelogLink>{" "}
            about a module with no exam, class indexes or vacancy data now
            returns a normal answer instead of an error.
          </>
        )
      },
      {
        category: "Performance",
        content: (
          <>
            Module lookups by AI assistants are about 60% faster the first time,
            and vacancy checks are roughly twice as fast.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Module search now accepts <code>BDE</code> as a category alongside{" "}
            <code>GLOAD</code>, and the{" "}
            <ChangelogLink href="/developers/mcp/tools">MCP docs</ChangelogLink>{" "}
            were updated to match.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            The <ChangelogLink href="/bde">BDE</ChangelogLink> and{" "}
            <ChangelogLink href="/topics">topic</ChangelogLink> pages now have
            day, time, level and school filters, and you can search the{" "}
            <ChangelogLink href="/topics">topics hub</ChangelogLink>.
          </>
        )
      }
    ]
  },
  {
    title: "Weekly hours fix on module pages",
    date: "10 Dec 2026",
    note: "This fix is based on a bug report from an anonymous student. Thank you!",
    items: [
      {
        category: "Bug Fix",
        content: (
          <>
            <ChangelogLink href="/mods">Module pages</ChangelogLink> no longer
            count a class twice when NTU lists it twice. Most Semester 2 modules
            were showing double their real weekly hours.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Weekly hours now include classes that run only in some weeks, and
            show a range when the hours change from week to week.
          </>
        )
      }
    ]
  },
  {
    title: "Index vacancies, BDE pages and a faster site",
    date: "5 Dec 2026",
    covers: [419],
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Module pages and the timetable now show each index&apos;s vacancies
            and waitlist, updated every 10 minutes during registration and
            add/drop. See the{" "}
            <ChangelogLink href="/articles/ntu-index-vacancies">
              vacancies guide
            </ChangelogLink>
            .
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            New <ChangelogLink href="/bde">BDE pages</ChangelogLink> for{" "}
            <ChangelogLink href="/bde/languages">languages</ChangelogLink>,{" "}
            <ChangelogLink href="/bde/sports">sports</ChangelogLink> and{" "}
            <ChangelogLink href="/bde/no-exam">no exam</ChangelogLink>, and{" "}
            <ChangelogLink href="/topics">topic pages</ChangelogLink> such as{" "}
            <ChangelogLink href="/topics/ai">AI</ChangelogLink> and{" "}
            <ChangelogLink href="/topics/sustainability">
              sustainability
            </ChangelogLink>
            . Start with{" "}
            <ChangelogLink href="/articles/easy-bde-at-ntu">
              Easy BDEs at NTU
            </ChangelogLink>
            .
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            The <ChangelogLink href="/mods">module browser</ChangelogLink> now
            searches descriptions and topics, and understands phrases such as
            &quot;BDE with no exam not on Friday&quot;.
          </>
        )
      },
      {
        category: "Performance",
        content: (
          <>
            The timetable, module browser, module pages and exam schedule load
            faster and stay responsive while you type or filter.
          </>
        )
      }
    ]
  },
  {
    title: "Semester 2 data refresh and exam schedule default",
    date: "3 Dec 2026",
    covers: [414, 415],
    items: [
      {
        category: "Data",
        content: "Refreshed AY2026 Semester 2 classes and exams (401 papers)."
      },
      {
        category: "Improvement",
        content: (
          <>
            The <ChangelogLink href="/exams">exam schedule</ChangelogLink> now
            opens on the newest semester, so Semester 2 exams show first.
          </>
        )
      }
    ]
  },
  {
    title: "Navigation, academic calendar and student guides",
    date: "26 Nov 2026",
    covers: [392, 393, 395],
    items: [
      {
        category: "Improvement",
        content: (
          <>
            The menu now groups related pages, on both desktop and phones. It
            also shows the current teaching week and when the data was last
            updated.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            New{" "}
            <ChangelogLink href="/calendar">academic calendar</ChangelogLink>{" "}
            with every teaching week, recess, exam weeks and public holidays.
            You can subscribe to it in Google Calendar, Apple Calendar or
            Outlook.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Calendar export now follows the official{" "}
            <ChangelogLink href="https://www.ntu.edu.sg/admissions/matriculation/academic-calendars">
              NTU academic calendar
            </ChangelogLink>{" "}
            and leaves out classes on public holidays.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            The exported calendar now marks recess, revision and exam weeks and
            public holidays. Importing it again updates your events in place.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Search engines get clearer information about NTUMods pages, and the{" "}
            <ChangelogLink href="/developers/data">
              public data catalogue
            </ChangelogLink>{" "}
            lists the datasets you can download.
          </>
        )
      },
      {
        category: "Content",
        content: (
          <>
            Student guides now have AY2026/27 Semester 2 dates, and there is a{" "}
            <ChangelogLink href="/articles/ntu-academic-calendar-ay2027">
              provisional AY2027/28 academic calendar guide
            </ChangelogLink>
            .
          </>
        )
      }
    ]
  },
  {
    title: "Degree Audit PDF support for CGPA and FGO tools",
    date: "24 Nov 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            The{" "}
            <ChangelogLink href="/tools/fgo-optimiser">
              FGO Optimiser
            </ChangelogLink>{" "}
            and{" "}
            <ChangelogLink href="/tools/cgpa-planner">
              CGPA Planner
            </ChangelogLink>{" "}
            now accept NTU Degree Audit PDFs as well as official transcripts.
          </>
        )
      },
      {
        category: "Bug Fix",
        content: (
          <>
            Fixed Degree Audit PDFs that failed to upload. PDFs with no graded
            modules yet now show a clear message.
          </>
        )
      }
    ]
  },
  {
    title: "Semester 2 exam date year fix",
    date: "23 Nov 2026",
    covers: [384],
    items: [
      {
        category: "Data",
        content: (
          <>
            Fixed three AY 2026/2027 Semester 2 exams (AB1211, HP3805 and
            HS2019) whose dates appeared as May 2026 instead of May 2027 on the{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink> and{" "}
            <ChangelogLink href="/exams">exam schedule</ChangelogLink>.
          </>
        )
      }
    ]
  },
  {
    title: "Campus map lab locations and split-week walking routes",
    date: "22 Nov 2026",
    note: "Fixes in this release are based on bug reports from an anonymous student. Thank you!",
    items: [
      {
        category: "Bug Fix",
        content: (
          <>
            The <ChangelogLink href="/maps">campus map</ChangelogLink> now shows
            HPL at the Hardware Project Lab and SPL at the Software Projects
            Lab, both in Block N4.
          </>
        )
      },
      {
        category: "Bug Fix",
        content: (
          <>
            Walking between classes on the{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink> no longer
            shows false clashes for classes that change room or go online in
            some weeks.
          </>
        )
      }
    ]
  },
  {
    title: "Hide modules, colour control and exam periods",
    date: "18 Nov 2026",
    note: "All features and improvements in this release are based on feedback from an anonymous student. Thank you!",
    covers: [362, 363, 364],
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Hide a module from your{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink> without
            removing it, using the eye button in the sidebar. See the{" "}
            <ChangelogLink href="/articles/ntu-timetable-planner-guide">
              timetable planner guide
            </ChangelogLink>
            .
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Set the colour and opacity of your classes, by class type or for one
            module. Turn on Granular control in Appearance to start.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            The <ChangelogLink href="/exams">exam schedule</ChangelogLink> now
            lists Semester 1 and Semester 2 exams together, with a semester
            filter.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            The <ChangelogLink href="/mods">module browser</ChangelogLink>{" "}
            filter now names the current semester, and the{" "}
            <ChangelogLink href="/faq">FAQ</ChangelogLink> shows which semester
            each dataset covers.
          </>
        )
      },
      {
        category: "Data",
        content: (
          <>
            AY 2026/2027 Semester 1 and Semester 2 course data, class indexes
            and the Semester 2 exam timetable (26 April to 6 May 2027) are
            refreshed.
          </>
        )
      }
    ]
  },
  {
    title: "A more consistent site",
    date: "24 Oct 2026",
    items: [
      {
        category: "Improvement",
        content: (
          <>
            Every page now shares the same cards, links, buttons and icons, and
            text is easier to read in light mode.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            The <ChangelogLink href="/developers">developer docs</ChangelogLink>{" "}
            have an On this page list again. On phones, both menus open from a
            bar under the main menu.
          </>
        )
      },
      {
        category: "Content",
        content: (
          <>
            <ChangelogLink href="/links">Student links</ChangelogLink> adds the
            official campus map, One Stop @ SAC, a Student life section with
            clubs, the Students&apos; Union and health care, and every NTUMods
            page.
          </>
        )
      },
      {
        category: "Bug Fix",
        content: (
          <>
            On phones, tapping the dimmed area beside an open drawer now closes
            it, and the copy button on code no longer shows above the menu.
          </>
        )
      }
    ]
  },
  {
    title: "MCP server",
    date: "23 Oct 2026",
    covers: [314],
    items: [
      {
        category: "New Feature",
        content: (
          <>
            A public, read-only{" "}
            <ChangelogLink href="/developers/mcp">MCP server</ChangelogLink>{" "}
            lets AI assistants such as Claude and ChatGPT search modules and
            read class indexes and exams. No account or key is needed.
          </>
        )
      },
      {
        category: "Content",
        content: (
          <>
            The <ChangelogLink href="/privacy">privacy policy</ChangelogLink>{" "}
            now covers what the MCP server logs, and the{" "}
            <ChangelogLink href="/terms">terms of use</ChangelogLink> name it
            alongside the public API.
          </>
        )
      }
    ]
  },
  {
    title: "Timetable redesign",
    date: "22 Oct 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            The <ChangelogLink href="/timetable">timetable</ChangelogLink> has a
            new design, with one toolbar for every tool, named plans and a
            choice of colours. See{" "}
            <ChangelogLink href="/articles/ntu-timetable-planner-redesign">
              everything that changed
            </ChangelogLink>
            .
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Standardised scale gives every half hour the same height. Save to
            calendar shows a preview first, and you are asked before a plan is
            overwritten.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Dialogs become drawers on phones with consistent spacing and
            scrolling, and the page no longer jumps while it loads.
          </>
        )
      }
    ]
  },
  {
    title: "Walking between classes",
    date: "21 Oct 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            See the walking time between your classes on the campus map, with a
            warning when the gap is too short. Open it from the{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink>, or read
            the{" "}
            <ChangelogLink href="/articles/ntu-timetable-planner-guide">
              guide
            </ChangelogLink>
            .
          </>
        )
      }
    ]
  },
  {
    title: "Campus map",
    date: "20 Oct 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            New <ChangelogLink href="/maps">campus map</ChangelogLink> with
            indoor floor plans. Search for any lecture theatre, room, hall or
            canteen and get walking directions. See the{" "}
            <ChangelogLink href="/articles/ntu-campus-map-guide">
              map guide
            </ChangelogLink>
            .
          </>
        )
      },
      {
        category: "Data",
        content: (
          <>
            Venues from the last two semesters are matched to rooms on the map.
            A few are matched by name only and marked as approximate.
          </>
        )
      }
    ]
  },
  {
    title: "Developers page",
    date: "19 Oct 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            New{" "}
            <ChangelogLink href="/developers">developers page</ChangelogLink>{" "}
            documents the free module API and the open module, index and exam
            data, with a try-it box and an OpenAPI file for student projects.
          </>
        )
      },
      {
        category: "Content",
        content: (
          <>
            The <ChangelogLink href="/privacy">privacy policy</ChangelogLink>{" "}
            now covers the public API and AI assistants that use WebMCP.
          </>
        )
      }
    ]
  },
  {
    title: "AI agent support",
    date: "18 Oct 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            AI assistants in supported browsers can now search modules, generate
            timetables and plan your CGPA on NTUMods. This is an early preview,
            so most students will not see a change yet. Read the{" "}
            <ChangelogLink href="/developers/webmcp">WebMCP docs</ChangelogLink>
            .
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            A public{" "}
            <ChangelogLink href="/.well-known/ai-catalog.json">
              AI catalog
            </ChangelogLink>{" "}
            and a{" "}
            <ChangelogLink href="/api/modules/SC1003">module API</ChangelogLink>{" "}
            help assistants that cannot run the site find the{" "}
            <ChangelogLink href="/llms.txt">llms.txt</ChangelogLink> summary and
            the open module, index and exam data.
          </>
        )
      }
    ]
  },
  {
    title: "Privacy policy updated",
    date: "17 Oct 2026",
    items: [
      {
        category: "Content",
        content: (
          <>
            The <ChangelogLink href="/privacy">privacy policy</ChangelogLink>{" "}
            now matches how the site works today: feedback is emailed to us
            rather than stored in a database, and the site is hosted on
            Cloudflare.
          </>
        )
      }
    ]
  },
  {
    title: "Landing page redesign",
    date: "17 Oct 2026",
    covers: [240],
    items: [
      {
        category: "Improvement",
        content: (
          <>
            A new design for the{" "}
            <ChangelogLink href="/">home page</ChangelogLink>! See example
            timetables for different courses, check this semester at a glance
            and find features and guides faster.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Several other pages have been updated with the new design:{" "}
            <ChangelogLink href="/faq">FAQ</ChangelogLink>,{" "}
            <ChangelogLink href="/feedback">feedback</ChangelogLink>,{" "}
            <ChangelogLink href="/changelog">changelog</ChangelogLink>,{" "}
            <ChangelogLink href="/links">links</ChangelogLink>,{" "}
            <ChangelogLink href="/sitemap">sitemap</ChangelogLink>,{" "}
            <ChangelogLink href="/privacy">privacy</ChangelogLink> and{" "}
            <ChangelogLink href="/articles">articles</ChangelogLink>.
          </>
        )
      }
    ]
  },
  {
    title: "AY 2026 Semester 2 now available",
    date: "15 Oct 2026",
    items: [
      {
        category: "Data",
        content: (
          <>
            AY 2026 Semester 2 course data is now live: 1,092 courses and 4,306
            indexes available in the{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink> and{" "}
            <ChangelogLink href="/mods">module browser</ChangelogLink>. See{" "}
            <ChangelogLink href="/articles/ntu-ay2026-semester-2-whats-new">
              what is new in Semester 2
            </ChangelogLink>
            .
          </>
        )
      },
      {
        category: "Improvement",
        content:
          "Calendar export now uses the Semester 2 start date (11 January 2027) and recess week."
      },
      {
        category: "Content",
        content: (
          <>
            Updated the{" "}
            <ChangelogLink href="/articles/ntu-course-catalogue">
              NTU course catalogue
            </ChangelogLink>{" "}
            with Semester 2 module counts. The exam schedule still shows
            Semester 1 until NTU releases the Semester 2 timetable.
          </>
        )
      }
    ]
  },
  {
    title: "CGPA Planner",
    date: "8 Oct 2026",
    covers: [220],
    items: [
      {
        category: "New Feature",
        content: (
          <>
            The{" "}
            <ChangelogLink href="/tools/cgpa-planner">
              CGPA Planner
            </ChangelogLink>{" "}
            shows the average grade you need for Merit, Distinction or Highest
            Distinction. Your transcript is read in your browser and never
            uploaded.
          </>
        )
      },
      {
        category: "Content",
        content: (
          <>
            Two new step-by-step guides with screenshots:{" "}
            <ChangelogLink href="/tools/cgpa-planner#how-to-use">
              How to use the CGPA Planner
            </ChangelogLink>{" "}
            and{" "}
            <ChangelogLink href="/articles/ntu-fgo-optimiser-guide">
              How to use the FGO Optimiser
            </ChangelogLink>
            .
          </>
        )
      }
    ]
  },
  {
    title: "New Tools section and the FGO Optimiser",
    date: "8 Oct 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            New <ChangelogLink href="/tools">Tools</ChangelogLink> page, with a
            link in the navbar and footer, showing every NTUMods tool as a card.
            It starts with the FGO Optimiser and the existing{" "}
            <ChangelogLink href="/screenshot">Wallpaper Maker</ChangelogLink>.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Upload your transcript to the{" "}
            <ChangelogLink href="/tools/fgo-optimiser">
              FGO Optimiser
            </ChangelogLink>{" "}
            to see which modules to Flexible-Grade for the highest CGPA. It is
            read in your browser and never uploaded.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            The optimiser counts the FGO you have already used. You can add AU
            from No Record modules by hand.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            The optimiser shows how much each module would change your CGPA, and
            has sample data to try.
          </>
        )
      },
      {
        category: "Content",
        content: (
          <>
            The{" "}
            <ChangelogLink href="/articles/ntu-fgo-su-option-guide">
              NTU FGO guide
            </ChangelogLink>{" "}
            now starts with a plain definition and has a Pass vs No Record
            table.
          </>
        )
      }
    ]
  },
  {
    title: "Articles, nav, footer and links polish",
    date: "6 Oct 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            <ChangelogLink href="/articles">Articles</ChangelogLink> now show
            unique view counts and can be sorted by date or by views.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            More articles at the bottom of each article now shows a picture,
            category, reading time and description.
          </>
        )
      },
      {
        category: "Improvement",
        content:
          "Tables in articles, this changelog and module info now share one consistent design."
      },
      {
        category: "Improvement",
        content:
          "The desktop navigation bar is easier to use, with settings moved into a compact actions area."
      },
      {
        category: "Improvement",
        content:
          "The footer has been redesigned to look cleaner and more modern."
      },
      {
        category: "Improvement",
        content:
          "Scrollbars now follow the dark theme instead of showing light system styling."
      },
      {
        category: "Content",
        content: (
          <>
            The <ChangelogLink href="/links">Links</ChangelogLink> page now
            includes Student Email, NTU Library, Campus Shuttle, Housing, Fee
            Payment and more, all to official NTU pages.
          </>
        )
      }
    ]
  },
  {
    title: "Mobile timetable rebuilt",
    date: "13 Aug 2026",
    items: [
      {
        category: "Bug Fix",
        content: (
          <>
            Fixed the Add mods drawer on phones, which did not always open.
            Picking an index inside it now works too.
          </>
        )
      },
      {
        category: "Bug Fix",
        content:
          "Search and note fields on mobile no longer trigger iOS's automatic zoom when tapped."
      },
      {
        category: "Improvement",
        content: (
          <>
            <em>Pick indexes</em> moved from a permanent button on the toolbar
            into the ••• menu, so it no longer competes for space with the rest
            of the toolbar on small screens.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Timetable cells are more compact on mobile by default, regardless of
            your chosen density in{" "}
            <ChangelogLink href="/timetable">Settings</ChangelogLink>, which
            still applies from tablet width up.
          </>
        )
      },
      {
        category: "Bug Fix",
        content:
          "Custom block fields (type, day, venue, timing) no longer squeeze into cramped two-column rows on narrow screens."
      }
    ]
  },
  {
    title: "Standardised scale and notes",
    date: "10 Aug 2026",
    items: [
      {
        category: "Bug Fix",
        content: (
          <>
            <ChangelogLink href="/timetable">Timetable</ChangelogLink> blocks
            now colour their whole 30-minute slot, even when the text is short.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Turn on Standardised scale to give every 30-minute row the same
            height, so you can compare lesson and break lengths.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Add a note to a module, for one index or all of them, by clicking it
            in the sidebar. A coloured dot marks modules with a note.
          </>
        )
      }
    ]
  },
  {
    title: "Generate mode shows every distinct timetable",
    date: "30 Jul 2026",
    covers: [164, 165],
    items: [
      {
        category: "Bug Fix",
        content: (
          <>
            <ChangelogLink href="/timetable">Generate mode</ChangelogLink> now
            shows up to 60 different timetables. Before, look-alikes used up
            most of the results.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Turn off Unique layouts only to see every index combination,
            including those with the same timeslots. This helps when your
            first-choice index is full.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Generation Settings has a Reset button that restores all the
            defaults in one click.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            The colour legend and hidden-information notice now sit directly
            under the timetable, and the exam disclaimer links to the exams
            page.
          </>
        )
      }
    ]
  },
  {
    title: "NTUMods runs on Astro now",
    date: "28 Jul 2026",
    covers: [152],
    items: [
      {
        category: "Performance",
        content: (
          <>
            NTUMods is rebuilt on{" "}
            <TextLink
              href="https://astro.build"
              target="_blank"
              rel="noreferrer">
              Astro
            </TextLink>{" "}
            and hosted on{" "}
            <TextLink
              href="https://www.cloudflare.com/"
              target="_blank"
              rel="noreferrer">
              Cloudflare
            </TextLink>
            , so pages should load faster.
          </>
        )
      },
      {
        category: "Improvement",
        content:
          "No visible changes to how you use NTUMods: same features, same layout, just a faster foundation underneath."
      }
    ]
  },
  {
    title: "Custom blocks in generation and sharing",
    date: "27 Jul 2026",
    items: [
      {
        category: "Bug Fix",
        content: (
          <>
            Generate mode no longer puts classes on top of your custom blocks,
            such as gym, CCA or work.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Custom blocks can have several options for days and times, and
            Generate picks the one that fits best.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Share links can now include your custom blocks. For long timetables,
            use Copy as text and Import from text.
          </>
        )
      },
      {
        category: "Bug Fix",
        content:
          "Viewing someone's shared timetable no longer draws your own custom blocks over it."
      }
    ]
  },
  {
    title: "Filter modules by day and time",
    date: "24 Jun 2026",
    covers: [142],
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Filter the{" "}
            <ChangelogLink href="/mods">module browser</ChangelogLink> by the
            days and times you are free. It shows only modules with at least one
            index that fits.
          </>
        )
      }
    ]
  },
  {
    title: "Student links page and custom courses",
    date: "22 Jun 2026",
    covers: [138, 139],
    items: [
      {
        category: "New Feature",
        content: (
          <>
            New <ChangelogLink href="/links">Links</ChangelogLink> page with the
            main NTU student portals, such as STARS, NTULearn, Degree Audit and
            CareerAxis.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Add your own time slots, such as gym, lunch or CCA, to your{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink>. They are
            checked for clashes with your modules.
          </>
        )
      },
      {
        category: "New Feature",
        content:
          "Custom courses are per-plan. Each of your 5 timetable plans has its own set of blocks, and duplicating a plan copies them over."
      },
      {
        category: "Content",
        content: (
          <>
            New guide:{" "}
            <ChangelogLink href="/articles/custom-courses-timetable-ntu">
              How to use custom courses on NTUMods
            </ChangelogLink>
            , a walkthrough with examples for planning personal time alongside
            registered modules.
          </>
        )
      }
    ]
  },
  {
    title:
      "Exam schedule, timetable generator improvements, and module page polish",
    date: "14 Jun 2026",
    note: "All features and improvements in this release are based on feedback from anonymous students. Thank you!",
    covers: [104, 110, 113, 114, 115, 116, 118, 119, 120, 121],
    items: [
      {
        category: "New Feature",
        content: (
          <>
            New <ChangelogLink href="/exams">Exam Schedule</ChangelogLink> page.
            Search AY 2026/2027 Sem 1 exams by module code or name, group by
            date or school, and click any row to go to the module page.
          </>
        )
      },
      {
        category: "Data",
        content: (
          <>
            AY 2026/2027 Sem 1 exam timetable data added, visible on{" "}
            <ChangelogLink href="/exams">the exam page</ChangelogLink> and on
            individual <ChangelogLink href="/mods">module pages</ChangelogLink>.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            <ChangelogLink href="/mods">Module pages</ChangelogLink> now show
            workload at the top, with extra details in a section you can open.
          </>
        )
      },
      {
        category: "Bug Fix",
        content: (
          <>
            Fixed Roman numerals in module titles showing as &quot;Iii&quot;
            instead of &quot;III&quot;, and missing spaces between sentences in
            descriptions.
          </>
        )
      },
      {
        category: "Improvement",
        content:
          "Module descriptions with inline enumerated lists now render as proper bullet lists instead of one unbroken paragraph."
      },
      {
        category: "New Feature",
        content: (
          <>
            Generate timetables from a{" "}
            <ChangelogLink href="/timetable">
              comma-separated list of module codes
            </ChangelogLink>
            , pasted all at once instead of adding one by one.
          </>
        )
      },
      {
        category: "New Feature",
        content:
          "Lock a specific index for any module before generating, so the generator only considers that registration group."
      },
      {
        category: "New Feature",
        content:
          'Hide duplicate timetable results that share identical timeslots but differ only by index number. Toggle "Hide same-timeslot duplicates" in the results panel.'
      },
      {
        category: "New Feature",
        content: (
          <>
            <ChangelogLink href="/mods">Module pages</ChangelogLink> now include
            an interactive prerequisite graph so you can visualise dependency
            chains at a glance.
          </>
        )
      },
      {
        category: "Improvement",
        content:
          "When generation finds no results, the tool now analyses your constraints and suggests the specific setting to relax instead of a generic error message."
      },
      {
        category: "Improvement",
        content: "Duplicate plan option added to the plan actions dropdown."
      },
      {
        category: "Bug Fix",
        content:
          "Fixed module search input resetting mid-type after the debounce fired."
      }
    ]
  },
  {
    title: "AY 2026 Semester 1 now available",
    date: "29 May 2026",
    covers: [84, 86, 91, 92],
    items: [
      {
        category: "Data",
        content: (
          <>
            AY 2026 Semester 1 course data is now live, with 1,126 courses and
            4,842 indexes available in the{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink> and{" "}
            <ChangelogLink href="/mods">module browser</ChangelogLink>.
          </>
        )
      },
      {
        category: "New Feature",
        content:
          "Current semester now shown prominently in the navbar and footer."
      },
      {
        category: "Improvement",
        content: (
          <>
            Moved <ChangelogLink href="/faq">Help to /faq</ChangelogLink> with a
            table of contents for quicker navigation.
          </>
        )
      }
    ]
  },
  {
    title: "Articles search, categories, and new guides",
    date: "22 May 2026",
    covers: [74, 76, 78],
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Added a search bar and category filter to the{" "}
            <ChangelogLink href="/articles">Articles</ChangelogLink> page.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Added{" "}
            <ChangelogLink href="/articles">
              article category pages
            </ChangelogLink>{" "}
            for browsing guides by topic.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Articles now grouped by category in the default{" "}
            <ChangelogLink href="/articles">list view</ChangelogLink>.
          </>
        )
      },
      {
        category: "Content",
        content: (
          <>
            Published 4 new guides:{" "}
            <ChangelogLink href="/articles/complete-ntu-bde-list">
              complete NTU BDE list
            </ChangelogLink>
            ,{" "}
            <ChangelogLink href="/articles/best-cc-modules-ntu">
              best CC modules
            </ChangelogLink>
            ,{" "}
            <ChangelogLink href="/articles/ntu-module-selection-guide">
              module selection guide
            </ChangelogLink>
            , and{" "}
            <ChangelogLink href="/articles/does-bde-count-towards-degree-ntu">
              whether BDEs count toward your degree
            </ChangelogLink>
            .
          </>
        )
      },
      {
        category: "Bug Fix",
        content: (
          <>
            Fixed a navigation error when browsing{" "}
            <ChangelogLink href="/articles">articles</ChangelogLink> by
            category.
          </>
        )
      }
    ]
  },
  {
    title: "Resources dropdown and mobile navigation",
    date: "21 May 2026",
    items: [
      {
        category: "Improvement",
        content:
          "Replaced the Help link in the navbar with a Resources dropdown grouping Changelog, FAQ, and Sitemap."
      },
      {
        category: "Improvement",
        content:
          "Redesigned mobile navigation with a right-side drawer for easier access."
      },
      {
        category: "Bug Fix",
        content:
          "Fixed timetable onboarding modal not dismissing after initial setup."
      }
    ]
  },
  {
    title: "Timetable modes and index picking",
    date: "21 May 2026",
    items: [
      {
        category: "Improvement",
        content: (
          <>
            When you pick an index on the{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink>, other
            modules now dim and the other indexes you can choose are
            highlighted.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Consolidated screenshot, calendar export, and share into a single{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink> actions
            dropdown (•••).
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Added a mode selector to the{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink>:
            Timetable, Generate, and AI modes (generation and AI coming soon).
          </>
        )
      }
    ]
  },
  {
    title: "More BDE guides and navigation",
    date: "20 May 2026",
    items: [
      {
        category: "Content",
        content: (
          <>
            Published 6 new BDE guides covering engineering BDEs, BDE vs minor,
            easy BDEs, bidding, language BDEs, and an expanded overview, all in{" "}
            <ChangelogLink href="/articles">Articles</ChangelogLink>.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Added a <ChangelogLink href="/sitemap">Sitemap</ChangelogLink> page
            listing all pages on the site.
          </>
        )
      },
      {
        category: "Improvement",
        content: "Updated footer with better interlinks across site sections."
      }
    ]
  },
  {
    title: "Better timetable planning",
    date: "29 Apr 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Added click-to-switch index previews so you can compare class groups
            directly from the{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink>.
          </>
        )
      },
      {
        category: "Bug Fix",
        content: (
          <>
            Improved filtering behavior when browsing and selecting indexes in
            the <ChangelogLink href="/mods">module browser</ChangelogLink>.
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Polished mobile responsiveness and visual styling across{" "}
            <ChangelogLink href="/timetable">timetable views</ChangelogLink>.
          </>
        )
      }
    ]
  },
  {
    title: "Articles and planning guides",
    date: "29 Apr 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Added an <ChangelogLink href="/articles">Articles</ChangelogLink>{" "}
            section for NTU module planning guides.
          </>
        )
      },
      {
        category: "Content",
        content: (
          <>
            Published guides for{" "}
            <ChangelogLink href="/articles/ntu-cc-modules-what-they-actually-feel-like">
              common curriculum modules
            </ChangelogLink>
            ,{" "}
            <ChangelogLink href="/articles/what-is-a-bde-at-ntu">
              BDE planning
            </ChangelogLink>
            , and{" "}
            <ChangelogLink href="/articles/most-popular-bdes-at-ntu">
              popular BDE choices
            </ChangelogLink>
            .
          </>
        )
      },
      {
        category: "Improvement",
        content: (
          <>
            Added supporting article navigation and reader-friendly{" "}
            <ChangelogLink href="/articles">page layouts</ChangelogLink>.
          </>
        )
      }
    ]
  },
  {
    title: "Feedback and support",
    date: "22 Mar 2026",
    items: [
      {
        category: "Improvement",
        content: (
          <>
            Updated{" "}
            <ChangelogLink href="/feedback">feedback submissions</ChangelogLink>{" "}
            so reports can be sent by email.
          </>
        )
      },
      {
        category: "Content",
        content: (
          <>
            Expanded{" "}
            <ChangelogLink href="/faq">FAQ documentation</ChangelogLink> and
            help content.
          </>
        )
      }
    ]
  },
  {
    title: "Data, modules, and exams",
    date: "8 Mar 2026",
    items: [
      {
        category: "Improvement",
        content: (
          <>
            Moved <ChangelogLink href="/mods">module browsing</ChangelogLink>{" "}
            and module detail pages onto API-backed data routes.
          </>
        )
      },
      {
        category: "Data",
        content: (
          <>
            Added exam schedule data where available on{" "}
            <ChangelogLink href="/mods">module pages</ChangelogLink>.
          </>
        )
      },
      {
        category: "Improvement",
        content:
          "Simplified semester navigation and derive the latest semester from available data."
      },
      {
        category: "Data",
        content: "Cleaned up older data files and refreshed module/index data."
      }
    ]
  },
  {
    title: "Sharing and exports",
    date: "22 Mar 2026",
    items: [
      {
        category: "Bug Fix",
        content: (
          <>
            Fixed{" "}
            <ChangelogLink href="/timetable">timetable sharing</ChangelogLink>{" "}
            behavior and share button handling.
          </>
        )
      },
      {
        category: "Bug Fix",
        content: (
          <>
            Re-enabled calendar export support from the{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink> after
            compatibility fixes.
          </>
        )
      },
      {
        category: "Performance",
        content:
          "Improved static data delivery to reduce serverless function usage."
      }
    ]
  },
  {
    title: "Multi-semester support",
    date: "21 Feb 2026",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Added multi-year and multi-semester support. Browse modules and plan
            timetables across different academic years and semesters in the{" "}
            <ChangelogLink href="/mods">module browser</ChangelogLink>.
          </>
        )
      },
      {
        category: "Improvement",
        content:
          "Current academic year and semester now shown in the page header with no layout shift."
      }
    ]
  },
  {
    title: "A quiet year",
    date: "27 Oct 2025",
    items: [],
    note: "NTUMods took a break for most of 2025. Work on fetching new course data started again in October, and regular updates returned in February 2026."
  },
  {
    title: "AY 2024/2025 data",
    date: "9 Jun 2024",
    items: [
      {
        category: "Data",
        content: (
          <>
            AY 2024/2025 course data added, with all modules and indexes
            available in the{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink> and{" "}
            <ChangelogLink href="/mods">module browser</ChangelogLink>.
          </>
        )
      }
    ]
  },
  {
    title: "Workload info and module filtering",
    date: "30 Mar 2024",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Added a workload breakdown table to each{" "}
            <ChangelogLink href="/mods">module page</ChangelogLink> showing
            lecture, tutorial, lab, and project hours.
          </>
        )
      },
      {
        category: "New Feature",
        content: (
          <>
            Added module level filtering (1000–4000+) to the{" "}
            <ChangelogLink href="/mods">module browser</ChangelogLink>.
          </>
        )
      }
    ]
  },
  {
    title: "NTUMods, rebuilt",
    date: "21 Jan 2024",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Search and filter{" "}
            <ChangelogLink href="/mods">modules</ChangelogLink>, and see each
            module&apos;s indexes on its page.
          </>
        )
      },
      { category: "New Feature", content: "Send feedback from the site." },
      {
        category: "Improvement",
        content: (
          <>
            The whole site was rebuilt, with a redesigned{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink>.
          </>
        )
      }
    ]
  },
  {
    title: "Take your timetable with you",
    date: "14 Jan 2024",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Export your{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink> to your
            calendar as an .ics file.
          </>
        )
      },
      {
        category: "New Feature",
        content: "Save it as an image to share or use as your lock screen."
      }
    ]
  },
  {
    title: "Module pages",
    date: "12 Jan 2024",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Every module gets its own page, and you can{" "}
            <ChangelogLink href="/mods">browse them all</ChangelogLink> in one
            place.
          </>
        )
      }
    ]
  },
  {
    title: "NTU Dabao becomes NTUMods",
    date: "10 Jan 2024",
    items: [
      {
        category: "Improvement",
        content: "A new name and a new address, ntumods.com."
      }
    ]
  },
  {
    title: "From alpha to beta",
    date: "29 Dec 2023",
    items: [
      {
        category: "New Feature",
        content:
          "Show Saturday and Sunday on the timetable, and change how it looks in the settings."
      },
      {
        category: "New Feature",
        content: "An overview table of your chosen modules, and a help page."
      }
    ]
  },
  {
    title: "Timetable sharing",
    date: "19 Dec 2023",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Share your{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink> with
            friends via a link.
          </>
        )
      },
      {
        category: "Improvement",
        content:
          "Indexes are now assigned without clashes automatically when picking modules."
      }
    ]
  },
  {
    title: "The first timetable planner",
    date: "14 Dec 2023",
    items: [
      {
        category: "New Feature",
        content: (
          <>
            Pick your modules and see their indexes laid out on a weekly{" "}
            <ChangelogLink href="/timetable">timetable</ChangelogLink>.
          </>
        )
      }
    ]
  },
  {
    title: "NTUMods begins",
    date: "29 Oct 2023",
    items: [
      {
        category: "New Feature",
        content: "The first lines of code for NTUMods, then called NTU Dabao."
      }
    ]
  }
]

// By date rather than by place in the list above, so a release added later for an
// earlier day is not taken for the newest one.
export const CHANGELOG: ChangelogRelease[] = CHANGELOG_BASE.map((release) => ({
  ...release,
  id: hashRelease(release)
})).sort((a, b) => parseDisplayDateUtc(b.date) - parseDisplayDateUtc(a.date))

// Data-only releases are not worth a notification, so the unseen count leaves
// them out.
export const CHANGELOG_IDS = CHANGELOG.filter((release) =>
  release.items.some((item) => item.category !== "Data")
).map((release) => release.id)
export const LATEST_CHANGELOG_ID = CHANGELOG_IDS[0]
