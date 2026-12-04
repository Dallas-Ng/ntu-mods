/**
 * The fixed set of BDE and topic landing pages.
 *
 * Each page earns its place: search demand, at least about eight modules in the
 * current data, and an introduction that says something the list does not. The
 * selectors are data, not code, so the build can count a page before it ships.
 *
 * Titles carry the current semester, set here at build time from the committed
 * semester list, and the URL never does. Links and rankings therefore carry
 * over when the data refreshes.
 */

import { MODULE_LABELS } from "@/lib/module-labels"
import { latestSemester, latestYear } from "@/lib/semesters"

export type ModuleLabelId = (typeof MODULE_LABELS)[number]["id"]

/**
 * What a page lists. BDE pages start from `isBde` and the current semester;
 * topic pages use the reviewed keyword rules over titles and descriptions and
 * span every category.
 */
export type LandingSelector =
  | { kind: "bde" }
  | { kind: "bde-topic"; topic: string }
  | { kind: "bde-label"; label: ModuleLabelId }
  | { kind: "topic"; topic: string }
  | { kind: "topics" }

export interface LandingFaq {
  question: string
  answer: string
}

export interface LandingLink {
  label: string
  href: string
}

export interface LandingPage {
  path: string
  /** Short name for breadcrumbs and the parent page's cards. */
  name: string
  /** Page h1, including the build-time semester. */
  title: string
  metaTitle: string
  metaDescription: string
  /** One or two paragraphs that add something the list cannot show. */
  intro: string[]
  selector: LandingSelector
  /**
   * A hub lists its child pages as cards instead of listing modules. `/topics`
   * is the hub for every topic page.
   */
  hub?: true
  listHeading: string
  /** Noun for the count line, e.g. "BDEs" or "modules". */
  countNoun: string
  subtitleTail: string
  /** One line for the card on the parent page. */
  summary: string
  cardCta?: string
  /** The page whose cards link here. */
  parentPath?: string
  faqs: LandingFaq[]
  related: LandingLink[]
}

const SPECIAL_TERM = latestSemester === "S" || latestSemester === "T"

/** "AY2026/27 Semester 2", or "AY2026 Special Term" in a special term. */
export const LANDING_SEMESTER_LABEL = SPECIAL_TERM
  ? `AY${latestYear} Special Term`
  : `AY${latestYear}/${String(Number(latestYear) + 1).slice(-2)} Semester ${latestSemester}`

const BDE_ARTICLES: LandingLink[] = [
  {
    label: "What is a BDE at NTU?",
    href: "/articles/what-is-a-bde-at-ntu"
  },
  {
    label: "NTU BDE list by category",
    href: "/articles/complete-ntu-bde-list"
  },
  {
    label: "How to bid for a BDE",
    href: "/articles/how-to-bid-for-bde-at-ntu"
  }
]

