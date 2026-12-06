"use client"

import { useShallow } from "zustand/react/shallow"
import { useBoundState } from "@/state/bound.state"

import { useQsTimetable } from "./use-qs-timetable"

type BoundState = ReturnType<typeof useBoundState.getState>

/**
 * The slice this hook needs. Everything else in the store (settings,
 * favourites, remarks, custom courses) can change without touching these, so a
 * write to any of them must not re-render a timetable consumer.
 */
const selectTimetableState = (state: BoundState) => ({
  timetables: state.timetables,
  timetableIndex: state.timetableIndex,
  updateTimetable: state.updateTimetable,
  addItemToTimetable: state.addItemToTimetable,
  removeItemFromTimetable: state.removeItemFromTimetable,
  updateItemIndex: state.updateItemIndex,
  updateTimetableIndex: state.updateTimetableIndex,
  migrateTimetable: state.migrateTimetable,
  duplicateTimetable: state.duplicateTimetable
})

export const useTimetable = (argTimetable?: Timetable) => {
  // Shallow compare, because the selector builds a new object every call: the
  // action functions and the untouched fields keep their identity.
  const {
    timetables,
    timetableIndex,
    updateTimetable,
    addItemToTimetable,
    removeItemFromTimetable,
    updateItemIndex,
    updateTimetableIndex,
    migrateTimetable,
    duplicateTimetable
  } = useBoundState(useShallow(selectTimetableState))

  const qsTimetable = useQsTimetable()

  const stateTimetable = timetables[timetableIndex]

  const timetable = argTimetable ?? qsTimetable ?? stateTimetable

  return {
    timetable,
    timetables,
    timetableIndex,
    argTimetable,
    stateTimetable,
    qsTimetable,
    addItemToTimetable,
    removeItemFromTimetable,
    updateItemIndex,
    updateTimetable,
    updateTimetableIndex,
    migrateTimetable,
    duplicateTimetable
  }
}
