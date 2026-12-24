import { initWasm, Resvg } from "@resvg/resvg-wasm"
import satori, { init, type Font, type SatoriOptions } from "satori/standalone"

import { CARD_HEIGHT, CARD_WIDTH, type CardNode } from "@/lib/og/cards"

type Wasm = BufferSource | WebAssembly.Module

let ready: Promise<unknown> | undefined

/**
 * Loads the two WebAssembly modules, once. The caller passes them in because a
 * Worker may only use modules bundled with it, while a script reads files.
 */
export const initRenderer = (layout: Wasm, resvg: Wasm) =>
  (ready ??= Promise.all([init(layout as never), initWasm(resvg)]))

export const cardFonts = (
  medium: ArrayBuffer | Buffer,
  bold: ArrayBuffer | Buffer
): Font[] => [
  { name: "Inter", data: medium, weight: 500, style: "normal" },
  { name: "Inter", data: bold, weight: 700, style: "normal" }
]

/** A card as PNG bytes. Call initRenderer first. */
export async function renderCard(
  card: CardNode,
  fonts: Font[],
  onNodeDetected?: SatoriOptions["onNodeDetected"]
): Promise<Uint8Array> {
  const svg = await satori(card as never, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts,
    onNodeDetected
  })
  // Satori has already turned the text into paths, so no fonts are needed here.
  // WebAssembly memory is not garbage collected: free both.
  const resvg = new Resvg(svg)
  const image = resvg.render()
  try {
    return image.asPng()
  } finally {
    image.free()
    resvg.free()
  }
}
