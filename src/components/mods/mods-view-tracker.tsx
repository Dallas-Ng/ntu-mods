"use client"

import { useEffect } from "react"

import { setPageViewProperties } from "@/lib/analytics"

interface Props {
  moduleCode: string
  isCurrentOffering: boolean
}

const ModsViewTracker = ({ moduleCode, isCurrentOffering }: Props) => {
  useEffect(() => {
    setPageViewProperties({
      page_type: "module",
      module_code: moduleCode,
      is_current_offering: isCurrentOffering
    })
  }, [moduleCode, isCurrentOffering])

  return null
}

export default ModsViewTracker
