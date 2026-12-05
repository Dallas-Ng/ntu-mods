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
      "These pages gather NTU modules by subject: artificial intelligence, sustainability, film, finance, marketing, psychology, music, history, art and design, photography, data science, cybersecurity, robotics, philosophy and entrepreneurship. Modules come from many schools, so a list can mix core modules, BDEs and unrestricted electives.",
      "Pick a topic to see what runs this semester, then open a module page to check its prerequisites, restrictions and timetable before you register."
    ],
    selector: { kind: "topics" },
    hub: true,
    listHeading: "All topics",
    countNoun: "topics",
    subtitleTail: "Choose a topic to see the modules it covers.",
    summary: "AI, finance, sustainability and more, from every school.",
    faqs: [],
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
      "AI modules at NTU cover machine learning, deep learning, neural networks, natural language processing and generative models, alongside courses that apply AI in accounting, finance, healthcare, communication, law and art.",
      "The list draws mostly on computer science and engineering, with business, art, design and media, and other schools where AI is part of the syllabus. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "ai" },
    listHeading: "All AI modules",
    countNoun: "modules that teach or apply AI",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "AI, machine learning and generative AI across every school.",
    faqs: [],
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
      "Sustainability modules at NTU cover climate change, clean energy, environmental systems, sustainable finance and reporting, and environmental policy. Some are science and engineering courses on energy, water and ecology, and others come from business, accountancy, history and the social sciences.",
      "Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "sustainability" },
    listHeading: "All sustainability modules",
    countNoun: "modules about sustainability",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Climate, clean energy and the circular economy.",
    faqs: [],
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
      "Film modules at NTU cover production, cinematography, screenwriting, editing, sound and documentary practice, alongside cinema history and film theory.",
      "Most sit in art, design and media and in communication studies, with film and literature, history and writing courses from other schools. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "film" },
    listHeading: "All film and cinema modules",
    countNoun: "modules about film and cinema",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Film production, cinema studies and screenwriting.",
    faqs: [],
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
      "Finance modules at NTU cover corporate finance, investments, portfolio management, derivatives, banking, fintech and accounting. The list mixes introductory and advanced courses, and includes applied work such as financial modelling, valuation and sustainable finance.",
      "Most come from the business school and accountancy, with economics, mathematics and other schools represented. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "finance" },
    listHeading: "All finance modules",
    countNoun: "modules about finance and investing",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Finance, investing, accounting and financial markets.",
    faqs: [],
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
      "Marketing modules at NTU cover consumer behaviour, brand management, digital marketing, marketing analytics, advertising and market research. Some focus on strategy, and others apply marketing to sustainability, luxury goods, health or cross-cultural audiences.",
      "The list comes mostly from the business school, with communication, accountancy and other schools where marketing is part of the syllabus. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "marketing" },
    listHeading: "All marketing modules",
    countNoun: "modules about marketing",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Marketing, consumer behaviour, branding and advertising.",
    faqs: [],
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
      "Psychology modules at NTU cover social, developmental, cognitive, abnormal and positive psychology, along with research design, statistics and laboratory work. Several courses apply psychology to health, work, the environment and correctional settings.",
      "Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "psychology" },
    listHeading: "All psychology modules",
    countNoun: "modules about psychology",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Psychology, cognitive science and mental health.",
    faqs: [],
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
      "Music modules at NTU cover performance in choir and piano ensemble, music theory, aural skills, arranging with music technology, and the study of Chinese and Malay music. A further course looks at music through language and culture.",
      "Most sit in NIE's arts programmes, with the remainder from linguistics and multilingual studies. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "music" },
    listHeading: "All music modules",
    countNoun: "modules about music",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Music, performance, theory and ensembles.",
    faqs: [],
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
      "History modules at NTU cover regional and global survey courses, modern Europe, Southeast Asia, China, Japan and Korea, environmental history and historiography. Courses on art history, film history, communication and the history of mathematics sit alongside them.",
      "Most sit in history and the humanities, with art, design and media, communication and NIE represented. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "history" },
    listHeading: "All history modules",
    countNoun: "modules about history",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Regional, global and art history.",
    faqs: [],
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
      "Art and design modules at NTU cover drawing, painting, printmaking, sculpture and ceramics, alongside product, fashion, interior, graphic and interface design, illustration, typography and design thinking.",
      "Most come from art, design and media and from NIE's arts programmes, with further courses from the humanities. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "art-and-design" },
    listHeading: "All art and design modules",
    countNoun: "modules about art and design",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Drawing, painting, ceramics and visual design.",
    faqs: [],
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
      "Photography modules at NTU cover camera craft, digital and black and white photography, colour and lighting, experimental and location work, documentary practice and the history of photography.",
      "Most sit in art, design and media, with a photojournalism course from communication studies. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "photography" },
    listHeading: "All photography modules",
    countNoun: "modules about photography",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Camera craft, documentary and experimental photography.",
    faqs: [],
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
      "Data science modules at NTU cover statistics, probability, data mining, analytics and programming, from foundations in probability and statistical methods to applied work in business, finance, supply chains and social research.",
      "The list spans business, mathematics, computing, accountancy, engineering, psychology and the social sciences. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "data-science" },
    listHeading: "All data science modules",
    countNoun: "modules about data science and statistics",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Data science, statistics and analytics.",
    faqs: [],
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
      "Cybersecurity modules at NTU cover computer, software, application and network security, security management, detection engineering, and the security of cyber physical systems.",
      "They come from computer science and computing. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "cybersecurity" },
    listHeading: "All cybersecurity modules",
    countNoun: "modules about cybersecurity",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Network, software and systems security.",
    faqs: [],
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
      "Robotics modules at NTU cover robot mechanics and manipulation, mechatronics, control theory, realtime software, and autonomous flight. One course applies machine learning to engineering, and another explores creative robotics through art and design.",
      "Most come from mechanical engineering, with art, design and media for the creative course. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "robotics" },
    listHeading: "All robotics modules",
    countNoun: "modules about robotics and mechatronics",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Robot mechanics, mechatronics and autonomous systems.",
    faqs: [],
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
      "Philosophy modules at NTU cover political philosophy, early modern philosophy, philosophy of religion, language and science, comparative and intercultural philosophy, and applied ethics in medicine, business and public life.",
      "Most sit in philosophy, with ethics courses from business and other schools. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "philosophy" },
    listHeading: "All philosophy modules",
    countNoun: "modules about philosophy and ethics",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Political philosophy, ethics and applied ethics.",
    faqs: [],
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
      "Entrepreneurship modules at NTU cover new venture creation, innovation and enterprise, entrepreneurial sales and marketing, and a simulation course that runs a venture from start to finish. Some apply entrepreneurship to social causes, biotechnology and sustainability.",
      "Most sit in the Nanyang Technopreneurship Centre, with business, accountancy and chemical engineering represented. Open a module page to check its prerequisites, restrictions and assessment before you register."
    ],
    selector: { kind: "topic", topic: "entrepreneurship" },
    listHeading: "All entrepreneurship modules",
    countNoun: "modules about entrepreneurship",
    subtitleTail:
      "Check the prerequisites and restrictions before you register.",
    summary: "Entrepreneurship, start-ups and new venture creation.",
    faqs: [],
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
