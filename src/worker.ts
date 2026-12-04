import astro from "@astrojs/cloudflare/entrypoints/server"

import { runVacancySweep } from "@/lib/server/vacancy/sweep"

/**
 * The Worker entry (`main` in wrangler.jsonc). Astro's adapter handles every
 * request; this file only adds the cron trigger, which runs one slice of the
 * vacancy sweep a minute (docs/vacancies.md).
 */

interface ScheduledController {
  scheduledTime: number
  cron: string
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void
}

export default {
  fetch: astro.fetch,

  async scheduled(
    controller: ScheduledController,
    env: WorkerEnv,
    ctx: ExecutionContext
  ) {
    if (env.VACANCY_SWEEP_DISABLED || !env.DB) return
    ctx.waitUntil(
      runVacancySweep({ db: env.DB }, controller.scheduledTime).then(
        (result) => console.log(JSON.stringify({ vacancySweep: result })),
        (error) =>
          console.error(
            JSON.stringify({ vacancySweep: "error", error: String(error) })
          )
      )
    )
  }
}
