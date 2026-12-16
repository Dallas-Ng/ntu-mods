"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useBoundState } from "@/state/bound.state"

import { track } from "@/lib/analytics"
import {
  customCourseIdFromKey,
  customCourseModuleKey,
  isCustomCourseKey
} from "@/lib/custom-course-colors"
import { customCoursesToAllIndexes } from "@/lib/custom-course-to-index"
import {
  diagnoseConstraints,
  generateCombinations,
  type ConstraintSuggestion
} from "@/lib/generate-timetable-combinations"
import { latestSemester, latestYear } from "@/lib/semesters"
import type {
  GenerateWorkerRequest,
  GenerateWorkerResponse
} from "@/lib/timetable-generator.worker"
import { withoutFullIndexes } from "@/lib/vacancy/filter"
import { useSeasonIndexes } from "@/hooks/use-season-indexes"
import { useTimetable } from "@/hooks/use-timetable"
import { fetchVacancies } from "@/hooks/use-vacancies"

const RESULT_LIMIT = 60
const TIME_BUDGET_MS = 300
/**
 * Unique mode throws away look-alike leaves, so it needs a bigger budget to
 * reach the same number of usable results.
 */
const UNIQUE_TIME_BUDGET_MS = 700

type GenerationResult = ReturnType<typeof generateCombinations>

