import { Match, Show, Switch, createEffect } from "solid-js"
import { ExpertResultsContent, ExpertResultsNavigation, type ExpertWorkspaceTab } from "../desktop-workspace"
import { WorkbenchReplayToolbar } from "../agent-workbench/replay-toolbar"
import { createStore } from "solid-js/store"
import { showToast } from "@/utils/toast"
import type { DeepTradingReplayStage } from "../deeptrading/replay"
import { AiScienceFilesTab, AiScienceTextReportTab, AiScienceVisualReportTab } from "./report-tabs"
import { AiScienceTeamTab } from "./team-tab"
import { useAiScienceWorkbench } from "./workbench-context"

type AiScienceTab = ExpertWorkspaceTab

export function AiScienceResultsPanel() {
  const context = useAiScienceWorkbench()
  const [state, setState] = createStore({ active: "team" as AiScienceTab, manualReplayTab: false })
  let wasReplaying = false

  createEffect(() => {
    const replaying = context.replay.isReplaying()
    const stage = context.replay.stage()
    if (!replaying) {
      if (wasReplaying) setState("manualReplayTab", false)
      wasReplaying = false
      return
    }
    if (!wasReplaying) {
      wasReplaying = true
      setState({ active: "team", manualReplayTab: false })
      return
    }
    if (!state.manualReplayTab) setState("active", replayTab(stage))
  })

  const selectTab = (tab: AiScienceTab) => {
    if (context.replay.isReplaying()) setState("manualReplayTab", true)
    setState("active", tab)
  }
  const toggleReplay = () => {
    if (context.replay.isPreparing()) return
    if (context.replay.isReplaying()) {
      context.replay.stop()
      return
    }
    void context.replay.start().then(
      (started) => {
        if (!started)
          showToast({ variant: "default", title: "暂无可回放内容", description: "请等待当前会话完成并加载详情。" })
      },
      (error: unknown) => {
        context.replay.stop()
        showToast({
          variant: "error",
          title: "回放准备失败",
          description: error instanceof Error ? error.message : String(error),
        })
      },
    )
  }
  const showReplayBar = () => context.replay.canReplay() || context.replay.isPreparing() || context.replay.isReplaying()

  return (
    <div class="workbench-results @container relative flex size-full min-w-0 flex-col">
      <ExpertResultsNavigation label="AI for Science 结果页签" active={state.active} select={selectTab} />
      <ExpertResultsContent>
        <div class="min-h-0 flex-1 overflow-hidden">
          <Switch>
            <Match when={state.active === "team"}>
              <div class="size-full overflow-hidden">
                <AiScienceTeamTab />
              </div>
            </Match>
            <Match when={state.active === "files"}>
              <AiScienceFilesTab />
            </Match>
            <Match when={state.active === "text"}>
              <AiScienceTextReportTab />
            </Match>
            <Match when={state.active === "visual"}>
              <AiScienceVisualReportTab />
            </Match>
          </Switch>
        </div>
        <Show when={showReplayBar()}>
          <WorkbenchReplayToolbar
            preparing={context.replay.isPreparing()}
            playing={context.replay.isReplaying()}
            onReplay={toggleReplay}
          />
        </Show>
      </ExpertResultsContent>
    </div>
  )
}

function replayTab(stage: DeepTradingReplayStage): AiScienceTab {
  return stage === "files" ? "files" : "team"
}
