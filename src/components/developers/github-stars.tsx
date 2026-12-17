"use client"

import { useEffect, useState } from "react"
import { Star } from "lucide-react"

import { formatCount } from "@/lib/format"
import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { GitHubIcon } from "@/components/brand-icons"

/** "https://github.com/owner/name" -> "owner/name", as the API path wants it. */
export const repoPath = (repoUrl: string) =>
  new URL(repoUrl).pathname.replace(/^\/+|\/+$/g, "")

/** Pick the star count out of a GitHub repository payload, if it has one. */
export const readStarCount = (repo: unknown) => {
  const count = (repo as { stargazers_count?: unknown } | null | undefined)
    ?.stargazers_count
  return typeof count === "number" ? count : undefined
}

const COUNT_DURATION_MS = 450
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3

/**
 * The GitHub star button on /developers/github. Reserves the count slot while
 * GitHub answers so the button does not jump, counts smoothly up to the live
 * number, and falls back to a plain link if the request is blocked.
 */
export default function GithubStars({ repoUrl }: { repoUrl: string }) {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
  const [stars, setStars] = useState<number>()
  const [displayed, setDisplayed] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    fetch(`https://api.github.com/repos/${repoPath(repoUrl)}`, {
      signal: controller.signal,
      headers: { Accept: "application/vnd.github+json" }
    })
      .then((response) =>
        response.ok ? response.json() : Promise.reject(response.status)
      )
      .then((repo) => {
        const count = readStarCount(repo)
        if (count === undefined) {
          setStatus("error")
          return
        }
        setStars(count)
        setStatus("ready")
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("error")
      })

    return () => controller.abort()
  }, [repoUrl])

  useEffect(() => {
    if (stars === undefined) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduce || stars === 0) {
      setDisplayed(stars)
      return
    }

    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / COUNT_DURATION_MS)
      setDisplayed(Math.round(stars * easeOutCubic(progress)))
      if (progress < 1) {
        frame = window.requestAnimationFrame(tick)
      }
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [stars])

  const showCountSlot = status !== "error"

  return (
    <div>
      <a
        href={repoUrl}
        aria-label="View NTUMods on GitHub and give it a star"
        className={cn(
          buttonVariants(),
          "dark:bg-foreground dark:text-background dark:hover:bg-foreground/90 inline-flex items-center gap-2.5"
        )}>
        <span className="inline-flex items-center gap-2">
          <GitHubIcon className="size-4 shrink-0" />
          <span className="leading-none">Star on GitHub</span>
        </span>
        {showCountSlot && (
          <>
            <span
              aria-hidden="true"
              className="h-4 w-px shrink-0 bg-current opacity-20"
            />
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Star
                aria-hidden="true"
                className={cn(
                  "size-4 shrink-0 transition-opacity duration-200 motion-reduce:transition-none",
                  status === "ready" ? "fill-current opacity-100" : "opacity-60"
                )}
              />
              {status === "ready" && stars !== undefined ? (
                <span className="inline-grid place-items-center leading-none">
                  <span
                    aria-hidden="true"
                    className="invisible col-start-1 row-start-1">
                    {formatCount(stars)}
                  </span>
                  <span className="col-start-1 row-start-1">
                    {formatCount(displayed)}
                  </span>
                </span>
              ) : (
                <Skeleton className="inline-block rounded-sm leading-none">
                  <span className="invisible">0</span>
                </Skeleton>
              )}
            </span>
          </>
        )}
      </a>
    </div>
  )
}
