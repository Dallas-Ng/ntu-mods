import { execSync } from "node:child_process"
import { readFile, writeFile } from "node:fs/promises"
import { availableParallelism } from "node:os"
import { fileURLToPath } from "node:url"
import cloudflare from "@astrojs/cloudflare"
import { satteri } from "@astrojs/markdown-satteri"
import react from "@astrojs/react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig, fontProviders, sessionDrivers } from "astro/config"

import { hashDir } from "./scripts/hash-dir.mjs"

import { fontVariants } from "./src/config/fonts.mjs"
import hastDroppedModuleLinks from "./src/lib/hast-dropped-module-links.mjs"
import hastFigure from "./src/lib/hast-figure.mjs"

// Vite serves pre-bundled deps with a one-year `immutable` cache header. After
// the dep cache is wiped the `?v=` hashes change, and the browser keeps old
// chunks next to new ones: two copies of React, "Invalid hook call". Dev only:
// make the browser revalidate them instead.
const revalidateDevDeps = () => ({
  name: "revalidate-dev-deps",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url?.includes("/.vite-cache/deps/")) {
        const set = res.setHeader.bind(res)
        res.setHeader = (name, value) =>
          set(name, name.toLowerCase() === "cache-control" ? "no-cache" : value)
      }
      next()
    })
  }
})

// `import.meta.env.PRERENDERING` is true only while `astro build` prerenders
// pages, in the Vite environment that runs them in plain Node
// (`prerenderEnvironment: "node"` below). Build-only code behind it, such as
// the critical-CSS split in src/astro/middleware.ts, is dropped from the
// Worker bundle and never runs in dev.
const prerenderingFlag = () => ({
  name: "prerendering-flag",
  configEnvironment(name, _config, { command }) {
    return {
      define: {
        "import.meta.env.PRERENDERING": JSON.stringify(
          name === "prerender" && command === "build"
        )
      }
    }
  }
})

// Claude Code worktrees (.claude/worktrees/*) symlink node_modules back to the
// main checkout instead of a duplicate install — Vite's dev server otherwise
// refuses to serve files outside its project root, which the symlink target
// resolves to. Widening fs.allow to every worktree root (main included) fixes
// dev in any of them without hardcoding a path.
const WORKTREE_ROOTS = (() => {
  try {
    return execSync("git worktree list")
      .toString()
      .trim()
      .split("\n")
      .map((line) => line.split(" ")[0])
  } catch {
    return []
  }
})()

// Prerender worker count: override with ASTRO_PRERENDER_WORKERS (positive int)
// to tune saturation on a specific machine, otherwise use every core.
const PRERENDER_WORKERS = (() => {
  const raw = process.env.ASTRO_PRERENDER_WORKERS?.trim()
  if (raw && /^\d+$/.test(raw)) {
    const n = Number(raw)
    if (n > 0) return n
  }
  return availableParallelism()
})()

// Distinguish Cloudflare CI builds from local builds.
const BUILD_ENV =
  process.env.WORKERS_CI === "1" || process.env.CF_PAGES === "1"
    ? "ci"
    : "local"

// Hash of the JSON the browser downloads (`pnpm data` writes it before every
// build and dev start). Baked into the bundle and sent on every /data/api
// response as X-Data-Version (dataVersionHeader below). src/lib/data-cache.ts
// skips its background re-check for a stored copy whose own header matches the
// page's hash. Empty (re-check as before) when the folder is missing.
const DATA_VERSION = await hashDir(
  fileURLToPath(new URL("./public/data/api", import.meta.url)),
  // Reshuffled on every build, so it would change the hash with no new data.
  ["random-samples.json"]
).catch(() => "")

// Tags each data file with the version it belongs to, so the browser trusts a
// copy only when the data itself (not just the page) is this build's. Old
// tabs, archive pages and edge copies from before a deploy carry another
// version and keep the 10-minute re-check.
const dataVersionHeader = () => ({
  name: "data-version-header",
  hooks: {
    "astro:build:done": async ({ dir }) => {
      if (!DATA_VERSION) return
      const file = new URL("_headers", dir)
      const headers = await readFile(file, "utf8").catch(() => null)
      // Into the existing /data/api/* block: a second block for the same path
      // replaces the first, dropping its Cache-Control, CORS and noindex.
      const rule = /^\/data\/api\/\*[ \t]*$/m
      if (headers === null || !rule.test(headers)) {
        // Without the tag every copy keeps the 10-minute re-check: slower,
        // never stale, so warn rather than fail the build.
        console.warn("[data-version-header] no /data/api/* rule in _headers")
        return
      }
      await writeFile(
        file,
        headers.replace(
          rule,
          (line) => `${line}\n  X-Data-Version: ${DATA_VERSION}`
        )
      )
    }
  }
})

