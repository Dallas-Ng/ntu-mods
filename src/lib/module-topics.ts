/**
 * Curated topics for landing pages and topic search.
 *
 * Each topic is a small, reviewable rule over a module's code, title and
 * description, plus manual include and exclude lists for the cases a keyword
 * rule gets wrong. `scope` says where the topic belongs: "bde" topics are
 * subsets of the BDE list, "all" topics span every module.
 *
 * `aliases` holds whole-query search words that mean the topic, in lower case.
 * The /mods search box uses them to offer the matching topic page.
 */

export type TopicScope = "bde" | "all"

export interface ModuleTopic {
  slug: string
  name: string
  scope: TopicScope
  description: string
  /**
   * Short name for the card offered on /mods, where the full name can be too
   * long. Falls back to `name`.
   */
  cardName?: string
  /** One-line summary for the search card. Falls back to `description`. */
  cardSummary?: string
  /** Lower-case whole-query search words that mean this topic. */
  aliases: string[]
  /** Module codes forced into the topic even if the rule does not match. */
  include?: string[]
  /** Module codes forced out of the topic even if the rule matches. */
  exclude?: string[]
  matches: (code: string, title: string, description: string) => boolean
}

const LANGUAGE_CODE_RE = /^L[A-Z]\d{4}$/
const SPORTS_CODE_RE = /^SS5\d{3}$/

// Case-sensitive so lower-case "ai" inside a word cannot match. Phrases are
// case-insensitive because titles and descriptions are sentence case.
const AI_UPPER_RE = /\bAI\b|\bA\.I\./
const AI_PHRASE_RE =
  /artificial intelligence|\bmachine learning|\bdeep learning|\bneural networks?|\bgenerative (?:ai|artificial|models?)\b|\blarge language models?/i
const AI_GLOBAL_RES = [
  new RegExp(AI_UPPER_RE.source, "g"),
  new RegExp(AI_PHRASE_RE.source, "gi")
]

/** How often a text names AI, so a passing mention can be told apart. */
function aiMentions(value: string): number {
  return AI_GLOBAL_RES.reduce(
    (total, re) => total + (value.match(re)?.length ?? 0),
    0
  )
}

/** How often a text matches a rule, so a passing mention can be told apart. */
function mentions(value: string, re: RegExp): number {
  const global = new RegExp(
    re.source,
    re.flags.includes("g") ? re.flags : `${re.flags}g`
  )
  return (value.match(global) ?? []).length
}

// "Carbon steel", "carbon fibre" and "carbon nanotubes" are materials, not
// climate. Remove those phrases before looking for the sustainability stem.
const SUSTAINABILITY_NEGATIVE_RE =
  /\bcarbon (?:steel|fib(?:er|re)s?|nanotubes?)\b/gi
const SUSTAINABILITY_RE =
  /\bsustainab|climate|\bcarbon\b|\brenewable|\bcircular economy/i

// "screen" matches the word only, so "screening" (biology) and "silkscreen"
// (printing) are left out. "films" in engineering is handled by the negative
// phrases below.
const FILM_RE =
  /\b(filmmaking|filmmaker|films?|cinematography|cinematic|cinemas?|screenplays?|screenwriting|screen|documentar(?:y|ies)|moving image|motion pictures?)\b/i
const FILM_GLOBAL_RE = new RegExp(FILM_RE.source, "gi")
const FILM_NEGATIVE_RE =
  /\bthin[- ]films?\b|\bfilm (?:deposition|growth|condensation|photography)\b|\bpolymer films?\b|\bsolar films?\b|\bfilm and dropwise\b/i

// Finance and accounting titles are distinctive enough to carry the topic.
// Descriptions need three mentions, so a business course that says "financial
// performance" once or twice stays out.
const FINANCE_TITLE_RE =
  /\b(finance|financial|fintech|investments?|investing|wealth|banking|accounting|derivatives?|securities)\b/i
const FINANCE_DESC_RE =
  /\b(finance|financial|fintech|investments?|investing|bank(?:ing|s)\b|accounting|derivatives?|securities|asset pricing|portfolio management)\b/i

// "Market" alone is not marketing. The course words are, and a description
// needs three of them, so a communications course that mentions marketing
// once stays out.
const MARKETING_RE =
  /\bmarketing\b|\bconsumer behaviou?r\b|\bbrand(?:ing)?\b|\badvertis|\bmarket research\b/i

