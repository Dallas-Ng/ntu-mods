/**
 * Short, student-friendly explanations for technical terms in the developer
 * docs. Each label names the term, and each tip gives a plain-English gloss
 * without jargon or lecture.
 */
export const DEV_GLOSSARY = {
  api: {
    label: "API",
    tip: "The set of addresses a service offers so other programs can read its data. Each address returns a structured response you can use in your own project."
  },
  json: {
    label: "JSON",
    tip: "A text format for structured data, built from keys, values, lists and plain numbers or strings. NTUMods responses are returned as JSON."
  },
  cors: {
    label: "CORS",
    tip: "The browser rule that decides whether a page on one site can read a response from another. NTUMods allows browser requests from any site."
  },
  http: {
    label: "HTTP",
    tip: "The protocol a browser or program uses to ask a server for a resource and receive a reply. Each request has a method such as GET or POST and a status code."
  },
  cdn: {
    label: "CDN",
    tip: "A network of servers spread across regions that keeps copies of files closer to visitors. A CDN can answer a request without the main server doing the work."
  },
  cache: {
    label: "cache",
    tip: "A saved copy of a response held so the next request can be answered without asking the main server again. Copies expire after a set time or when new data is published."
  },
  swr: {
    label: "SWR",
    tip: "Stale-while-revalidate, a caching rule that serves a saved copy while a fresh one is fetched in the background. The visitor gets a fast reply and the next request gets the updated copy."
  },
  "rate-limit": {
    label: "rate limit",
    tip: "A cap on how many requests one person or program can make in a set time. Going over it returns a status code asking you to wait before trying again."
  },
  openapi: {
    label: "OpenAPI",
    tip: "A standard machine-readable description of an API's endpoints, inputs and responses. Tools can read it to generate clients or documentation."
  },
  mcp: {
    label: "MCP",
    tip: "Model Context Protocol, an open standard that lets an AI assistant call tools offered by another service. The NTUMods MCP server exposes course details, class indexes, exam dates and live vacancies to supported assistants."
  },
  webmcp: {
    label: "WebMCP",
    tip: "A browser proposal that lets a web page offer tools directly to an AI assistant. It runs in the visitor's browser and can work with data saved on their device."
  },
  "json-rpc": {
    label: "JSON-RPC",
    tip: "A simple message format where a request names a method and its parameters, and the reply carries either a result or an error. MCP uses JSON-RPC for messages between the assistant and the server."
  },
  endpoint: {
    label: "endpoint",
    tip: "One address in an API that does a specific job, such as returning a module or listing vacancies. You send a request to the address and receive a response."
  },
  "query-param": {
    label: "query parameter",
    tip: "A key and value added after a question mark in a URL, used to filter or adjust a request. For example, ?limit=10 asks for ten items."
  },
  fork: {
    label: "fork",
    tip: "Your own copy of someone else's repository on GitHub. You can change your copy freely and later ask the original project to accept your changes."
  },
  branch: {
    label: "branch",
    tip: "A separate line of work inside a repository, so a change can be built without altering the main copy. You merge a branch when its work is ready."
  },
  pr: {
    label: "pull request",
    tip: "A request on GitHub to merge changes from one branch into another. Other people can review the changes, leave comments and approve them before they are merged."
  },
  commit: {
    label: "commit",
    tip: "A saved snapshot of changes in a repository, with a message describing what changed. Each commit has a short identifier you can share."
  },
  repo: {
    label: "repository",
    tip: "A project folder tracked by Git, including its files and full history of commits. GitHub hosts repositories and adds issues, pull requests and discussions."
  },
  markdown: {
    label: "Markdown",
    tip: "A plain text way to write formatted documents using symbols such as # for headings and * for lists. Many pages on this site are also generated as Markdown for tools and assistants."
  },
  "robots-txt": {
    label: "robots.txt",
    tip: "A file at the root of a site that tells crawlers which pages they may visit. Search engines read it before indexing a site."
  },
  "llms-txt": {
    label: "llms.txt",
    tip: "A Markdown file at a site's root that gives AI assistants a short guide to useful pages and data. It is a convention rather than a fixed standard."
  },
  "status-code": {
    label: "status code",
    tip: "A three-digit number in an HTTP response that says how the request went. Codes starting with 2 mean success, 4 mean a problem with the request and 5 mean a server error."
  },
  au: {
    label: "AU",
    tip: "Academic Units, the value NTU uses for the weight of a course. A typical module is 3 AU or 4 AU."
  },
  index: {
    label: "index",
    tip: "A five-digit registration group for an NTU module that bundles its lecture, tutorial and laboratory times together. Students register by index number to build a clash-free timetable."
  },
  bde: {
    label: "BDE",
    tip: "Broadening and Deepening Elective, a category of NTU courses students take outside their main programme. The BDE hub lists modules that count towards this requirement."
  },
  "semester-code": {
    label: "semester code",
    tip: "A short code NTU uses for an academic term, made from the academic year and the semester number or term letter. Special terms use a letter in place of the semester number."
  },
  curl: {
    label: "curl",
    tip: "A command-line tool for sending HTTP requests and printing the response. It is handy for testing an API from a terminal."
  },
  fetch: {
    label: "fetch",
    tip: "The built-in browser and JavaScript function for making HTTP requests. It returns a promise that resolves to a response."
  }
} as const satisfies Record<string, { label: string; tip: string }>

export type TermId = keyof typeof DEV_GLOSSARY
