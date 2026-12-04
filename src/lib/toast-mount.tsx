"use client"

import { useEffect } from "react"
import { createRoot } from "react-dom/client"
import { toast } from "sonner"

import { Toaster } from "@/components/ui/sonner"

let mounted: Promise<typeof toast> | null = null

const MountedToaster = ({ onMounted }: { onMounted: () => void }) => {
  // Effects run children first, so by the time this fires the Toaster below has
  // subscribed to sonner's state and will render anything queued after it.
  useEffect(() => onMounted(), [onMounted])

  return <Toaster position="top-center" />
}

/** Mounts the shared Toaster once and resolves with sonner's toast function. */
const mountToaster = () => {
  mounted ??= new Promise<typeof toast>((resolve) => {
    const container = document.createElement("div")
    document.body.append(container)

    createRoot(container).render(
      <MountedToaster onMounted={() => resolve(toast)} />
    )
  })

  return mounted
}

export { mountToaster }
