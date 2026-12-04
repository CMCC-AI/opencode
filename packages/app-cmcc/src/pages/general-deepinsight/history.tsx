import { createEffect, createMemo, For, on, onCleanup, Show, type Accessor, type JSX } from "solid-js"
import { createStore } from "solid-js/store"
import { useLocation, useNavigate } from "@solidjs/router"
import { DropdownMenu } from "@opencode-ai/ui/dropdown-menu"
import type { Session } from "@opencode-ai/sdk/v2/client"
import { useDockApi } from "@/context/dockapi"
import { CmccHistoryRow } from "@/components/cmcc-history-row"
import { DeleteConfirmation } from "@/components/delete-confirmation"
import { CMCC_DEEP_RESEARCH_PRODUCT } from "@/utils/cmcc-history-product"
import { cmccHistoryTime } from "@/utils/cmcc-history-time"
import { showToast } from "@/utils/toast"
import { langGraphHistory, RESEARCH_API, RESEARCH_UPDATED, type HistoryItem, type LangGraphHistoryItem } from "./model"

const HISTORY_BATCH_SIZE = 64

export function ResearchHistory(props: { sessions: Session[]; renderOpenCode: (session: Accessor<Session>) => JSX.Element }) {
  const dockapi = useDockApi()
  const navigate = useNavigate()
  const location = useLocation()
  const [state, setState] = createStore({
    items: [] as LangGraphHistoryItem[],
    visibleCount: HISTORY_BATCH_SIZE,
    removal: undefined as LangGraphHistoryItem | undefined,
    deleting: false,
  })
  let list!: HTMLDivElement
  let generation = 0
  let disposed = false
  let refreshTimer: ReturnType<typeof setTimeout> | undefined
  const load = async () => {
    const own = ++generation
    if (refreshTimer) clearTimeout(refreshTimer)
    if (dockapi.status !== "authenticated") {
      setState("items", [])
      return
    }
    try {
      const rows = langGraphHistory(await dockapi.research.request<unknown>("/api/dockapi/history?source=langgraph"))
      if (disposed || own !== generation) return
      setState("items", rows)
      if (rows.some((row) => row.status === "running")) refreshTimer = setTimeout(() => void load(), 10000)
    } catch {
      // Older deployments may not have the independent research tables yet. OpenCode history remains usable.
      if (!disposed && own === generation) setState("items", [])
    }
  }
  const scope = createMemo(() => JSON.stringify([dockapi.status, dockapi.user?.id, dockapi.workspace?.directoryPath]))
  createEffect(on(scope, () => {
    setState({ items: [], visibleCount: HISTORY_BATCH_SIZE })
    list.scrollTop = 0
    void load()
  }))
  const onUpdate = () => void load()
  window.addEventListener(RESEARCH_UPDATED, onUpdate)
  onCleanup(() => {
    disposed = true
    generation++
    if (refreshTimer) clearTimeout(refreshTimer)
    window.removeEventListener(RESEARCH_UPDATED, onUpdate)
  })
  const history = createMemo((): HistoryItem<Session>[] =>
    [
      ...props.sessions.map((session) => ({ source: "opencode" as const, session })),
      ...state.items.map((session) => ({ source: "langgraph" as const, session })),
    ].sort(
      (a, b) =>
        (b.source === "langgraph" ? Date.parse(b.session.updatedAt) : b.session.time.updated ?? b.session.time.created) -
        (a.source === "langgraph" ? Date.parse(a.session.updatedAt) : a.session.time.updated ?? a.session.time.created),
    ),
  )
  // Metadata and polling can replace every row object. Key the DOM by source and ID, not object identity.
  const byKey = createMemo(() => new Map(history().map((item) => [
    item.source === "opencode" ? `opencode:${item.session.id}` : `langgraph:${item.session.sourceId}`,
    item,
  ] as const)))
  const showMoreOnScroll = () => {
    if (state.visibleCount >= history().length || list.scrollTop <= 0) return
    if (list.scrollHeight - list.clientHeight - list.scrollTop <= 96) {
      setState("visibleCount", (count) => count + HISTORY_BATCH_SIZE)
    }
  }
  const mutate = async (item: LangGraphHistoryItem, action: "rename" | "delete") => {
    const title = action === "rename" ? window.prompt("任务名称", item.title) : undefined
    if (action === "rename" && !title?.trim()) return
    try {
      await dockapi.research.request(`${RESEARCH_API}/sessions/${encodeURIComponent(item.sourceId)}`, {
        method: action === "rename" ? "PATCH" : "DELETE",
        ...(title ? { body: JSON.stringify({ title }) } : {}),
      })
      await load()
      if (action === "delete" && location.pathname.endsWith(`/session/${item.sourceId}`))
        navigate("/general-deepinsight")
      window.dispatchEvent(new CustomEvent(RESEARCH_UPDATED, { detail: "mutation" }))
      return true
    } catch (error) {
      showToast({ variant: "error", title: "操作失败", description: String(error) })
      return false
    }
  }
  const deleteTask = async () => {
    const item = state.removal
    if (!item || state.deleting) return
    setState("deleting", true)
    try {
      if (await mutate(item, "delete")) setState("removal", undefined)
    } finally {
      setState("deleting", false)
    }
  }
  return (
    <div ref={list} onScroll={showMoreOnScroll} class="cmcc-sidebar-history min-h-0 flex-1 overflow-y-auto px-3 pb-4">
      <For each={[...byKey().keys()].slice(0, state.visibleCount)} fallback={<div class="px-2 py-5 text-center text-[13px] text-[#9294ad]">暂无历史任务</div>}>
        {(key) => {
          const row = () => byKey().get(key)
          if (key.startsWith("opencode:")) {
            const session = () => {
              const item = row()
              return item?.source === "opencode" ? item.session : undefined
            }
            return <Show when={session()}>{props.renderOpenCode}</Show>
          }
          const research = () => {
            const item = row()
            return item?.source === "langgraph" ? item.session : undefined
          }
          return <Show when={research()}>{(session) => (
            <CmccHistoryRow
              source="langgraph"
              title={session().title}
              active={location.pathname.endsWith(`/session/${session().sourceId}`)}
              running={session().status === "running"}
              product={CMCC_DEEP_RESEARCH_PRODUCT}
              timeLabel={cmccHistoryTime(Date.parse(session().updatedAt))}
              disabled={!session().capabilities.open}
              onOpen={() => navigate(`/general-deepinsight/session/${session().sourceId}`)}
              menuLabel="研究任务操作"
              menu={
                <>
                  <Show when={dockapi.user?.casePublishAllowed && session().status === "completed"}>
                    <DropdownMenu.Item
                      onSelect={() => navigate(`/general-deepinsight/session/${session().sourceId}?publish=1`)}
                    >
                      <DropdownMenu.ItemLabel>添加至案例库</DropdownMenu.ItemLabel>
                    </DropdownMenu.Item>
                  </Show>
                  <Show when={session().capabilities.rename}>
                    <DropdownMenu.Item onSelect={() => void mutate(session(), "rename")}>
                      <DropdownMenu.ItemLabel>重命名</DropdownMenu.ItemLabel>
                    </DropdownMenu.Item>
                  </Show>
                  <Show when={session().capabilities.delete}>
                    <DropdownMenu.Item onSelect={() => setState("removal", session())}>
                      <DropdownMenu.ItemLabel>删除</DropdownMenu.ItemLabel>
                    </DropdownMenu.Item>
                  </Show>
                </>
              }
            />
          )}</Show>
        }}
      </For>
      <Show when={state.removal} keyed>
        {(item) => (
          <DeleteConfirmation
            title="删除历史任务"
            message={`确定删除“${item.title}”吗？`}
            description="删除后，该研究任务将从历史任务列表移除。"
            pending={state.deleting}
            onCancel={() => setState("removal", undefined)}
            onConfirm={() => void deleteTask()}
          />
        )}
      </Show>
    </div>
  )
}