const PSYCHOLOGY_TITLE_RE =
  /\bpsycholog|\bcognitive (?:science|psychology)\b|\bmental (?:health|processes?)\b/i
const PSYCHOLOGY_DESC_RE =
  /\bpsycholog|\bcognitive (?:science|processes?|psychology)\b|\bmental (?:health|processes?|disorders?)\b|\bbehaviou?ral science\b/i

// "Ensemble" is a statistical mechanics term, so only named ensembles count.
const MUSIC_TITLE_RE =
  /\bmusic|\bpiano ensemble\b|\bchoir\b|\borchestra\b|\b(?:string|jazz|chamber|vocal) ensemble\b/i
const MUSIC_DESC_RE =
  /\bmusic|\b(?:piano|string|jazz|chamber|vocal) ensemble\b/i

const HISTORY_RE = /\bhistory\b|\bhistorical\b|\bhistoriograph/i

// Art words are distinctive. "Design" is not: "Steel Design" and "Algorithm
// Design" are engineering, so only the named design subjects count. Bare
// "art" is also left out of description matching because "state of the art"
// and "the art of" are common.
const ART_TITLE_RE =
  /\b(?:art|arts|artists?|painting|drawings?|sculpture|ceramics|printmaking|illustration|visual (?:arts?|culture|communication))\b|\b(?:product|fashion|interior|graphic|interface|packaging|exhibition|surface|game|production|conceptual|industrial|ux\/ui) design\b|\bdesign (?:thinking|futures|in motion)\b|\bdesign (&|and) systems? thinking\b|\bintroduction to design\b/i
const ART_DESC_RE =
  /\b(?:paintings?|drawings?|sculpture|ceramics|printmaking|illustration|visual (?:arts?|culture|communication)|art history|fine art)\b/i
const ART_TITLE_NEGATIVE_RE =
  /\b(?:curriculum|engineering|medical|organisational|research|web|project)\b/i

const PHOTOGRAPHY_RE = /\bphotograph/i

// "Statistical mechanics" is physics. The rest of the statistics family,
// including applied analytics courses, counts.
const DATA_SCIENCE_TITLE_RE =
  /\bdata science\b|\bdata analytics\b|\bdata mining\b|\bstatistics?\b|\bstatistical\b|\banalytics\b/i
const DATA_SCIENCE_DESC_RE =
  /\bdata science\b|\bdata analytics\b|\bdata mining\b|\bstatistics?\b|\bstatistical\b|\banalytics\b/i
const DATA_SCIENCE_NEGATIVE_RE = /\bstatistical mechanics\b/i

// "Food security" and "national security" are policy, not computers.
const CYBERSECURITY_TITLE_RE = /\bcyber|\bsecurity\b|\bcryptograph/i
const CYBERSECURITY_DESC_RE =
  /\bcyber|\bsecurity\b|\bcryptograph|\bmalware\b|\bencryption\b/i
const CYBERSECURITY_NEGATIVE_RE =
  /\b(?:national|food|energy|water|social|public) security\b|\bsecurity studies\b|\bsecurity (?:of tenure|guard)\b/i

// Mechatronics is the engineering discipline behind robotics, and autonomous
// flight is a drone course. "Robotic process automation" is business software.
const ROBOTICS_RE =
  /\brobot|\bmechatronic|\bautonomous (?:flight|systems?|vehicles?|robots?)\b/i
const ROBOTICS_NEGATIVE_RE = /\brobotic process automation\b/i

const PHILOSOPHY_RE = /\bphilosoph|\bethics?\b|\bmoral/i

const ENTREPRENEURSHIP_TITLE_RE =
  /\bentrepreneur|\bstart-?ups?\b|\bventure\b|\bnew ventures?\b|\binnovation and enterprise\b/i
const ENTREPRENEURSHIP_DESC_RE =
  /\bentrepreneur|\bstart-?ups?\b|\bventure capital\b|\bnew ventures?\b|\binnovation and enterprise\b/i

function text(title: string, description: string): string {
  return `${title} ${description}`
}