// `client:interaction` (src/astro/lib/interaction-directive.ts) hydrates an
// island on its first pointerdown, focusin, keydown or touchstart instead of
// when it scrolls into view. Used by the feedback form at the bottom of every
// page, so its ~37 kB gzip is never downloaded unless someone uses it.
// `client:scroll` (src/astro/lib/scroll-directive.ts) waits for the first scroll.
const clientDirectives = () => ({
  name: "client-directives",
  hooks: {
    "astro:config:setup": ({ addClientDirective }) => {
      addClientDirective({
        name: "interaction",
        entrypoint: fileURLToPath(
          new URL("./src/astro/lib/interaction-directive.ts", import.meta.url)
        )
      })
      addClientDirective({
        name: "scroll",
        entrypoint: fileURLToPath(
          new URL("./src/astro/lib/scroll-directive.ts", import.meta.url)
        )
      })
    }
  }
})

export default defineConfig({
  srcDir: "./src/astro",
  output: "server",
  // Cloudflare Workers have no runtime filesystem, so every route must be
  // prerender = true except /api/feedback and /ingest/* (fetch()/posthog-node
  // only, no fs). prerenderEnvironment: "node" keeps *build-time* static
  // generation running in plain Node (where all the fs-based data readers in
  // src/lib/server/*.ts still work) instead of Cloudflare's workerd runtime,
  // which has no fs at all — even at build time, by default.
  //
  // remoteBindings: false keeps `astro dev` off wrangler's remote proxy
  // session. wrangler.jsonc marks the D1 binding remote:true, but that session
  // is a preview-hostname worker, which Cloudflare Access (enabled on Preview
  // URLs) bounces in a redirect loop: "Too many redirects. http://d1/query".
  // Dev reads a local D1 instead; `pnpm dev` seeds it on first run
  // (scripts/db/ensure-local.mjs).
  adapter: cloudflare({
    imageService: "passthrough",
    prerenderEnvironment: "node",
    remoteBindings: false
  }),
  // Nothing in this app calls Astro.session — without an explicit driver,
  // the Cloudflare adapter auto-provisions a "SESSION" KV binding with no
  // id, which Cloudflare deploys reject once that dashboard-linked
  // namespace is gone (deploy error 10210). memory() satisfies the
  // adapter's session requirement without needing any KV namespace at all.
  session: { driver: sessionDrivers.memory() },
  integrations: [react(), clientDirectives(), dataVersionHeader()],
  // Replaces next/font's Inter. Same deal: self-hosted, so there's no
  // render-blocking request to fonts.googleapis.com and no third-party origin in
  // the critical path. Wired to Tailwind's --font-sans in src/styles/globals.css.
  //
  // Each family is two files: a small core that the layouts preload, and an
  // extended one behind unicode-range that only downloads when a page needs one
  // of its characters. Both are the same family and the same weights, so Astro's
  // generated fallback faces and `display` are unchanged. The files are made by
  // scripts/fonts/subset-fonts.py; don't edit them by hand.
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Inter",
      cssVariable: "--font-inter",
      options: { variants: fontVariants("inter", [400, 500, 600, 700]) },
      fallbacks: ["ui-sans-serif", "system-ui", "sans-serif"]
    }
  ],
  // Article images get a <figure>/<figcaption> and a dark-mode twin
  // (src/lib/hast-figure.mjs), and links to modules missing from the data
  // become plain text (src/lib/hast-dropped-module-links.mjs). Sätteri is
  // Astro's default Markdown processor; it is named here only to attach the
  // plugins.
  markdown: {
    processor: satteri({
      hastPlugins: [hastDroppedModuleLinks, hastFigure]
    })
  },
  // Astro's built-in prefetch is off: its <link rel="prefetch"> requests get a
  // 503 from Cloudflare. src/astro/lib/hover-prefetch.ts does it with fetch().
  prefetch: false,
  // Prerender on every core. ~34,000 module pages make the build CPU-bound,
  // and the main thread only hands out pages, so it gets no core of its own
  // (Astro's default is one fewer).
  experimental: {
    parallelPrerender: { workers: PRERENDER_WORKERS }
  },
  // "ignore", not "never": with "never" Astro 308-redirects every request that
  // ends in "/", including PostHog's POSTs to /ingest/e/, so each analytics
  // event cost two Worker invocations. src/astro/middleware.ts now redirects
  // trailing slashes itself and leaves /ingest alone.
  trailingSlash: "ignore",
  // "file" emits /faq.html, not /faq/index.html. Cloudflare's asset server
  // serves a directory-style build at /faq/ and 307s /faq to it — so with the
  // default format every canonical, sitemap and internal URL (all slashless)
  // would cost a redirect hop before rendering. "file" serves them directly.
  build: {
    format: "file",
    inlineStylesheets: "always",
    concurrency: 4
  },
  // 301, not Astro's shorthand default of 302 — these were `permanent: true`
  // redirects under Next, and demoting them would drop the accumulated link
  // equity on /stars in particular.
  redirects: {
    "/stars": { status: 301, destination: "/timetable" },
    "/mod": { status: 301, destination: "/mods" },
    "/help": { status: 301, destination: "/faq" },
    "/fgo": { status: 301, destination: "/tools/fgo-optimiser" },
    "/settings": { status: 301, destination: "/feedback" },
    // Browsers keep the #anchor, so links to one data update still land on it.
    "/changelog/data": { status: 301, destination: "/changelog" },
    // The MCP and WebMCP guides became the developer docs.
    "/articles/ntu-mods-mcp-server-guide": {
      status: 301,
      destination: "/developers/mcp"
    },
    "/articles/ntu-ai-agents-webmcp-guide": {
      status: 301,
      destination: "/developers/webmcp"
    },
    "/developers/webmcp/examples": {
      status: 301,
      destination: "/developers/webmcp#what-you-can-ask"
    },
    // Deleted articles go to the article that now covers them, else /articles.
    "/articles/ntu-cgpa-planner-guide": {
      status: 301,
      destination: "/articles/ntu-honours-classification-cgpa-guide"
    }
  },
  vite: {
    // Worktrees symlink the main checkout's node_modules, so the default
    // node_modules/.vite is one cache shared by every running dev server. One
    // re-optimizing deletes files another still points at ("file does not
    // exist ... deps_ssr"). Keep the cache inside each worktree instead.
    cacheDir: fileURLToPath(new URL("./.vite-cache", import.meta.url)),
    server: { fs: { allow: [".", ...WORKTREE_ROOTS] } },
    envPrefix: ["PUBLIC_"],
    // Lightning CSS minifies every environment's CSS (cssMinify: true), but
    // `build.cssTarget` is resolved per environment: client/prerender get
    // "esnext" while the SSR env gets a Node-era target (es2024). Two different
    // target sets mean two different minifications of globals.css, and Astro
    // dedupes inlined <style> sheets by exact string equality
    // (astro/dist/core/build/plugins/plugin-css.js:388-396), so every page
    // inlined BOTH copies. Pin one target so the copies stay byte-identical.
    build: {
      cssTarget: ["chrome111", "edge111", "firefox114", "safari16.4", "ios16.4"]
    },
    define: {
      "import.meta.env.PUBLIC_BUILD_ENV": JSON.stringify(BUILD_ENV),
      "import.meta.env.PUBLIC_DATA_VERSION": JSON.stringify(DATA_VERSION)
    },
    plugins: [tailwindcss(), revalidateDevDeps(), prerenderingFlag()],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url))
      }
    },
    // client:only islands are hydrated via Astro's own runtime import calls,
    // which esbuild's dependency scanner can't see statically. Without this,
    // vite discovers these deps lazily on first mount and re-optimizes mid-
    // session — the reload can leave two live React module instances in the
    // page (mismatched hook contexts -> "Invalid hook call").
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "posthog-js",
        "class-variance-authority",
        "cmdk",
        "lucide-react",
        "pdfjs-dist",
        "radix-ui",
        "shiki/core",
        "shiki/engine/javascript",
        "shiki/themes/github-light.mjs",
        "shiki/themes/github-dark.mjs",
        "shiki/langs/shellscript.mjs",
        "shiki/langs/javascript.mjs",
        "shiki/langs/json.mjs",
        "shiki/langs/markdown.mjs",
        "shiki/langs/toml.mjs",
        "sonner",
        "tailwind-merge",
        "vaul",
        "zustand",
        "zustand/middleware"
      ]
    },
    // Source maps for the browser bundles only when PostHog upload credentials
    // are present, so PR/local builds do not spend time generating maps that
    // scripts/upload-sourcemaps.mjs immediately deletes. "hidden" leaves out
    // the sourceMappingURL comment so maps are never served from ntumods.com.
    environments: {
      client: {
        build: {
          sourcemap:
            process.env.POSTHOG_CLI_API_KEY &&
            process.env.POSTHOG_CLI_PROJECT_ID
              ? "hidden"
              : false
        }
      }
    }
  }
})
