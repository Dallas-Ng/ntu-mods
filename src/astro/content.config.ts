import { fileURLToPath } from "node:url"
import { defineCollection } from "astro:content"
import { z } from "astro/zod"
import { glob } from "astro/loaders"

const articles = defineCollection({
  loader: glob({
    pattern: ["*.md", "!_*.md"],
    base: fileURLToPath(new URL("../../content/articles", import.meta.url))
  }),
  schema: z.object({
    title: z.string(),
    /** The share image's title, when the one before the colon is too long. */
    shortTitle: z.string().max(26).optional(),
    description: z.string().default("Read the latest NTUMods article."),
    /** The line on article cards. `description` is for search results. */
    summary: z.string().max(90),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    updated: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    author: z.string().default("NTUMods"),
    category: z.string().default("General"),
    tags: z
      .union([z.array(z.string()), z.string()])
      .optional()
      .transform((value) => {
        if (!value) return []
        if (Array.isArray(value)) return value
        return value
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
      }),
    /**
     * Slugs of hand-picked related articles for "More articles", most relevant
     * first. Tag and category matches fill any remaining places.
     */
    related: z.array(z.string()).optional().default([]),
    thumbnail: z.string().optional().default(""),
    thumbnailAlt: z.string().optional()
  })
})

export const collections = { articles }