/** Languages with a BDE on the language page, in lower case. */
const LANGUAGE_WORDS = [
  "arabic",
  "bahasa",
  "bahasa indonesia",
  "business chinese",
  "business korean",
  "chinese",
  "french",
  "german",
  "hindi",
  "indonesian",
  "italian",
  "japanese",
  "korean",
  "malay",
  "mandarin",
  "portuguese",
  "sgsl",
  "sign language",
  "singapore sign language",
  "spanish",
  "tamil",
  "thai",
  "vietnamese",
  // Country names, which students type instead of the language.
  "china",
  "france",
  "germany",
  "india",
  "indonesia",
  "italy",
  "japan",
  "korea",
  "malaysia",
  "portugal",
  "spain",
  "thailand",
  "vietnam"
]

/** Sports with a BDE on the sports page, plus the words people use for them. */
const SPORT_WORDS = [
  "badminton",
  "basketball",
  "biomechanics",
  "coaching",
  "dance",
  "dancing",
  "fitness",
  "floorball",
  "football",
  "gym",
  "hip hop",
  "hip-hop",
  "hockey",
  "netball",
  "pe",
  "physical education",
  "pilates",
  "ping pong",
  "rugby",
  "soccer",
  "squash",
  "table tennis",
  "tchoukball",
  "tennis",
  "volleyball",
  "yoga"
]

