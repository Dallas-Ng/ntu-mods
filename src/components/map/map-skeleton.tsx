import { Skeleton } from "@/components/ui/skeleton"

/**
 * The map's frame in grey, so the page looks right from the first paint and
 * nothing jumps when the data arrives. Every control is drawn at the size and
 * position the loaded map gives it (measured at phone, laptop and wide widths):
 * the search pill, the category row with its scroll arrows, the top-right and
 * bottom-right control stacks, and the sheet's opening panel.
 */

// The first category chips, in order: Lecture theatres, Halls, Food, Study
// spaces, Bus and MRT, Car parks, Sports. The row always overflows, so it
// always has its arrows; chips past the frame are clipped like the real ones.
const CHIPS = [160, 83, 83, 141, 139, 115, 94]
// "Busy rooms this semester" chips, two rows.
const ROOMS = [
  [75, 57, 60, 66],
  [56, 55, 56, 50]
]
// "Popular walks": the first two names fit one line, the rest take two.
const WALKS = [44, 44, 52, 52, 52]

/** One line of text: a wrapper of the line's height, a bar inside it. */
const Line = ({ h, bar }: { h: string; bar: string }) => (
  <div className={`flex ${h} shrink-0 items-center`}>
    <Skeleton className={bar} />
  </div>
)

/** The opening panel ("Find your way around NTU"), as ExplorePanel draws it. */
const PanelContent = () => (
  <>
    <Line h="h-[23px]" bar="h-4 w-3/5" />
    <Line h="mt-1 h-5" bar="h-3 w-4/5" />
    <Line h="mt-5 h-5" bar="h-3 w-2/5" />
    <div className="mt-2 flex flex-col gap-1.5">
      {ROOMS.map((row, i) => (
        <div key={i} className="flex gap-1.5">
          {row.map((w, j) => (
            <Skeleton
              key={j}
              style={{ width: w }}
              className="h-[30px] shrink-0 rounded-full"
            />
          ))}
        </div>
      ))}
    </div>
    <Line h="mt-5 h-5" bar="h-3 w-1/3" />
    <div className="-mx-2 mt-2">
      {WALKS.map((h, i) => (
        <div
          key={i}
          style={{ height: h }}
          className="flex shrink-0 items-center gap-3 px-2">
          <Skeleton className="size-8 shrink-0 rounded-lg" />
          <Skeleton className="h-3 w-3/5" />
        </div>
      ))}
    </div>
  </>
)

const MapSkeleton = () => (
  <div
    className="bg-muted absolute inset-0 overflow-hidden"
    role="status"
    aria-busy="true"
    aria-label="Loading the campus map">
    {/* Search pill */}
    <Skeleton className="absolute top-3 right-3 left-3 h-[46px] rounded-full lg:right-auto lg:w-[360px]" />

    {/* Category chips between their scroll arrows */}
    <div className="absolute top-[64px] right-3 left-3 flex h-11 items-center gap-2 lg:top-3 lg:right-28 lg:left-[384px]">
      <Skeleton className="size-8 shrink-0 rounded-full" />
      <div className="flex min-w-0 flex-1 gap-2 overflow-hidden">
        {CHIPS.map((w, i) => (
          <Skeleton
            key={i}
            style={{ width: w }}
            className="h-9 shrink-0 rounded-full"
          />
        ))}
      </div>
      <Skeleton className="size-8 shrink-0 rounded-full" />
    </div>

    {/* Side sheet (desktop): sized to its content, capped by the frame */}
    <div className="bg-card absolute top-[68px] left-3 hidden h-[min(495px,calc(100%-82px))] w-[360px] flex-col overflow-hidden rounded-2xl border p-4 lg:flex">
      <PanelContent />
    </div>

    {/* Bottom sheet (phones), cut off by the frame like the real one */}
    <div className="bg-card absolute inset-x-0 bottom-0 flex h-[46.4%] flex-col overflow-hidden rounded-t-2xl border-t px-4 lg:hidden">
      <div className="-mx-4 flex h-7 shrink-0 items-center justify-center">
        <Skeleton className="h-1 w-10 rounded-full" />
      </div>
      <div className="flex flex-col pt-1">
        <PanelContent />
      </div>
    </div>

    {/* Top right: map style, level, full screen */}
    <div className="absolute top-[120px] right-3 flex flex-col items-end gap-2 lg:top-3">
      <Skeleton className="h-11 w-[84px] rounded-xl" />
      <Skeleton className="h-11 w-[84px] rounded-xl" />
      <Skeleton className="size-[42px] rounded-xl" />
    </div>

    {/* Bottom right (desktop): zoom pair, fit, help. On phones the sheet
        covers this corner until it is dragged down. */}
    <div className="absolute right-3 bottom-3 hidden flex-col gap-2 lg:flex">
      <Skeleton className="h-[83px] w-[42px] rounded-xl" />
      <Skeleton className="size-[42px] rounded-xl" />
      <Skeleton className="size-[42px] rounded-xl" />
    </div>
  </div>
)

export default MapSkeleton
