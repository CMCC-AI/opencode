import { AI_SCIENCE_DAG_EDGES, AI_SCIENCE_DAG_LEVELS, aiScienceAvatar } from "../ai-science/config"
import { isAiScienceDagEdgeActive } from "../ai-science/data"
import { DEEPINSIGHT_DAG_EDGES, DEEPINSIGHT_DAG_LEVELS, deepInsightAvatar } from "../deepinsight/config"
import { isDeepInsightDagEdgeActive } from "../deepinsight/data"
import { DEEPINSPECT_DAG_EDGES, DEEPINSPECT_DAG_LEVELS, deepInspectAvatar } from "../deepinspect/config"
import { isDeepInspectDagEdgeActive } from "../deepinspect/data"
import { DEEPTRADING_DAG_EDGES, DEEPTRADING_DAG_LEVELS, deepTradingAvatar } from "../deeptrading/config"
import { isDagEdgeActive } from "../deeptrading/dag-layout"
import type { LayeredDagDefinition } from "./layered-agent-dag"

const standardNodeSize = "h-[clamp(34px,78%,44px)] max-w-[146px] py-1"

export const deepInsightDag: LayeredDagDefinition = {
  label: "DeepInsight DAG",
  levels: DEEPINSIGHT_DAG_LEVELS,
  edges: DEEPINSIGHT_DAG_EDGES,
  avatar: deepInsightAvatar,
  isEdgeActive: isDeepInsightDagEdgeActive,
  nodeSize: standardNodeSize,
  minHeight: Math.max(432, DEEPINSIGHT_DAG_LEVELS.length * 42),
  scrollable: true,
}

export const deepTradingDag: LayeredDagDefinition = {
  label: "DeepTrading DAG",
  levels: DEEPTRADING_DAG_LEVELS,
  edges: DEEPTRADING_DAG_EDGES,
  avatar: deepTradingAvatar,
  isEdgeActive: (_source, target) => isDagEdgeActive(target),
  nodeSize: "h-[clamp(40px,80%,46px)] max-w-[140px] py-1",
  minHeight: DEEPTRADING_DAG_LEVELS.length * 42,
}

export const deepInspectDag: LayeredDagDefinition = {
  label: "DeepInspect DAG",
  levels: DEEPINSPECT_DAG_LEVELS,
  edges: DEEPINSPECT_DAG_EDGES,
  avatar: deepInspectAvatar,
  isEdgeActive: isDeepInspectDagEdgeActive,
  nodeSize: standardNodeSize,
  minHeight: DEEPINSPECT_DAG_LEVELS.length * 42,
}

export const aiScienceDag: LayeredDagDefinition = {
  label: "AI for Science DAG",
  levels: AI_SCIENCE_DAG_LEVELS,
  edges: AI_SCIENCE_DAG_EDGES,
  avatar: aiScienceAvatar,
  isEdgeActive: isAiScienceDagEdgeActive,
  nodeSize: "h-[clamp(28px,76%,40px)] max-w-[154px] py-0.5",
  minHeight: AI_SCIENCE_DAG_LEVELS.length * 42,
  horizontalEdges: true,
}
