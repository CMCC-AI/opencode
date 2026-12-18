export const CMCC_BAILIAN_PROVIDERS = ["alibaba-cn", "alibaba"]

export const CMCC_PREFERRED_MODEL = { providerID: "cmcc", modelID: "cmcc/auto" }

export const CMCC_DEFAULT_MODEL_IDS = [
  "qwen3.8-max",
  "qwen3.7-plus",
  "qwen3.7-flash",
  "qwen3.6-plus",
  "qwen3-coder-plus",
  "qwen3-coder-flash",
  "kimi-k2.6",
  "kimi-k2.5",
  "kimi-k2-thinking",
  "deepseek-v4-pro",
]

// Models served by the CMCC gateway (provider "cmcc"); IDs keep their upstream prefixes.
export const CMCC_GATEWAY_MODEL_IDS = [
  "cmcc/max",
  "cmcc/plus",
  "cmcc/flash",
  "moonshotai/kimi-k3",
  "moonshotai/kimi-k3.1-pro",
  "moonshotai/kimi-k3.1-pro-highspeed",
  "moonshotai/kimi-k2.7-code",
  "moonshotai/kimi-k2.7-code-highspeed",
  "moonshotai/kimi-k2.6",
  "jiutian/jt236b",
  "deepseek/deepseek-flash",
  "jiutian/jt300b",
]

// The CMCC gateway tier aliases collapse into a single "Auto" entry in the UI:
// only cmcc/auto is exposed to users; legacy tiers stay hidden if an old gateway still serves them.
export const CMCC_HIDDEN_TIER_MODEL_IDS = new Set(["cmcc/max", "cmcc/plus", "cmcc/flash"])

const CMCC_MODEL_ALLOWLIST = new Set(
  ["glm-5.2", ...CMCC_DEFAULT_MODEL_IDS, ...CMCC_GATEWAY_MODEL_IDS].map((id) => id.toLowerCase()),
)

export function isCmccWhitelistedModel(model: { id?: string; modelID?: string }) {
  const id = model.id ?? model.modelID
  return !!id && CMCC_MODEL_ALLOWLIST.has(id.toLowerCase())
}
