import type { Session } from "@opencode-ai/sdk/v2/client"
import { shouldUseMstockPage } from "../session/mstock/page-selection"
import { hasWorkbench, type MobileWorkbench } from "./workbenches"
export type MobileAssistant = "lingxi" | "deepinsight" | "finance" | "shopping" | "deeplens"
export type MobileSource = "opencode" | "langgraph"
export type MobileOpenCodeMode = { assistant: MobileAssistant; agent: string } | { research: MobileWorkbench }
export type MobileAgents = {
  finance: { id: string; quick?: string; analysis?: string }
  shopping: { id: string; quick?: string }
  research: { id: string; quick?: string }
  teams: readonly { id: string; leadAgent: string }[]
  lens: { id: string; quick: string }
}

export function mobileOpenCodeMode(
  session: Pick<Session, "agent" | "parentID" | "time">,
  agentType: string,
  generalType: string,
  { finance, shopping, research, lens, teams }: MobileAgents,
): MobileOpenCodeMode | undefined {
  if (session.parentID || session.time.archived) return
  const type = agentType.trim().toLowerCase()
  if (shouldUseMstockPage(session, type)) return { research: "mstock" }
  const agent = session.agent
  if (!agent) return
  const team = teams.find((item) => item.id === type && item.leadAgent === agent)
  if (team && hasWorkbench(team.id)) return { research: team.id }
  if ((type === "lingxi" || type === generalType) && (agent === "build" || agent === "plan"))
    return { assistant: "lingxi", agent: "build" }
  if (type === finance.id && (agent === finance.quick || agent === finance.analysis)) return { assistant: "finance", agent }
  if (type === shopping.id && agent === shopping.quick) return { assistant: "shopping", agent }
  if (type === lens.id && agent === lens.quick) return { assistant: "deeplens", agent }
  if (type === research.id && agent === research.quick) return { assistant: "deepinsight", agent }
}

export function mobileHistoryHref(source: MobileSource, id: string) {
  return `/mobile/history/${source}/${encodeURIComponent(id)}`
}
