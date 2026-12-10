import type { Message, Part, Session, SessionStatus } from "@opencode-ai/sdk/v2"
import { Match, Show, Switch, createEffect, createMemo, createSignal } from "solid-js"
import { ArtifactPreview } from "@/components/artifact-preview"
import { useFile } from "@/context/file"
import { useSDK } from "@/context/sdk"
import type { TeamExpert } from "@/utils/cmcc-experts"
import { cmccScopedArtifactPath } from "@/utils/cmcc-artifact-paths"
import { AI_SCIENCE_EXPERT_ID } from "../ai-science/config"
import { DEEPGEO_DAG_EDGES, DEEPGEO_DAG_LEVELS, DEEPGEO_EXPERT_ID, deepGeoAvatar } from "../deepgeo/config"
import { DEEPINSIGHT_EXPERT_ID } from "../deepinsight/config"
import { DEEPINSPECT_EXPERT_ID } from "../deepinspect/config"
import { DEEPTRADING_EXPERT_ID } from "../deeptrading/config"
import { SHOPPERS_DAG_EDGES, SHOPPERS_DAG_LEVELS, SHOPPERS_EXPERT_ID, shoppersAvatar } from "../shoppers/config"
import { ZHENGQI_DAG_EDGES, ZHENGQI_DAG_LEVELS, ZHENGQI_EXPERT_ID, zhengqiAvatar } from "../zhengqi/config"
import { ExpertResultsNavigation, useDesktopExpertWorkspace, type ExpertWorkspaceTab } from "../desktop-workspace"
import { bindMarkdownArtifacts } from "../markdown-artifact-links"
import { ReportArtifactPreview } from "../report-artifact-preview"
import { createArtifactFileCatalog } from "./artifact-file-catalog"
import { sessionArtifactRoot } from "./artifact-files"
import { discoverSessionArtifacts } from "./artifacts"
import { LayeredAgentDag, type LayeredDagDefinition } from "./layered-agent-dag"
import { aiScienceDag, deepInsightDag, deepInspectDag, deepTradingDag } from "./layered-dag-presets"
import type { SessionTranscript } from "./model"
import { SerialAgentDag } from "./serial-agent-dag"
import { SnapshotFilesTab, SnapshotReportEmpty } from "./snapshot-report-tabs"
import { WorkbenchStatCard } from "./stat-card"
import { calculateElapsedMs, collectDeepAnalysisUrlEvents, sumSessionTokens } from "./statistics"

type Topology = LayeredDagDefinition | (Pick<LayeredDagDefinition, "levels" | "edges" | "avatar"> & { serial: true })
const teamTopology: Partial<Record<string, Topology>> = {
  [DEEPINSIGHT_EXPERT_ID]: deepInsightDag,
  [DEEPTRADING_EXPERT_ID]: deepTradingDag,
  [DEEPINSPECT_EXPERT_ID]: deepInspectDag,
  [SHOPPERS_EXPERT_ID]: { levels: SHOPPERS_DAG_LEVELS, edges: SHOPPERS_DAG_EDGES, avatar: shoppersAvatar, serial: true },
  [ZHENGQI_EXPERT_ID]: { levels: ZHENGQI_DAG_LEVELS, edges: ZHENGQI_DAG_EDGES, avatar: zhengqiAvatar, serial: true },
  [DEEPGEO_EXPERT_ID]: { levels: DEEPGEO_DAG_LEVELS, edges: DEEPGEO_DAG_EDGES, avatar: deepGeoAvatar, serial: true },
  [AI_SCIENCE_EXPERT_ID]: aiScienceDag,
}

