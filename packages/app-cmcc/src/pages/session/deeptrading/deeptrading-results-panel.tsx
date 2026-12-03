import { For, Match, Show, Switch, createEffect } from "solid-js"
import { WorkbenchReplayToolbar } from "../agent-workbench/replay-toolbar"
import { createStore } from "solid-js/store"
import { showToast } from "@/utils/toast"
import { DeepTradingFilesTab, DeepTradingTextReportTab, DeepTradingVisualReportTab } from "./report-tabs"
import type { DeepTradingReplayStage } from "./replay"
import { DeepTradingTeamTab } from "./team-tab"
import { useDeepTradingWorkbench } from "./workbench-context"

type DeepTradingTab = "team" | "files" | "text" | "visual"

const TABS: Array<{ id: DeepTradingTab; label: string }> = [
  { id: "team", label: "分析团队" },
  { id: "files", label: "文件" },
  { id: "text", label: "文字报告" },
  { id: "visual", label: "可视化报告" },
]

export function DeepTradingResultsPanel() {
  const context = useDeepTradingWorkbench()
  const [state, setState] = createStore({ active: "team" as DeepTradingTab, manualReplayTab: false })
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

  const selectTab = (tab: DeepTradingTab) => {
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
        if (started) return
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

  const showReplayBar = () =>
    context.replay.canReplay() || context.replay.isPreparing() || context.replay.isReplaying()

  return (
    <div class="workbench-results @container relative flex size-full min-w-0 flex-col">
      <nav
        class="flex h-12 shrink-0 items-end gap-1 border-b border-[#dfe3ea] bg-white px-3"
        aria-label="DeepTrading 报告页签"
      >
        <For each={TABS}>
          {(tab) => (
            <button
              type="button"
              data-selected={state.active === tab.id ? "" : undefined}
              class="relative h-11 min-w-0 flex-1 px-1 text-[12px] leading-4 text-[#7b8392] hover:text-[#384050] data-[selected]:font-medium data-[selected]:text-[#345897] after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-transparent data-[selected]:after:bg-[#5271b7]"
              onClick={() => selectTab(tab.id)}
            >
              <span class="block truncate">{tab.label}</span>
            </button>
          )}
        </For>
      </nav>
      <div class="min-h-0 flex-1 overflow-hidden">
        <Switch>
          <Match when={state.active === "team"}>
            <div class="size-full overflow-hidden">
              <DeepTradingTeamTab />
            </div>
          </Match>
          <Match when={state.active === "files"}>
            <DeepTradingFilesTab />
          </Match>
          <Match when={state.active === "text"}>
            <DeepTradingTextReportTab />
          </Match>
          <Match when={state.active === "visual"}>
            <DeepTradingVisualReportTab />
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
    </div>
  )
}

function replayTab(stage: DeepTradingReplayStage) {
  if (stage === "files" || stage === "text" || stage === "visual") return stage
  return "team"
}
