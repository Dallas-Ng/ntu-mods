// Shared by the console greeting and takeaway(). Mid-tones, so they read on
// both light and dark devtools. Body text keeps the console's own colour.
export const ACCENT = "color: #ca8a04; font-weight: 700; line-height: 1.2;"
export const BADGE =
  "background: #facc15; color: #000000; font-weight: 700; padding: 2px 8px; border-radius: 4px;"
export const MUTED = "color: #808080;"
export const PLAIN = ""

// The takeaway box logo (public/logo.png). Keep it free of percent signs, which
// console.log would read as format specifiers.
export const LOGO = String.raw`
  \\    //
   \\  //
  __\\//__
 /___\/___\
 \   |NTU /
  \  |   /
   \_|__/
`
