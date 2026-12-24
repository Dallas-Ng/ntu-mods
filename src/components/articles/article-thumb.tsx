import "@/styles/article-thumb.css"

import {
  drawArticleThumb,
  THUMB_HEIGHT,
  THUMB_WIDTH
} from "@/lib/article-thumb"

interface Props {
  article: {
    slug: string
    category: string
  }
}

/** Decorative: the title is always beside it, so it is hidden from readers. */
export function ArticleThumb({ article }: Props) {
  // Set as a string so the articles list hydrates one node per thumbnail
  // instead of about twenty. The markup holds no text from the article.
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${THUMB_WIDTH} ${THUMB_HEIGHT}`}
      className="article-thumb"
      dangerouslySetInnerHTML={{ __html: drawArticleThumb(article) }}
    />
  )
}
