"use client"

import { Component, type ReactNode } from "react"

import { reportError } from "@/lib/analytics"

interface Props {
  /** Names the feature in error tracking. */
  feature: string
  /** Shown in place of the children once they fail. Nothing by default. */
  fallback?: ReactNode
  children: ReactNode
}

/**
 * Keeps a failing extra from taking the page down with it: without a boundary,
 * React removes the whole island when any part of it throws while rendering.
 * Errors in event handlers do not reach it, so catch those where they happen.
 */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    reportError(this.props.feature, error)
  }

  render() {
    return this.state.failed
      ? (this.props.fallback ?? null)
      : this.props.children
  }
}