export const MODULE_TOPICS: ModuleTopic[] = [
  {
    slug: "languages",
    name: "Languages",
    scope: "bde",
    description:
      "Language modules offered as BDEs, from Arabic and Chinese to Japanese and Spanish.",
    cardName: "Language BDEs",
    cardSummary:
      "Every language BDE this semester, with prerequisites explained.",
    aliases: ["language", "languages", ...LANGUAGE_WORDS],
    matches: (code) => LANGUAGE_CODE_RE.test(code)
  },
  {
    slug: "sports",
    name: "Sports",
    scope: "bde",
    description:
      "Sports and physical activity modules offered as BDEs, from badminton to yoga.",
    cardName: "Sports BDEs",
    cardSummary: "Every sports BDE this semester, with what to expect.",
    aliases: ["sport", "sports", ...SPORT_WORDS],
    matches: (code) => SPORTS_CODE_RE.test(code)
  },
  {
    slug: "ai",
    name: "Artificial intelligence",
    scope: "all",
    description:
      "Modules that teach or apply artificial intelligence, machine learning and related methods.",
    cardName: "AI modules",
    cardSummary: "AI, machine learning and generative AI across every school.",
    aliases: [
      "ai",
      "a.i",
      "artificial intelligence",
      "machine learning",
      "ml",
      "generative ai",
      "genai"
    ],
    // A title that names AI is enough. A description needs three mentions,
    // so "uses AI tools" in a fluid mechanics or careers course does not count.
    // Reviewed: the excluded modules use AI as a tool or name it as one
    // application among many.
    include: ["EE4228", "SC4003"],
    exclude: ["AB1601", "BS3022", "MA1602", "MH4520"],
    matches: (_code, title, description) =>
      AI_UPPER_RE.test(title) ||
      AI_PHRASE_RE.test(title) ||
      aiMentions(description) >= 3
  },
  {
    slug: "sustainability",
    name: "Sustainability",
    scope: "all",
    description:
      "Modules about sustainability, climate, clean energy and the circular economy.",
    cardName: "Sustainability modules",
    cardSummary: "Climate, clean energy and the circular economy.",
    aliases: [
      "sustainability",
      "sustainable",
      "climate",
      "climate change",
      "environment",
      "environmental",
      "renewable energy",
      "clean energy",
      "circular economy",
      "net zero"
    ],
    matches: (_code, title, description) => {
      const value = text(title, description).replace(
        SUSTAINABILITY_NEGATIVE_RE,
        " "
      )
      return SUSTAINABILITY_RE.test(value)
    }
  },
  {
    slug: "film",
    name: "Film and cinema",
    scope: "all",
    description:
      "Modules about film, cinema, documentary and the moving image.",
    cardName: "Film modules",
    cardSummary: "Film production, cinema studies and screenwriting.",
    aliases: [
      "film",
      "films",
      "cinema",
      "filmmaking",
      "movies",
      "movie",
      "documentary",
      "screenwriting",
      "cinematography",
      "moving image"
    ],
    matches: (code, title, description) => {
      // Language modules mention films as cultural material, not as a subject.
      if (LANGUAGE_CODE_RE.test(code)) return false

      const value = text(title, description)
      if (FILM_NEGATIVE_RE.test(value)) return false
      if (FILM_RE.test(title)) return true

      // A single passing mention in a long description is not a film module.
      return (description.match(FILM_GLOBAL_RE)?.length ?? 0) >= 2
    }
  },
  {
    slug: "finance",
    name: "Finance and investing",
    scope: "all",
    description:
      "Modules about finance, investing, accounting and financial markets.",
    cardName: "Finance modules",
    aliases: [
      "finance",
      "financial",
      "fintech",
      "investing",
      "investment",
      "investments",
      "wealth",
      "wealth management",
      "banking",
      "accounting",
      "corporate finance",
      "personal finance"
    ],
    // Reviewed: the two prescriptive analytics courses use finance cases but
    // teach analytics, and Business Chinese teaches finance vocabulary.
    exclude: ["BC2410", "BC2411", "LC5101"],
    matches: (_code, title, description) =>
      FINANCE_TITLE_RE.test(title) ||
      mentions(description, FINANCE_DESC_RE) >= 3
  },
  {
    slug: "marketing",
    name: "Marketing",
    scope: "all",
    description:
      "Modules about marketing, consumer behaviour, branding and advertising.",
    cardName: "Marketing modules",
    aliases: [
      "marketing",
      "market research",
      "branding",
      "brand management",
      "advertising",
      "consumer behaviour",
      "consumer behavior"
    ],
    matches: (_code, title, description) =>
      MARKETING_RE.test(title) || mentions(description, MARKETING_RE) >= 3
  },
  {
    slug: "psychology",
    name: "Psychology",
    scope: "all",
    description:
      "Modules about psychology, including cognitive, social, developmental and clinical psychology.",
    cardName: "Psychology modules",
    aliases: [
      "psychology",
      "psych",
      "psychological",
      "cognitive psychology",
      "behavioural science",
      "behavioral science"
    ],
    matches: (_code, title, description) =>
      PSYCHOLOGY_TITLE_RE.test(title) ||
      mentions(description, PSYCHOLOGY_DESC_RE) >= 3
  },
  {
    slug: "music",
    name: "Music",
    scope: "all",
    description:
      "Modules about music, from performance and theory to music in culture.",
    cardName: "Music modules",
    aliases: [
      "music",
      "musical",
      "musician",
      "guitar",
      "piano",
      "choir",
      "orchestra",
      "music theory",
      "music production"
    ],
    // Reviewed: film editing mentions soundtracks but is not about music.
    exclude: ["DF2001"],
    matches: (_code, title, description) =>
      MUSIC_TITLE_RE.test(title) || mentions(description, MUSIC_DESC_RE) >= 2
  },
  {
    slug: "history",
    name: "History",
    scope: "all",
    description:
      "Modules about history, including regional, global and art history.",
    cardName: "History modules",
    aliases: [
      "history",
      "historical",
      "world history",
      "singapore history",
      "art history"
    ],
    // Reviewed: medieval literature discusses its historical context but is
    // a literature course.
    exclude: ["HL4015"],
    matches: (_code, title, description) =>
      HISTORY_RE.test(title) || mentions(description, HISTORY_RE) >= 3
  },
  {
    slug: "art-and-design",
    name: "Art and design",
    scope: "all",
    description:
      "Modules about art and design, from drawing and painting to product and visual design.",
    cardName: "Art and design modules",
    aliases: [
      "art",
      "arts",
      "painting",
      "drawing",
      "sculpture",
      "ceramics",
      "printmaking",
      "illustration",
      "visual arts",
      "graphic design",
      "product design",
      "fashion design",
      "interior design",
      "industrial design",
      "ux design",
      "ui design"
    ],
    // Reviewed: "art of dance", academic communication in the arts, and
    // ceramics as a materials topic are not art and design.
    exclude: ["HL4015", "HR3011", "HW0211", "MS3011", "MS3015"],
    matches: (code, title, description) => {
      // Language modules mention the arts as culture, not as practice.
      if (LANGUAGE_CODE_RE.test(code)) return false
      if (ART_TITLE_NEGATIVE_RE.test(title)) return false
      return ART_TITLE_RE.test(title) || mentions(description, ART_DESC_RE) >= 2
    }
  },
  {
    slug: "photography",
    name: "Photography",
    scope: "all",
    description:
      "Modules about photography, from camera craft to documentary and experimental practice.",
    cardName: "Photography modules",
    aliases: ["photography", "photograph", "photographer", "photo", "photos"],
    // Reviewed: a negotiation course that mentions photography in passing.
    exclude: ["AB5601"],
    matches: (_code, title, description) =>
      PHOTOGRAPHY_RE.test(title) || mentions(description, PHOTOGRAPHY_RE) >= 2
  },
  {
    slug: "data-science",
    name: "Data science and statistics",
    scope: "all",
    description: "Modules about data science, statistics and analytics.",
    cardName: "Data science modules",
    aliases: [
      "data science",
      "statistics",
      "statistic",
      "stats",
      "statistical",
      "data analytics",
      "analytics",
      "data mining",
      "big data"
    ],
    // Reviewed: Statistical Mechanics is physics, and the digital accounting
    // course teaches office tools rather than data science.
    exclude: ["AC1105"],
    matches: (_code, title, description) => {
      const value = text(title, description)
      if (DATA_SCIENCE_NEGATIVE_RE.test(value)) return false
      return (
        DATA_SCIENCE_TITLE_RE.test(title) ||
        mentions(description, DATA_SCIENCE_DESC_RE) >= 3
      )
    }
  },
  {
    slug: "cybersecurity",
    name: "Cybersecurity",
    scope: "all",
    description:
      "Modules about cybersecurity, including network, software and systems security.",
    cardName: "Cybersecurity modules",
    aliases: [
      "cybersecurity",
      "cyber security",
      "cyber",
      "security",
      "information security",
      "network security",
      "computer security",
      "ethical hacking"
    ],
    // Reviewed: public policy courses about security studies and cross-strait
    // relations use "security" in the political sense.
    exclude: ["HA3080", "HA3091"],
    matches: (_code, title, description) => {
      const value = text(title, description)
      if (CYBERSECURITY_NEGATIVE_RE.test(value)) return false
      return (
        CYBERSECURITY_TITLE_RE.test(title) ||
        mentions(description, CYBERSECURITY_DESC_RE) >= 2
      )
    }
  },
  {
    slug: "robotics",
    name: "Robotics and mechatronics",
    scope: "all",
    description:
      "Modules about robotics and mechatronics, including robot mechanics and autonomous systems.",
    cardName: "Robotics modules",
    aliases: [
      "robotics",
      "robot",
      "robots",
      "mechatronics",
      "drone",
      "drones",
      "autonomous systems"
    ],
    // Reviewed: an organisational behaviour course that discusses social
    // robots as one example is not a robotics module.
    exclude: ["AB1601"],
    matches: (_code, title, description) => {
      const value = text(title, description)
      if (ROBOTICS_NEGATIVE_RE.test(value)) return false
      return ROBOTICS_RE.test(title) || mentions(description, ROBOTICS_RE) >= 2
    }
  },
  {
    slug: "philosophy",
    name: "Philosophy and ethics",
    scope: "all",
    description:
      "Modules about philosophy and ethics, from political philosophy to applied ethics.",
    cardName: "Philosophy modules",
    aliases: [
      "philosophy",
      "ethics",
      "ethical",
      "morality",
      "moral philosophy",
      "political philosophy"
    ],
    // Reviewed: the social entrepreneurship course teaches business ethics
    // as a foundation, not as its subject.
    exclude: ["AB0603"],
    matches: (_code, title, description) =>
      PHILOSOPHY_RE.test(title) || mentions(description, PHILOSOPHY_RE) >= 3
  },
  {
    slug: "entrepreneurship",
    name: "Entrepreneurship",
    scope: "all",
    description:
      "Modules about entrepreneurship, start-ups and new venture creation.",
    cardName: "Entrepreneurship modules",
    aliases: [
      "entrepreneurship",
      "entrepreneur",
      "startup",
      "startups",
      "start-up",
      "start-ups",
      "venture capital",
      "new venture"
    ],
    matches: (_code, title, description) =>
      ENTREPRENEURSHIP_TITLE_RE.test(title) ||
      mentions(description, ENTREPRENEURSHIP_DESC_RE) >= 3
  }
]

export function getTopic(slug: string): ModuleTopic | undefined {
  return MODULE_TOPICS.find((topic) => topic.slug === slug)
}

/**
 * Applies a topic's manual include and exclude lists around its keyword rule.
 * Exclude wins when a code appears in both.
 */
export function matchesTopic(
  topic: ModuleTopic,
  code: string,
  title: string,
  description: string
): boolean {
  if (topic.exclude?.includes(code)) return false
  if (topic.include?.includes(code)) return true
  return topic.matches(code, title, description)
}
