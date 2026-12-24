// Post-build work, split into two parallel stages: the sitemap must exist
// before the offering pages and Markdown can read it, while sourcemap upload is
// independent. Runs the local tsx binary directly to avoid npx overhead.
import { spawn } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
const TSX = path.join(
  ROOT,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "tsx.cmd" : "tsx"
)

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
  await runAll("stage 1", [
    ["sourcemaps", process.execPath, ["scripts/upload-sourcemaps.mjs"]],
    ["sitemap", TSX, ["scripts/build-sitemap.mts"]]
  ])
  await runAll("stage 2", [
    ["offering pages", TSX, ["scripts/build-offering-pages.mjs"]],
    ["markdown", TSX, ["scripts/build-markdown.mjs"]],
    [
      "social cards",
      TSX,
      [
        "scripts/og/generate.mts",
        "--pages",
        "--fallback",
        "--out",
        "dist/client/og"
      ]
    ]
  ])
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
