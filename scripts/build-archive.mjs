// Builds the historical offering archive worker: dist/archive holds every
// /mods/CODE/YEAR/SEM offering page as HTML and Markdown, plus the shared
// _astro assets and _headers rules, without the 4,400 /mods/CODE pages.
import { spawn } from "node:child_process"
import { existsSync, rmSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
const bin = (name) =>
  path.join(
    ROOT,
    "node_modules",
    ".bin",
    process.platform === "win32" ? `${name}.cmd` : name
  )
const TSX = bin("tsx")
const ASTRO = bin("astro")

function run(name, command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, stdio: "inherit", env })
    child.on("error", (error) =>
      reject(new Error(`${name} failed: ${error.message}`))
    )
    child.on("exit", (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`${name} exited with ${code ?? signal}`))
    })
  })
}

function runAll(label, steps) {
  return new Promise((resolve, reject) => {
    let done = 0
    let failed = false
    const children = []

    const fail = (error) => {
      if (failed) return
      failed = true
      for (const child of children) {
        if (child.exitCode === null && child.signalCode === null) child.kill()
      }
      reject(error)
    }

    for (const [name, command, args] of steps) {
      const child = spawn(command, args, { cwd: ROOT, stdio: "inherit" })
      children.push(child)
      child.on("error", (err) =>
        fail(new Error(`${label}: ${name} failed: ${err.message}`))
      )
      child.on("exit", (code, signal) => {
        if (code === 0) {
          done += 1
          if (done === steps.length) resolve()
        } else {
          fail(new Error(`${label}: ${name} exited with ${code ?? signal}`))
        }
      })
    }
  })
}

async function main() {
  const hasWarmShell =
    existsSync(path.join(ROOT, "dist", "offering-shell.html")) &&
    existsSync(path.join(ROOT, "dist", "client", "_astro"))
  if (!hasWarmShell) {
    await run("static data", TSX, ["scripts/build-static-data.mts"])
    await run("astro build", ASTRO, ["build", "--silent"], {
      ...process.env,
      ASTRO_REACT_SSR_CACHE: "1",
      PRERENDER_ARCHIVE_SHELL_ONLY: "1"
    })
    await runAll("post-build", [
      ["sourcemaps", process.execPath, ["scripts/upload-sourcemaps.mjs"]],
      ["sitemap", TSX, ["scripts/build-sitemap.mts"]]
    ])
  }
  await run("offering pages", TSX, [
    "scripts/build-offering-pages.mjs",
    "--scope",
    "all",
    "--out",
    "dist/archive"
  ])
  if (!hasWarmShell) {
    // Prevent a shell-only Astro build from being deployed as the main worker.
    rmSync(path.join(ROOT, "dist", "server"), { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