export function useTimetableGeneration() {
  const { timetable, timetableIndex, updateTimetable } = useTimetable()
  const { indexes: seasonIndexes } = useSeasonIndexes(
    latestYear,
    latestSemester
  )
  const generationConfig = useBoundState((s) => s.generationConfig)
  const uniqueTimeslotsOnly = useBoundState((s) => s.uniqueTimeslotsOnly)
  const lockedModules = useBoundState((s) => s.lockedModules)
  const customCourses = useBoundState((s) => s.customCourses)
  const setCustomCourses = useBoundState((s) => s.setCustomCourses)

  const [combinations, setCombinations] = useState<GeneratedCombination[]>([])
  const [currentIdx, setCurrentIdx] = useState(0)
  const [isGenerating, setIsGenerating] = useState(false)
  const [truncated, setTruncated] = useState(false)
  const [duplicatesSkipped, setDuplicatesSkipped] = useState(0)
  const [hasGenerated, setHasGenerated] = useState(false)
  const [suggestions, setSuggestions] = useState<ConstraintSuggestion[]>([])
  const [isDiagnosing, setIsDiagnosing] = useState(false)

  const workerRef = useRef<Worker | null>(null)
  const workerUnavailableRef = useRef(false)
  /** Resolvers for requests the worker has not answered yet, keyed by id. */
  const pendingRef = useRef(
    new Map<number, (result: GenerationResult | null) => void>()
  )
  const requestIdRef = useRef(0)

  const settlePending = useCallback((result: GenerationResult | null) => {
    const pending = [...pendingRef.current.values()]
    pendingRef.current.clear()
    for (const settle of pending) settle(result)
  }, [])

  /**
   * Lazily start the worker. SSR, JSDOM and older browsers have no `Worker`,
   * and a worker that fails to construct or load will fail the same way every
   * time, so those environments fall back to the synchronous generator for the
   * rest of the session.
   */
  const getWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current
    if (workerUnavailableRef.current || typeof Worker === "undefined")
      return null
    try {
      const worker = new Worker(
        new URL("../lib/timetable-generator.worker.ts", import.meta.url),
        { type: "module" }
      )
      worker.addEventListener(
        "message",
        (event: MessageEvent<GenerateWorkerResponse>) => {
          const settle = pendingRef.current.get(event.data.id)
          // No resolver means the request was superseded or already answered.
          if (!settle) return
          pendingRef.current.delete(event.data.id)
          settle("error" in event.data ? null : event.data.result)
        }
      )
      worker.addEventListener("error", () => {
        workerUnavailableRef.current = true
        worker.terminate()
        workerRef.current = null
        settlePending(null)
      })
      workerRef.current = worker
      return worker
    } catch {
      workerUnavailableRef.current = true
      return null
    }
  }, [settlePending])

  /**
   * Resolves null when there is no worker to answer; the caller then runs the
   * synchronous generator instead.
   */
  const generateOffThread = useCallback(
    (id: number, args: Parameters<typeof generateCombinations>) => {
      /**
       * A new request supersedes whatever is still running. The search is one
       * synchronous loop that cannot observe a cancel message, so the only way
       * to stop a stale search is to drop its worker. Its caller resolves null
       * and aborts on the request id, so the user's newer constraints are never
       * queued behind a budget they have moved on from.
       */
      if (pendingRef.current.size > 0) {
        workerRef.current?.terminate()
        workerRef.current = null
        settlePending(null)
      }
      const worker = getWorker()
      if (!worker) return Promise.resolve<GenerationResult | null>(null)
      return new Promise<GenerationResult | null>((resolve) => {
        pendingRef.current.set(id, resolve)
        try {
          worker.postMessage({ id, args } satisfies GenerateWorkerRequest)
        } catch {
          pendingRef.current.delete(id)
          resolve(null)
        }
      })
    },
    [getWorker, settlePending]
  )

  const currentCustomCourses = useMemo(
    () => customCourses[timetableIndex] ?? [],
    [customCourses, timetableIndex]
  )

  /**
   * Custom blocks are fed to the generator as pseudo-modules keyed
   * `__CC__<courseId>`, each of their variants acting as an index. Everything
   * downstream — collision detection, scoring, locking — then treats them like
   * any other module.
   */
  const customIndexes = useMemo(
    () => customCoursesToAllIndexes(currentCustomCourses),
    [currentCustomCourses]
  )

  const allIndexes = useMemo<Record<string, Indexes>>(
    () => ({ ...seasonIndexes, ...customIndexes }),
    [seasonIndexes, customIndexes]
  )

  const moduleKeys = useMemo(() => Object.keys(timetable), [timetable])

  // Custom blocks go first: their slots are fixed, so they prune the search
  // tree earliest.
  const generationKeys = useMemo(
    () => [...Object.keys(customIndexes), ...moduleKeys],
    [customIndexes, moduleKeys]
  )

  const seededTimetable = useMemo<Timetable>(() => {
    const seeded: Timetable = { ...timetable }
    for (const course of currentCustomCourses) {
      const key = customCourseModuleKey(course.id)
      if (customIndexes[key]) seeded[key] = course.selectedIndexId
    }
    return seeded
  }, [timetable, currentCustomCourses, customIndexes])

  /**
   * Split a generated result back into its two homes: module indexes into the
   * timetable, custom block variants onto the custom courses themselves.
   */
  const applyCombination = useCallback(
    (combination: GeneratedCombination, planIndex: number) => {
      const moduleTimetable: Timetable = {}
      const customSelections: Record<string, string> = {}

      for (const [key, indexKey] of Object.entries(combination.timetable)) {
        if (isCustomCourseKey(key)) {
          customSelections[customCourseIdFromKey(key)] = indexKey
        } else {
          moduleTimetable[key] = indexKey
        }
      }

      updateTimetable(moduleTimetable, planIndex, { replace: true })

      const source = customCourses[planIndex] ?? []
      if (source.length > 0) {
        setCustomCourses(
          source.map((course) => ({
            ...course,
            selectedIndexId:
              customSelections[course.id] ?? course.selectedIndexId
          })),
          planIndex
        )
      }
    },
    [customCourses, setCustomCourses, updateTimetable]
  )

  const generate = useCallback(
    (
      config = generationConfig,
      maxResults = RESULT_LIMIT,
      unique = uniqueTimeslotsOnly
    ) => {
      if (moduleKeys.length === 0) return
      setIsGenerating(true)
      setSuggestions([])
      setIsDiagnosing(false)
      /**
       * Rapid constraint changes can start several searches. Only the newest id
       * may commit: an older search that finishes later was aimed at a config
       * the user has already changed.
       */
      const requestId = ++requestIdRef.current
      setTimeout(async () => {
        /**
         * The vacancy feed only enters the picture when the option is on. A
         * failed or stale fetch returns null, which keeps every index.
         */
        const indexes = config.skipFullIndexes
          ? withoutFullIndexes(
              allIndexes,
              await fetchVacancies(),
              `${latestYear}_${latestSemester}`,
              lockedModules
            )
          : allIndexes
        // Superseded while the vacancy feed loaded: starting the search now
        // would terminate the newer request's worker.
        if (requestId !== requestIdRef.current) return
        const args: Parameters<typeof generateCombinations> = [
          generationKeys,
          indexes,
          config,
          {
            maxResults,
            lockedModules,
            currentTimetable: seededTimetable,
            uniqueTimeslotsOnly: unique,
            timeBudgetMs: unique ? UNIQUE_TIME_BUDGET_MS : TIME_BUDGET_MS
          }
        ]
        const offThread = await generateOffThread(requestId, args)
        if (requestId !== requestIdRef.current) return
        // No usable worker: SSR, JSDOM, or a worker that failed to load.
        const result = offThread ?? generateCombinations(...args)
        setCombinations(result.combinations)
        setTruncated(result.truncated)
        setDuplicatesSkipped(result.duplicatesSkipped)
        setHasGenerated(true)
        if (result.combinations.length > 0) {
          applyCombination(result.combinations[0], timetableIndex)
        }
        setCurrentIdx(0)
        setIsGenerating(false)
        track("timetable_generation_completed", {
          result_count: result.combinations.length,
          truncated: result.truncated,
          unique_only: unique,
          module_count: moduleKeys.length,
          load_preference: config.loadPreference,
          blacklisted_slots: config.blacklistedTimeslots.length,
          free_days_count: config.preferredFreeDays.length,
          max_consecutive_slots: config.maxConsecutiveSlots,
          min_gap: config.minGapBetweenClasses,
          day_start: config.dayStartTime,
          day_end: config.dayEndTime
        })
        if (result.combinations.length === 0) {
          setIsDiagnosing(true)
          setTimeout(() => {
            const diag = diagnoseConstraints(generationKeys, indexes, config)
            setSuggestions(diag)
            setIsDiagnosing(false)
          }, 10)
        }
      }, 10)
    },
    [
      moduleKeys,
      generationKeys,
      allIndexes,
      generationConfig,
      uniqueTimeslotsOnly,
      lockedModules,
      seededTimetable,
      timetableIndex,
      applyCombination,
      generateOffThread
    ]
  )

  const navigateTo = useCallback(
    (idx: number) => {
      if (!combinations[idx]) return
      setCurrentIdx(idx)
      applyCombination(combinations[idx], timetableIndex)
    },
    [combinations, timetableIndex, applyCombination]
  )

  const saveToPlan = useCallback(
    (planIndex: number) => {
      if (!combinations[currentIdx]) return
      applyCombination(combinations[currentIdx], planIndex)
    },
    [combinations, currentIdx, applyCombination]
  )

  const reset = useCallback(() => {
    // Anything still in flight belongs to the state being reset. It will not
    // commit, so it cannot clear the spinner either: clear it here.
    requestIdRef.current++
    setIsGenerating(false)
    setCombinations([])
    setCurrentIdx(0)
    setTruncated(false)
    setDuplicatesSkipped(0)
    setHasGenerated(false)
    setSuggestions([])
    setIsDiagnosing(false)
  }, [])

  // Generated results belong to whichever plan was viewed when generate()
  // ran. Switching plans invalidates them, so cycling left/right must not
  // silently apply a stale combination to the newly viewed plan.
  useEffect(() => {
    reset()
  }, [timetableIndex, reset])

  // A worker left running after unmount only burns a core until its budget
  // runs out, but its response has nowhere to go either.
  useEffect(
    () => () => {
      requestIdRef.current++
      workerRef.current?.terminate()
      workerRef.current = null
      settlePending(null)
    },
    [settlePending]
  )

  return {
    combinations,
    currentIdx,
    isGenerating,
    isDiagnosing,
    truncated,
    duplicatesSkipped,
    hasGenerated,
    suggestions,
    moduleKeys,
    generate,
    navigateTo,
    saveToPlan,
    reset
  }
}
