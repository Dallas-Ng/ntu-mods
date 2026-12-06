import { generateCombinations } from "@/lib/generate-timetable-combinations"

export type GenerateWorkerRequest = {
  id: number
  args: Parameters<typeof generateCombinations>
}

export type GenerateWorkerResponse =
  | { id: number; result: ReturnType<typeof generateCombinations> }
  | { id: number; error: string }

/**
 * The generator is a synchronous backtracking search with a wall-clock budget
 * of 300-700 ms. On the main thread that blocks painting and input for the
 * whole budget, so the hook runs it here instead and only pays one postMessage
 * when the search finishes. Inputs and outputs are plain objects, so the
 * structured clone across the thread boundary is lossless.
 */
self.addEventListener(
  "message",
  (event: MessageEvent<GenerateWorkerRequest>) => {
    const { id, args } = event.data
    const response: GenerateWorkerResponse = (() => {
      try {
        return { id, result: generateCombinations(...args) }
      } catch (error) {
        return {
          id,
          error: error instanceof Error ? error.message : String(error)
        }
      }
    })()
    self.postMessage(response)
  }
)
