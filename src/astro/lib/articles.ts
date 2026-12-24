import { getCollection, type CollectionEntry } from "astro:content"

import { siteConfig } from "@/config/site"
import { articleImageUrl } from "@/lib/og/article-image"
import {
  getHeadings,
  getReadingTime,
  slugifyCategory
} from "@/lib/server/articles"

export type { ArticleHeading } from "@/lib/server/articles"
export { slugifyCategory }

export interface Article {
  slug: string
  title: string
  shortTitle?: string
  description: string
  summary: string
  date: string
  updated?: string
  author: string
  category: string
  tags: string[]
  /** Slugs picked by hand for "More articles", most relevant first. */
  related: string[]
  thumbnail: string
  thumbnailAlt: string
  url: string
  content: string
  headings: { id: string; depth: number; text: string }[]
  readingTime: string
  entry: CollectionEntry<"articles">
}

const toArticle = (entry: CollectionEntry<"articles">): Article => {
  const { data, body = "", id } = entry
  return {
    slug: id,
    title: data.title,
    shortTitle: data.shortTitle,
    description: data.description,
    summary: data.summary,
    date: data.date,
    updated: data.updated,
    author: data.author,
    category: data.category,
    tags: data.tags,
    related: data.related,
    thumbnail: data.thumbnail,
    thumbnailAlt: data.thumbnailAlt || data.title,
    url: `${siteConfig.url}/articles/${id}`,
    content: body,
    headings: getHeadings(body),
    readingTime: getReadingTime(body),
    entry
  }
}

const loadArticles = async (): Promise<Article[]> => {
  const entries = await getCollection("articles")
  return entries
    .map(toArticle)
    .sort((a: Article, b: Article) => Date.parse(b.date) - Date.parse(a.date))
}

// Articles cannot change during a build or within a deployed isolate, and
// deriving headings and reading time for every article cost ~8 ms on each of
// the thousands of module pages that link a guide. Dev reloads content
// between requests, so it is not cached there. Callers get their own array.
let articlesCache: Promise<Article[]> | undefined
export const getAllArticles = async (): Promise<Article[]> => {
  if (import.meta.env.DEV) return loadArticles()
  articlesCache ??= loadArticles()
  return (await articlesCache).slice()
}

export const getArticleBySlug = async (slug: string) => {
  const articles = await getAllArticles()
  return articles.find((article) => article.slug === slug)
}

export const getCategoriesFromArticles = (articles: readonly Article[]) => {
  return Array.from(new Set(articles.map((article) => article.category))).sort(
    (a, b) => a.localeCompare(b)
  )
}

export const getArticleCategories = async () =>
  getCategoriesFromArticles(await getAllArticles())

export const getArticlesByCategory = async (categorySlug: string) => {
  const articles = await getAllArticles()
  return articles.filter(
    (article) => slugifyCategory(article.category) === categorySlug
  )
}

/** The article's share image: its own card, unless its frontmatter names one. */
export const getArticleImageUrl = (article: Article) => {
  const src = article.thumbnail || articleImageUrl(article)
  return src.startsWith("http")
    ? src
    : `${siteConfig.url}${src.startsWith("/") ? src : `/${src}`}`
}
