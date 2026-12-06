import { Skeleton } from "@/components/ui/skeleton"

/**
 * The map's frame in grey, so the page looks right from the first paint and
 * nothing jumps when the data arrives. Only the big masses are drawn (map,
 * search pill, chips, the sheet, one control stack): every placeholder pulses,
 * so the fewer of them the cheaper the first paint and the hydration.
 */
const CHIPS = [160, 83, 141]

const MapSkeleton = () => (
  <div
    className="bg-muted absolute inset-0"
    role="status"
    aria-busy="true"
    aria-label="Loading the campus map">
    {/* Search pill */}
    <Skeleton className="absolute top-3 right-3 left-3 h-[46px] rounded-full lg:right-auto lg:w-[360px]" />

    {/* Category chips */}
    <div className="absolute top-[64px] right-3 left-3 flex h-11 items-center gap-2 overflow-hidden lg:top-3 lg:right-28 lg:left-[384px]">
      {CHIPS.map((w) => (
        <Skeleton
          key={w}
          style={{ width: w }}
          className="h-9 shrink-0 rounded-full"
        />
      ))}
    </div>

    {/* Side sheet (desktop) */}
    <div className="bg-card absolute top-[68px] left-3 hidden w-[360px] flex-col gap-3 rounded-2xl border p-4 lg:flex">
      <Skeleton className="h-5 w-3/5" />
      <Skeleton className="h-16 w-full rounded-lg" />
    </div>

    {/* Bottom sheet (phones), cut off by the frame like the real one */}
    <div className="bg-card absolute inset-x-0 bottom-0 flex h-[46.4%] flex-col gap-3 rounded-t-2xl border-t p-4 lg:hidden">
      <Skeleton className="mx-auto h-1 w-10 shrink-0 rounded-full" />
      <Skeleton className="h-5 w-3/5" />
      <Skeleton className="h-16 w-full rounded-lg" />
    </div>

    {/* Map, level and fullscreen */}
    <Skeleton className="absolute top-[120px] right-3 h-11 w-[84px] rounded-xl lg:top-3" />
  </div>
)

export default MapSkeleton