export function QuickExpertResultsPanel(props: {
  team: TeamExpert
  session?: Session
  status?: SessionStatus
  messages: readonly Message[]
  parts: Record<string, readonly Part[] | undefined>
}) {
  const sdk = useSDK()
  const workspace = useDesktopExpertWorkspace()
  const [active, setActive] = createSignal<ExpertWorkspaceTab>("team")
  const [openFile, setOpenFile] = createSignal<{ path: string }>()
  const transcript = createMemo<SessionTranscript | undefined>(() => {
    const session = props.session
    if (session) return { session, status: props.status, messages: props.messages, parts: props.parts }
  })
  const artifacts = createMemo(() => {
    const root = transcript()
    if (!root) return []
    const directory = root.session.directory
    const scope = sessionArtifactRoot(directory, root.session.metadata)
    return discoverSessionArtifacts({
      directory,
      transcripts: [root],
      roles: {},
      allowSameAgentPathRewrites: true,
    }).artifacts.filter((artifact) => !!cmccScopedArtifactPath(directory, scope, artifact.path))
  })
  const catalog = createArtifactFileCatalog({
    root: () => props.session,
    status: () => props.status,
    artifacts,
    revision: () =>
      artifacts()
        .map((artifact) => artifact.partId)
        .join(":"),
    list: async (path) => (await sdk().client.file.list({ path }, { throwOnError: true })).data,
  })
  const reports = createMemo(() => catalog.files().filter((file) => !/(?:^|\/)(inputs|attachments)\//.test(file.path)))
  const paths = createMemo(() => catalog.files().map((file) => file.path))
  if (workspace) {
    bindMarkdownArtifacts(
      paths,
      (path) => {
        setOpenFile({ path })
        setActive("files")
        workspace.setExpanded(true)
      },
      workspace.conversation,
    )
  }
  const download = async (path: string) => {
    const response = await sdk().client.file.download({ path }, { throwOnError: true })
    if (!(response.data instanceof Blob)) throw new Error("服务器未返回文件内容")
    return response.data
  }
  return (
    <div class="workbench-results @container relative flex size-full min-w-0 flex-col">
      <ExpertResultsNavigation label={`${props.team.name} 报告页签`} active={active()} select={setActive} />
      <Show when={workspace?.visited()}>
        <div class="min-h-0 flex-1 overflow-hidden">
          <Switch>
            <Match when={active() === "team"}>
              <QuickTeam team={props.team} transcript={transcript()} />
            </Match>
            <Match when={active() === "files"}>
              <SnapshotFilesTab
                artifacts={catalog.files}
                openFile={openFile()}
                ownerLabel={() => props.team.name}
                emptyDescription={catalog.warnings().join("；") || "当前会话生成的文件会显示在这里。"}
                download={download}
                preview={(path) => <QuickFilePreview path={path} />}
              />
            </Match>
            <Match when={active() === "text" || active() === "visual"}>
              <ReportArtifactPreview
                kind={active() === "text" ? "text" : "visual"}
                artifacts={reports()}
                empty={
                  <SnapshotReportEmpty
                    title={active() === "text" ? "暂无文字报告" : "暂无可视化报告"}
                    description="当前会话尚未生成此类报告。"
                  />
                }
              />
            </Match>
          </Switch>
        </div>
      </Show>
    </div>
  )
}

function QuickFilePreview(props: { path: string }) {
  const file = useFile()
  createEffect(() => void file.load(props.path))
  const content = () => file.get(props.path)
  return (
    <Show
      when={content()?.content}
      fallback={
        <SnapshotReportEmpty
          title={content()?.error ? "文件读取失败" : "正在读取文件"}
          description={content()?.error ?? ""}
        />
      }
    >
      {(value) => <ArtifactPreview path={props.path} content={value()} />}
    </Show>
  )
}

function QuickTeam(props: { team: TeamExpert; transcript?: SessionTranscript }) {
  const topology = () => teamTopology[props.team.id]
  const count = () => new Set(topology()?.levels.flat()).size
  const token = () => (props.transcript ? sumSessionTokens([props.transcript.session]) : undefined)
  const sources = () =>
    props.transcript ? new Set(collectDeepAnalysisUrlEvents([props.transcript]).flatMap((event) => event.urls)).size : 0
  const elapsed = createMemo(() => {
    const root = props.transcript
    if (!root?.messages.some((message) => message.role === "assistant")) return "--"
    const seconds = Math.floor(calculateElapsedMs({ root, transcripts: [], running: false, now: Date.now() }) / 1000)
    const minutes = Math.floor(seconds / 60)
    return minutes > 0 ? `${minutes}分${seconds % 60}秒` : `${seconds}秒`
  })
  return (
    <div class="flex size-full min-h-0 flex-col gap-3 px-3 pb-3 pt-9">
      <section data-workbench-stats data-quick-workbench-stats aria-label="快速分析统计" class="grid grid-cols-4">
        <WorkbenchStatCard metric="elapsed" label="思考时间" value={elapsed()} />
        <WorkbenchStatCard metric="tokens" label="消耗 token" value={token()?.toLocaleString() ?? "--"} />
        <WorkbenchStatCard metric="analysis" label="信息源" value={sources() ? `${sources()} 个来源` : "--"} />
        <WorkbenchStatCard metric="experts" label="专家团" value={`${count()} 位`} />
      </section>
      <Show when={topology()} keyed>
        {(graph) => (
          <div class="min-h-0 flex-1 overflow-hidden" data-quick-expert-dag>
            {"serial" in graph ? (
              <SerialAgentDag
                label={`${props.team.name} DAG`}
                order={graph.levels.flat()}
                edges={graph.edges}
                nodes={props.team.members}
                avatar={graph.avatar}
              />
            ) : (
              <LayeredAgentDag definition={graph} nodes={props.team.members} />
            )}
          </div>
        )}
      </Show>
    </div>
  )
}
