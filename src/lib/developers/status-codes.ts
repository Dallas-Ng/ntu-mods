import { MAX_BODY_KB } from "@/lib/mcp/limits"

/**
 * The status codes on /developers/status, with what each means in full. The
 * page's social card shows the ones with a `short` meaning.
 */
export const STATUS_CODES: {
  code: string
  meaning: string
  short?: string
}[] = [
  { code: "200", short: "Success", meaning: "Success." },
  {
    code: "308",
    short: "Follow the new address",
    meaning:
      "The module URL was not canonical. Follow the `Location` header, or send an uppercase code and no query string."
  },
  {
    code: "400",
    short: "The request is not valid",
    meaning:
      "Invalid request parameter: a bad module code (must be 2 to 12 letters and digits), or an invalid query parameter on `/api/programme-au`."
  },
  {
    code: "404",
    short: "No such module or file",
    meaning:
      "No such module, programme id or semester file. The error body names what was missing."
  },
  {
    code: "429",
    short: "Too many: wait a little",
    meaning:
      "Too many requests. Wait the number of seconds in `Retry-After`, then try again."
  },
  {
    code: "503",
    short: "Unavailable for now",
    meaning:
      "The service is temporarily unavailable or switched off. Wait the seconds in `Retry-After`, and do not retry in a tight loop."
  },
  {
    code: "403, 405, 413, 415",
    meaning: `MCP only: a browser on another site, a method other than POST, a body over ${MAX_BODY_KB} KB, or a body that is not JSON.`
  }
]
