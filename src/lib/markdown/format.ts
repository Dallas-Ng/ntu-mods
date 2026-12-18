type Cell = string | number | null | undefined

export function escapeMarkdown(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/[\\`*_{}[\]|]/g, "\\$&")
}

// Table cells are prose that may already use inline code spans. Keep those
// backticks so Markdown renders code instead of literal \` escapes, but still
// escape table-breaking pipes and ordinary Markdown punctuation around it.
function escapeTableCell(value: string) {
  let escaped = ""
  let index = 0
  while (index < value.length) {
    const tick = value.indexOf("`", index)
    if (tick === -1) {
      escaped += escapeMarkdown(value.slice(index))
      break
    }
    escaped += escapeMarkdown(value.slice(index, tick))
    let end = tick
    while (value[end] === "`") end++
    const marker = value.slice(tick, end)
    const close = value.indexOf(marker, end)
    if (close === -1) {
      escaped += `\\${marker}`
      index = end
      continue
    }
    escaped += marker + value.slice(end, close).replaceAll("|", "\\|") + marker
    index = close + marker.length
  }
  return escaped
}

export function markdownTable(
  headers: string[],
  rows: Cell[][],
  { formattedColumns = [] }: { formattedColumns?: number[] } = {}
) {
  const line = (cells: Cell[], formatted: number[] = []) =>
    `| ${cells
      .map((cell, column) => {
        const text = String(cell ?? "")
          .replace(/\s+/g, " ")
          .trim()
        return formatted.includes(column) ? text : escapeTableCell(text)
      })
      .join(" | ")} |`
  return [
    line(headers),
    line(headers.map(() => "---")),
    ...rows.map((row) => line(row, formattedColumns))
  ].join("\n")
}
