import { siteConfig } from "@/config/site"
import { drawArticleThumb } from "@/lib/article-thumb"
import { pageCardName } from "@/lib/og/image-url"
import { hashCode } from "@/lib/vacancy/schedule"

/**
 * Raise this when the design in scripts/og/article-cards.ts or a colour in
 * article-thumb.css changes, so apps fetch the cards again.
 */
const ARTICLE_CARD_DESIGN = 1

/** What an article's card shows, along with its thumbnail. */
export interface CardArticle {
  slug: string
  title: string
  shortTitle?: string
  category: string
  readingTime: string
}

/** "NTU Grading System: Grade Scale, CGPA" -> "NTU Grading System". */
export const cardTitle = ({ title, shortTitle }: CardArticle) =>
  shortTitle || title.split(": ")[0]

/** The /articles card shows this many of the newest articles. */
export const ARTICLES_CARD_COUNT = 6
export const ARTICLES_IMAGE_ALT = "The newest NTUMods guides for NTU students"

const url = (path: string, shown: unknown) =>
  `${siteConfig.url}/og/${pageCardName(path)}.png?v=${hashCode(
    JSON.stringify([ARTICLE_CARD_DESIGN, shown])
  ).toString(36)}`

/**
 * An article's card, drawn on every build by scripts/og/generate.mts. `v`
 * changes with what the card shows, not with each data update.
 */
export const articleImageUrl = (article: CardArticle) =>
  url(`/articles/${article.slug}`, [
    cardTitle(article),
    article.category,
    article.readingTime,
    drawArticleThumb(article)
  ])

/** The /articles card, which the category pages share. Newest article first. */
export const articlesImageUrl = (articles: CardArticle[]) =>
  url("/articles", [
    articles.length,
    articles
      .slice(0, ARTICLES_CARD_COUNT)
      .map((article) => [cardTitle(article), drawArticleThumb(article)])
  ])
