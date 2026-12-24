import {
  Bot,
  Calculator,
  ClipboardCheck,
  GraduationCap,
  Scale,
  Smartphone,
  TrendingUp,
  type LucideIcon
} from "lucide-react"

export const TOOL_ICONS: Record<string, LucideIcon> = {
  "/tools/fgo-optimiser": TrendingUp,
  "/tools/cgpa-planner": Calculator,
  "/tools/degree-audit": ClipboardCheck,
  "/tools/au-requirements": GraduationCap,
  "/tools/compare-programmes": Scale,
  "/screenshot": Smartphone,
  "/developers/mcp": Bot
}
