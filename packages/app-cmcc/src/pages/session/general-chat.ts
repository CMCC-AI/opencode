import type { Session } from "@opencode-ai/sdk/v2"

type GeneralConversationInput = {
  session?: Pick<Session, "parentID" | "agent">
  agentType?: string
  initialAgent?: string
  dedicated: boolean
}

export function canUseGeneralConversation(input: GeneralConversationInput) {
  if (input.session?.parentID || input.dedicated) return false
  const type = input.agentType?.trim().toLowerCase()
  if (type !== undefined && type !== "lingxi" && type !== "deepinsight") return false
  return [input.session?.agent, input.initialAgent].every((agent) => !agent || agent === "build" || agent === "plan")
}

export function isGeneralConversation(input: GeneralConversationInput) {
  return !!input.session && !!input.agentType && canUseGeneralConversation(input)
}

export function generalChatSpeaker(row: { _tag: string }) {
  if (row._tag === "UserMessage") return "user"
  if (["AssistantPart", "Progress", "Thinking", "Retry", "Error"].includes(row._tag)) return "assistant"
}

export function generalChatReplyStarts<T extends { _tag: string; userMessageID: string }>(rows: readonly T[]) {
  const starts = new Map<string, T>()
  for (const row of rows) {
    if (generalChatSpeaker(row) !== "assistant" || starts.has(row.userMessageID)) continue
    starts.set(row.userMessageID, row)
  }
  return starts
}
