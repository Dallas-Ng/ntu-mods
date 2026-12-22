import * as React from "react"

/**
 * Inline code. Styled in globals.css with dev-docs and article code, so all
 * three match. Do not give it a text size: it scales with the text around it.
 */
function InlineCode(props: React.ComponentProps<"code">) {
  return <code data-slot="inline-code" {...props} />
}

export { InlineCode }
