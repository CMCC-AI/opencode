import { Icon } from "@opencode-ai/ui/icon"
import { LayeredAgentDag } from "../agent-workbench/layered-agent-dag"
import { deepInspectDag } from "../agent-workbench/layered-dag-presets"
import { WorkbenchStatCard } from "../agent-workbench/stat-card"
import { WorkbenchTeamPanel } from "../agent-workbench/team-panel"
import { formatCaseCharacterCount } from "@/utils/cmcc-cases"
import { For, Match, Show, Switch, createMemo } from "solid-js"
import { StatusBadge } from "../deeptrading/deeptrading-session-view"
import { useDeepInspectWorkbench } from "./workbench-context"

export function DeepInspectTeamTab() {
  const context = useDeepInspectWorkbench()
  const stats = createMemo(() => {
    const tokenCount = context.workbench().stats.tokenCount
    const reportLength = context.reportLength()
    return [
      {
        metric: "elapsed",
        label: "思考时间",
        value: formatElapsed(context.workbench().stats.elapsedMs),
      },
      {
        metric: "tokens",
        label: "消耗 token",
        value: tokenCount === undefined ? "--" : formatNumber(tokenCount),
      },
      {
        metric: "report-length",
        label: "报告篇幅",
        value: context.workbench().loading || reportLength === undefined ? "--" : formatCaseCharacterCount(reportLength),
      },
      {
        metric: "experts",
        label: "专家团",
        value: `${context.workbench().stats.expertCount} 位`,
      },
    ] as const
  })

  return (
    <div class="flex size-full min-h-0 flex-col gap-3 px-3 py-3">
      <section data-workbench-stats aria-label="DeepInspect 统计" class="grid grid-cols-4 gap-1.5">
        <For each={stats()}>{(stat) => <WorkbenchStatCard {...stat} />}</For>
      </section>

      <WorkbenchTeamPanel
        replaying={context.replay.isReplaying()}
        dagMinHeight={deepInspectDag.minHeight}
        dag={
          <LayeredAgentDag
            definition={deepInspectDag}
            nodes={context.workbench().agents}
            selectedAgentId={context.selectedAgentId()}
            onSelect={context.selectAgent}
          />
        }
        progress={
          <section class="flex shrink-0 items-center gap-3 border-y border-[#e2e7f0] bg-[#fbfcff] px-4 py-2.5">
            <h3 class="m-0 shrink-0 text-[12px] font-semibold leading-5 text-[#4563a5]">分析流程：</h3>
            <div class="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[#e7ebf4]">
              <span
                class="block h-full rounded-full bg-[#5878c8] transition-[width]"
                style={{ width: `${context.progressPercent()}%` }}
              />
            </div>
          </section>
        }
        details={
          <section class="flex min-h-0 flex-col bg-white">
            <header class="shrink-0 border-b border-[#edf0f5] px-4 py-2.5">
              <h3 class="m-0 text-[13px] font-semibold leading-5 text-[#293142]">详情信息</h3>
            </header>
            <div class="deeptrading-scrollbar min-h-0 flex-1 overflow-y-auto px-3 py-3">
              <Switch>
                <Match when={context.selectedAgentId() === "overview"}>
                  <DetailEmpty>请选择上方一级专家查看执行记录</DetailEmpty>
                </Match>
                <Match when={context.executions().length > 0}>
                  <div class="space-y-2">
                    <For each={context.executions()}>
                      {(execution) => (
                        <div class="flex w-full min-w-0 items-center gap-2 rounded-[7px] border border-[#e3e7ef] bg-[#fafbfc] px-2.5 py-2">
                          <span class="flex size-8 shrink-0 items-center justify-center rounded-[6px] bg-[#e7ecf7] text-[#5670ad]">
                            <Icon name="fork" class="size-4" />
                          </span>
                          <span class="min-w-0 flex-1">
                            <span class="flex min-w-0 items-center gap-1.5">
                              <strong class="block min-w-0 truncate text-[12px] font-medium leading-4 text-[#343b4a]">
                                {execution.title}
                              </strong>
                              <Show when={execution.current}>
                                <small class="shrink-0 rounded-[4px] bg-[#eaf1ff] px-1.5 py-0.5 text-[9px] text-[#4d6fb9]">
                                  当前结果
                                </small>
                              </Show>
                            </span>
                            <small class="block text-[10px] leading-4 text-[#8a91a0]">
                              {formatTimestamp(execution.startedAt)}
                            </small>
                          </span>
                          <StatusBadge status={execution.status} />
                        </div>
                      )}
                    </For>
                  </div>
                </Match>
                <Match when={true}>
                  <DetailEmpty>当前专家暂无执行记录</DetailEmpty>
                </Match>
              </Switch>
            </div>
          </section>
        }
      />
    </div>
  )
}

function DetailEmpty(props: { children: string }) {
  return (
    <div class="flex h-full min-h-24 items-center justify-center px-4 text-center text-[11px] leading-5 text-[#8a92a1]">
      {props.children}
    </div>
  )
}

function formatElapsed(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1_000))
  const hours = Math.floor(seconds / 3_600)
  const minutes = Math.floor((seconds % 3_600) / 60)
  const remainder = seconds % 60
  if (hours > 0) return `${hours}时${minutes}分${remainder}秒`
  if (minutes > 0) return `${minutes}分${remainder}秒`
  return `${remainder}秒`
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("zh-CN").format(value)
}

function formatTimestamp(value?: number) {
  if (!value) return "时间未知"
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(value)
}