export const LANDING_PAGES: LandingPage[] = [
  {
    path: "/bde",
    name: "BDEs",
    title: `BDEs for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `NTU BDEs for ${LANDING_SEMESTER_LABEL}: full list and filters`,
    metaDescription: `Every BDE running in ${LANDING_SEMESTER_LABEL}, with filters for no exam, no prerequisites and AU. Add any module to your timetable and check your programme's restrictions.`,
    intro: [
      "A BDE is a broadening and deepening elective: a module from outside your main programme that counts towards your degree. NTU tags modules as BDEs for each programme, so the same module can be a BDE for one student and a core or major requirement for another.",
      "This list uses NTU's current class schedule and leaves out modules that NTU marks as not offered as a BDE. Check the restriction line on a module page before you register, since a BDE can still be closed to your programme."
    ],
    selector: { kind: "bde" },
    listHeading: "All BDEs",
    countNoun: "broadening and deepening electives",
    subtitleTail: "Check your programme's restrictions before you register.",
    summary:
      "Every BDE running this semester, with filters and timetable buttons.",
    faqs: [
      {
        question: "What counts as a BDE at NTU?",
        answer:
          "A module counts when NTU's programme data tags it for at least one programme as a broadening and deepening elective, and NTU does not mark it as not offered as a BDE. The same module can be a core requirement for another programme, so the tag is not the whole story."
      },
      {
        question: "How many BDEs do I need?",
        answer:
          "The number depends on your programme and your entry year. Check your degree audit for the exact requirement, then use this list to find modules that fit the remaining AU and your timetable."
      },
      {
        question: "Do I need to bid for a BDE?",
        answer:
          "Registration goes through STARS like other modules, and popular indexes can fill before add and drop ends. The guide to bidding for a BDE walks through the rounds and what to do if your first choice is full."
      }
    ],
    related: BDE_ARTICLES
  },
  {
    path: "/bde/languages",
    parentPath: "/bde",
    name: "Language BDEs",
    title: `Language BDEs for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Language BDEs at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `Language BDEs running in ${LANDING_SEMESTER_LABEL}, from Arabic and Bahasa Indonesia to Thai and Vietnamese. Filter the list and add a module to your timetable.`,
    intro: [
      "Language modules use an L code, and most run as a sequence from Level 1 upwards. A higher level usually continues the previous one, so read the prerequisite and the level description before you pick an index.",
      "The list covers every BDE with an L code this semester, from Arabic and Bahasa Indonesia to Thai and Vietnamese. Open a module page to see its assessment pattern before you plan your workload."
    ],
    selector: { kind: "bde-topic", topic: "languages" },
    listHeading: "All language BDEs",
    countNoun: "language BDEs",
    subtitleTail:
      "Check the prerequisite and the timetable before you register.",
    summary: "Arabic, Chinese, Japanese, Korean, Spanish and more.",
    cardCta: "Browse languages",
    faqs: [
      {
        question: "Are all language modules BDEs?",
        answer:
          "No. This page lists only language modules that are BDEs for at least one programme this semester. Some language modules are core or unrestricted electives, and a BDE can still be restricted for your programme."
      },
      {
        question: "Which languages run this semester?",
        answer:
          "Arabic, Bahasa Indonesia, Chinese, French, German, Hindi, Italian, Japanese, Korean, Malay, Portuguese, Singapore Sign Language, Spanish, Tamil, Thai and Vietnamese all appear in the current list. Use the search box to narrow it to one language."
      },
      {
        question: "Do language BDEs have prerequisites?",
        answer:
          "Some levels do. Level 1 modules often list none, while higher levels may expect the previous level or an equivalent standard. The module page lists the stated prerequisite, and the school may check your level separately."
      }
    ],
    related: [
      ...BDE_ARTICLES,
      {
        label: "Language BDEs at NTU: what to expect",
        href: "/articles/language-bde-at-ntu"
      }
    ]
  },
  {
    path: "/bde/sports",
    parentPath: "/bde",
    name: "Sports BDEs",
    title: `Sports BDEs for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Sports BDEs at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `Sports BDEs running in ${LANDING_SEMESTER_LABEL}, including badminton, tennis, dance and sport science. Filter the list and add a module to your timetable.`,
    intro: [
      "Sports BDEs are practical modules, from badminton and tennis to dance and sport science. Most carry 3 AU, and assessment can include participation, practical tests and written work rather than a central exam.",
      "Each index has its own day, time and venue, so compare them before you add one to your timetable. A practical class also has a size limit, so a popular index can close during add and drop."
    ],
    selector: { kind: "bde-topic", topic: "sports" },
    listHeading: "All sports BDEs",
    countNoun: "sports BDEs",
    subtitleTail: "Check the index and the venue before you register.",
    summary: "Badminton, tennis, dance and sport science.",
    cardCta: "Browse sports",
    faqs: [
      {
        question: "Do sports BDEs have exams?",
        answer:
          "Most sports modules on this list are not in the official exam timetable. That does not mean there is no assessment: practical tests, participation and coursework can all count towards the grade."
      },
      {
        question: "Can I take a sports module if I am a beginner?",
        answer:
          "Some modules are introductions and others assume experience. Read the module description and check the remarks on each index before you register."
      },
      {
        question: "How many AU is a sports BDE?",
        answer:
          "Every sports BDE in this semester's list carries 3 AU. Check the module page for the confirmed value before you plan your load."
      }
    ],
    related: BDE_ARTICLES
  },
  {
    path: "/bde/no-exam",
    parentPath: "/bde",
    name: "No exam BDEs",
    title: `BDEs with no exam for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `BDEs with no exam at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `BDEs that are not in NTU's official exam timetable for ${LANDING_SEMESTER_LABEL}. Absence from the timetable does not rule out tests or coursework.`,
    intro: [
      "No exam in the timetable is a fact about NTU's official exam timetable, not a promise that the module has no final assessment. A module can be assessed by coursework, a test in a teaching week, a project or a school-scheduled paper that does not appear in the central timetable.",
      "NTU also revises the exam timetable during the semester, so check the module page and your school's announcements before you rely on this label. The list only includes BDEs, and it uses the latest published timetable for the current semester."
    ],
    selector: { kind: "bde-label", label: "noExam" },
    listHeading: "All BDEs with no exam",
    countNoun: "BDEs with no exam in the timetable",
    subtitleTail: "Check the assessment details before you rely on the label.",
    summary:
      "Not in the official exam timetable. Check each module for tests or coursework.",
    cardCta: "Browse no-exam BDEs",
    faqs: [
      {
        question: "Does no exam mean no final assessment?",
        answer:
          "No. It means the module is absent from NTU's official exam timetable for this semester. It may still have tests, coursework or a final project, and a school can schedule its own assessment."
      },
      {
        question: "Why is a module with a test in this list?",
        answer:
          "The label only checks the central exam timetable. A test held in a teaching week does not appear there, so a module with a test can still have no exam in the timetable."
      },
      {
        question: "When is the exam timetable published?",
        answer:
          "NTU publishes it during the semester and can revise it later. This list is rebuilt with each data refresh, so it reflects the latest published file rather than a fixed promise."
      },
      {
        question: "Are no-exam modules easier?",
        answer:
          "Not necessarily. Workload and difficulty are not measured here. Use the module page, the AU value and the assessment details to judge the workload for yourself."
      }
    ],
    related: [
      ...BDE_ARTICLES,
      {
        label: "Easy BDEs at NTU: how to find one that fits",
        href: "/articles/easy-bde-at-ntu"
      }
    ]
  },
  {
    path: "/topics",
    name: "Topics",
    title: `Modules by topic for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `NTU modules by topic for ${LANDING_SEMESTER_LABEL}: AI, finance, sustainability and more`,
    metaDescription: `NTU modules on artificial intelligence, finance, sustainability, film and other topics in ${LANDING_SEMESTER_LABEL}, from every school. Pick a topic or add a module to your timetable.`,
    intro: [
      "Each topic is a reviewed keyword rule over module titles and descriptions, not an official NTU classification. A topic spans every school and every category, so a module can be a core requirement for one programme and a BDE for another.",
      "Each topic page explains its rule and the modules it matches. Open a module page to check its prerequisites and restrictions before you register."
    ],
    selector: { kind: "topics" },
    hub: true,
    listHeading: "All topics",
    countNoun: "topics",
    subtitleTail:
      "Choose a topic to see its modules and why the rule selected them.",
    summary: "AI, finance, sustainability and more, from every school.",
    faqs: [
      {
        question: "How are topics chosen?",
        answer:
          "A topic needs steady search demand on NTUMods and enough modules this semester to be worth a page. Each one uses a keyword rule that is reviewed by hand, with modules added or removed where the rule gets it wrong."
      },
      {
        question: "Are topic modules BDEs?",
        answer:
          "Some are. A topic covers every category, so the list mixes core modules, BDEs and unrestricted electives. Each row shows the categories NTU records, and the BDE pages list only BDEs."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      }
    ]
  },
  {
    path: "/topics/ai",
    parentPath: "/topics",
    name: "AI modules",
    title: `Artificial intelligence modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `AI modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules that teach or apply artificial intelligence, machine learning and generative AI in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over module titles and descriptions, not an official NTU classification. It catches modules that teach AI or apply it in another field, from accounting and law to engineering and the arts.",
      "A module can appear without AI in its title when its description returns to the subject several times. Open the module page to see how much of the syllabus is about AI before you choose it."
    ],
    selector: { kind: "topic", topic: "ai" },
    listHeading: "All AI modules",
    countNoun: "modules that teach or apply AI",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "AI, machine learning and generative AI across every school.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names AI, artificial intelligence, machine learning, deep learning, neural networks, generative AI or large language models counts. A description has to name them at least three times, so a module that only uses AI tools is left out, and the matches are then reviewed by hand."
      },
      {
        question: "Are these modules only for computing students?",
        answer:
          "No. The list spans every faculty and includes modules from business, law, humanities, art and design, and engineering. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all AI modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU BDE list by category",
        href: "/articles/complete-ntu-bde-list"
      }
    ]
  },
  {
    path: "/topics/sustainability",
    parentPath: "/topics",
    name: "Sustainability modules",
    title: `Sustainability modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Sustainability modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about sustainability, climate, clean energy and the circular economy in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions, so it covers modules about climate, clean energy, environmental policy and the circular economy, not only modules with sustainability in the name.",
      "The rule leaves out engineering uses of carbon materials such as carbon steel and carbon fibre, which mention carbon without being about the environment. Read the description before you assume a module's focus."
    ],
    selector: { kind: "topic", topic: "sustainability" },
    listHeading: "All sustainability modules",
    countNoun: "modules about sustainability",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Climate, clean energy and the circular economy.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "Titles and descriptions are checked for sustainability, climate, carbon, renewable and circular economy terms. Manually reviewed phrases about carbon materials are removed before the match."
      },
      {
        question: "Are these modules only for environmental students?",
        answer:
          "No. The list includes business, finance, engineering, science, humanities and design modules. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all sustainability modules BDEs?",
        answer:
          "No. Some are core modules, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU BDE list by category",
        href: "/articles/complete-ntu-bde-list"
      }
    ]
  },
  {
    path: "/topics/film",
    parentPath: "/topics",
    name: "Film modules",
    title: `Film and cinema modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Film and cinema modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about film, cinema, documentary and screenwriting in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions, covering film production, cinema studies, documentary, screenwriting and animation.",
      "The rule leaves out thin-film engineering and a single passing mention of a film in a long description, so a module appears only when film or cinema is a real part of the subject. Check the module page for the syllabus."
    ],
    selector: { kind: "topic", topic: "film" },
    listHeading: "All film and cinema modules",
    countNoun: "modules about film and cinema",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Film production, cinema studies and screenwriting.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title or description that names film, cinema, documentary, screenwriting or a related term, with engineering uses such as thin film deposition removed. A description needs more than one passing mention to match."
      },
      {
        question: "Are these modules only for art and design students?",
        answer:
          "No. The list includes modules from communication, humanities, art and design, and other schools. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all film modules BDEs?",
        answer:
          "No. Some are core modules, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU BDE list by category",
        href: "/articles/complete-ntu-bde-list"
      }
    ]
  },
  {
    path: "/topics/finance",
    parentPath: "/topics",
    name: "Finance modules",
    title: `Finance and investing modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Finance modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about finance, investing, accounting and financial markets in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over module titles and descriptions, not an official NTU classification. It covers modules about finance, investing, banking, accounting and financial markets, from corporate finance to portfolio management.",
      "A title that names one of those subjects counts on its own, while a description needs three mentions before the module is included. The rule leaves out business courses that discuss financial performance once or twice, prescriptive analytics courses that use finance cases but teach analytics, and a Business Chinese module that teaches finance vocabulary."
    ],
    selector: { kind: "topic", topic: "finance" },
    listHeading: "All finance modules",
    countNoun: "modules about finance and investing",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Finance, investing, accounting and financial markets.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names finance, financial, fintech, investments, banking, accounting, derivatives or securities counts. A description needs at least three mentions of those terms, or of asset pricing and portfolio management, and the matches are then reviewed by hand."
      },
      {
        question: "Are these modules only for business students?",
        answer:
          "No. The list includes modules from business, engineering, humanities and other schools where the subject appears. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all finance modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU business modules explained",
        href: "/articles/ntu-business-modules"
      }
    ]
  },
  {
    path: "/topics/marketing",
    parentPath: "/topics",
    name: "Marketing modules",
    title: `Marketing modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Marketing modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about marketing, consumer behaviour, branding and advertising in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions. It covers modules about marketing, consumer behaviour, branding, advertising and market research, whether the module sits in a business school or another faculty.",
      "The word market on its own does not count, since financial markets are not marketing. A title that names one of the subjects is enough, while a description needs three mentions, so a communications course that mentions advertising once stays out."
    ],
    selector: { kind: "topic", topic: "marketing" },
    listHeading: "All marketing modules",
    countNoun: "modules about marketing",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Marketing, consumer behaviour, branding and advertising.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names marketing, consumer behaviour, branding, advertising or market research counts. A description needs at least three of those terms, so a single passing mention does not add a module."
      },
      {
        question: "Are these modules only for business students?",
        answer:
          "No. The list includes modules from business, communication and other schools where marketing is part of the subject. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all marketing modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU business modules explained",
        href: "/articles/ntu-business-modules"
      }
    ]
  },
  {
    path: "/topics/psychology",
    parentPath: "/topics",
    name: "Psychology modules",
    title: `Psychology modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Psychology modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about psychology, including cognitive, social and clinical psychology, in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions, not an official NTU classification. It covers modules about psychology, cognitive science, mental health and behavioural science, from introductory courses to specialist electives.",
      "A title that names psychology or cognitive science is enough. A description needs three mentions of psychology, mental health or behavioural science, so a module that discusses behaviour in general stays out."
    ],
    selector: { kind: "topic", topic: "psychology" },
    listHeading: "All psychology modules",
    countNoun: "modules about psychology",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Psychology, cognitive science and mental health.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names psychology, cognitive science or mental health counts. A description needs at least three mentions of psychology, cognitive science, mental health or behavioural science."
      },
      {
        question: "Are these modules only for psychology students?",
        answer:
          "No. The list includes modules from humanities, social sciences, business, engineering and other schools. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all psychology modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU humanities and social sciences modules",
        href: "/articles/ntu-humanities-arts-social-sciences-modules"
      }
    ]
  },
  {
    path: "/topics/music",
    parentPath: "/topics",
    name: "Music modules",
    title: `Music modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Music modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about music, performance, theory and ensembles in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions. It covers modules about music, including performance, theory, history and music in culture, plus named ensembles such as choir, orchestra and jazz ensemble.",
      "Ensemble on its own does not count, since statistical mechanics uses the word. A description needs two mentions of music or a named ensemble, so a film editing course that mentions soundtracks is left out."
    ],
    selector: { kind: "topic", topic: "music" },
    listHeading: "All music modules",
    countNoun: "modules about music",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Music, performance, theory and ensembles.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names music, choir, orchestra or a named ensemble counts. A description needs at least two mentions, and bare ensemble is ignored because statistical mechanics uses the word."
      },
      {
        question: "Are these modules only for music students?",
        answer:
          "No. The list includes modules from humanities, art and design, communication and other schools. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all music modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU humanities and social sciences modules",
        href: "/articles/ntu-humanities-arts-social-sciences-modules"
      }
    ]
  },
  {
    path: "/topics/history",
    parentPath: "/topics",
    name: "History modules",
    title: `History modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `History modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about history, including regional, global and art history, in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions. It covers modules about history, from regional and global survey courses to art history and historiography.",
      "A title that names history or historical study is enough, while a description needs three mentions. A literature course that discusses its historical context is left out, so a module appears only when history is the subject."
    ],
    selector: { kind: "topic", topic: "history" },
    listHeading: "All history modules",
    countNoun: "modules about history",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Regional, global and art history.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names history, historical or historiography counts. A description needs at least three mentions, and a literature module that only discusses historical context is left out."
      },
      {
        question: "Are these modules only for history students?",
        answer:
          "No. The list includes modules from humanities, social sciences and other schools. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all history modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU humanities and social sciences modules",
        href: "/articles/ntu-humanities-arts-social-sciences-modules"
      }
    ]
  },
  {
    path: "/topics/art-and-design",
    parentPath: "/topics",
    name: "Art and design modules",
    title: `Art and design modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Art and design modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about art and design, from drawing and painting to product and visual design, in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions. It covers modules about drawing, painting, sculpture, ceramics, printmaking, illustration and visual art, plus named design subjects such as product, fashion, interior, graphic and interface design.",
      "The word design on its own does not count, since Steel Design and Algorithm Design are engineering courses. A description needs two art terms to match, and language modules that discuss art as culture are left out."
    ],
    selector: { kind: "topic", topic: "art-and-design" },
    listHeading: "All art and design modules",
    countNoun: "modules about art and design",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Drawing, painting, ceramics and visual design.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names a visual art form or a named design subject counts. Bare design is ignored, because engineering courses also use the word, and a description needs at least two art terms."
      },
      {
        question: "Are these modules only for art and design students?",
        answer:
          "No. The list includes modules from art and design, humanities, communication and other schools. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all art and design modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU humanities and social sciences modules",
        href: "/articles/ntu-humanities-arts-social-sciences-modules"
      }
    ]
  },
  {
    path: "/topics/photography",
    parentPath: "/topics",
    name: "Photography modules",
    title: `Photography modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Photography modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about photography, from camera craft to documentary practice, in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions. It covers modules about photography and photographic practice, including camera craft, documentary work and experimental image making.",
      "A title that names photography is enough, while a description needs two mentions. A negotiation course that mentions photography in passing is removed by hand, so the list stays close to modules where the subject is central."
    ],
    selector: { kind: "topic", topic: "photography" },
    listHeading: "All photography modules",
    countNoun: "modules about photography",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Camera craft, documentary and experimental photography.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names photography, photograph or photographer counts, and a description needs at least two mentions. A passing mention in an unrelated course is removed by hand."
      },
      {
        question: "Are these modules only for art and design students?",
        answer:
          "No. The list includes modules from art and design, communication and other schools. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all photography modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU humanities and social sciences modules",
        href: "/articles/ntu-humanities-arts-social-sciences-modules"
      }
    ]
  },
  {
    path: "/topics/data-science",
    parentPath: "/topics",
    name: "Data science modules",
    title: `Data science and statistics modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Data science modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about data science, statistics and analytics in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions. It covers modules about data science, data analytics, data mining, statistics and applied analytics, from introductory courses to specialist electives.",
      "Statistical mechanics is physics, so those modules are left out. A title that names one of the subjects is enough, while a description needs three mentions, and a digital accounting course that teaches office tools does not count."
    ],
    selector: { kind: "topic", topic: "data-science" },
    listHeading: "All data science modules",
    countNoun: "modules about data science and statistics",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Data science, statistics and analytics.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names data science, analytics, statistics or statistical methods counts. A description needs at least three mentions, and statistical mechanics is excluded as a physics topic."
      },
      {
        question: "Are these modules only for computing students?",
        answer:
          "No. The list includes modules from engineering, computing, business, social sciences and other schools. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all data science modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      }
    ]
  },
  {
    path: "/topics/cybersecurity",
    parentPath: "/topics",
    name: "Cybersecurity modules",
    title: `Cybersecurity modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Cybersecurity modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about cybersecurity, including network, software and systems security, in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions. It covers modules about cybersecurity, including network security, software security, cryptography, malware and encryption.",
      "Security also appears in policy courses, so phrases such as national security, food security and security studies are removed before the match. A title that names cyber or security counts, while a description needs two mentions."
    ],
    selector: { kind: "topic", topic: "cybersecurity" },
    listHeading: "All cybersecurity modules",
    countNoun: "modules about cybersecurity",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Network, software and systems security.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names cyber, security or cryptography counts, and a description needs at least two mentions of those terms or of malware and encryption. Policy uses of security are removed before the match."
      },
      {
        question: "Are these modules only for computing students?",
        answer:
          "No. The list includes modules from computing, engineering and other schools where security is part of the syllabus. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all cybersecurity modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      }
    ]
  },
  {
    path: "/topics/robotics",
    parentPath: "/topics",
    name: "Robotics modules",
    title: `Robotics and mechatronics modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Robotics modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about robotics and mechatronics, including robot mechanics and autonomous systems, in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions. It covers modules about robotics and mechatronics, including robot mechanics, mechatronics and autonomous systems.",
      "Robotic process automation is business software, so those modules are left out. A title that names a robot or mechatronics counts, while a description needs two mentions, and a management course that discusses social robots as one example is removed by hand."
    ],
    selector: { kind: "topic", topic: "robotics" },
    listHeading: "All robotics modules",
    countNoun: "modules about robotics and mechatronics",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Robot mechanics, mechatronics and autonomous systems.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names a robot, robotics or mechatronics counts, and a description needs at least two mentions. Robotic process automation is treated as business software, not robotics."
      },
      {
        question: "Are these modules only for engineering students?",
        answer:
          "No. The list includes modules from engineering and other schools where the subject appears. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all robotics modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU MAE modules explained",
        href: "/articles/ntu-mae-modules"
      }
    ]
  },
  {
    path: "/topics/philosophy",
    parentPath: "/topics",
    name: "Philosophy modules",
    title: `Philosophy and ethics modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Philosophy modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about philosophy and ethics, from political philosophy to applied ethics, in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions. It covers modules about philosophy and ethics, from political philosophy and moral theory to applied ethics.",
      "A title that names philosophy, ethics or morality is enough, while a description needs three mentions. A social entrepreneurship course that covers business ethics as a foundation is left out, so the list stays close to modules where the subject is central."
    ],
    selector: { kind: "topic", topic: "philosophy" },
    listHeading: "All philosophy modules",
    countNoun: "modules about philosophy and ethics",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Political philosophy, ethics and applied ethics.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names philosophy, ethics or morality counts. A description needs at least three mentions, and a business course that covers ethics as a foundation is left out."
      },
      {
        question: "Are these modules only for humanities students?",
        answer:
          "No. The list includes modules from humanities, business, engineering and other schools. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all philosophy modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU humanities and social sciences modules",
        href: "/articles/ntu-humanities-arts-social-sciences-modules"
      }
    ]
  },
  {
    path: "/topics/entrepreneurship",
    parentPath: "/topics",
    name: "Entrepreneurship modules",
    title: `Entrepreneurship modules for ${LANDING_SEMESTER_LABEL}`,
    metaTitle: `Entrepreneurship modules at NTU for ${LANDING_SEMESTER_LABEL}`,
    metaDescription: `NTU modules about entrepreneurship, start-ups and new venture creation in ${LANDING_SEMESTER_LABEL}. Filter the list and add a module to your timetable.`,
    intro: [
      "This list is a reviewed keyword rule over titles and descriptions. It covers modules about entrepreneurship, start-ups and new venture creation, including venture capital and innovation and enterprise courses.",
      "A title that names entrepreneurship, a start-up, a venture or innovation and enterprise counts, while a description needs three mentions. A finance course that names venture capital once as a career path stays out."
    ],
    selector: { kind: "topic", topic: "entrepreneurship" },
    listHeading: "All entrepreneurship modules",
    countNoun: "modules about entrepreneurship",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Entrepreneurship, start-ups and new venture creation.",
    faqs: [
      {
        question: "How are these modules chosen?",
        answer:
          "A title that names entrepreneurship, a start-up, a venture or innovation and enterprise counts. A description needs at least three mentions, and a finance course that names venture capital once stays out."
      },
      {
        question: "Are these modules only for business students?",
        answer:
          "No. The list includes modules from business and other schools where the subject appears. Check the restrictions and prerequisites on each module page."
      },
      {
        question: "Are all entrepreneurship modules BDEs?",
        answer:
          "No. Some are core modules for a programme, and others are BDEs or unrestricted electives. The list includes every category, and each row shows the categories NTU records."
      }
    ],
    related: [
      {
        label: "Browse every NTU BDE",
        href: "/bde"
      },
      {
        label: "Search all NTU modules",
        href: "/mods"
      },
      {
        label: "NTU business modules explained",
        href: "/articles/ntu-business-modules"
      }
    ]
  }
]

export function getLandingPage(path: string): LandingPage | undefined {
  return LANDING_PAGES.find((page) => page.path === path)
}

/** Child pages of a parent, in the order their cards appear. */
export function getChildPages(parentPath: string): LandingPage[] {
  return LANDING_PAGES.filter((page) => page.parentPath === parentPath)
}

/** Every page below a prefix, for the dynamic routes' `getStaticPaths`. */
export function getPagesUnder(prefix: string): LandingPage[] {
  return LANDING_PAGES.filter((page) => page.path.startsWith(`${prefix}/`))
}
