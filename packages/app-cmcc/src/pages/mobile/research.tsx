import { createEffect, createResource, createSignal, onCleanup, Show } from "solid-js"
import { Dynamic } from "solid-js/web"
import { useDockApi } from "@/context/dockapi"
import { useServerSync } from "@/context/server-sync"
import { showToast } from "@/utils/toast"
import { ResearchResultView } from "../general-deepinsight/result-view"
import { RESEARCH_API, type ResearchDetail } from "../general-deepinsight/model"
import { MobileHistoryContext } from "../session/agent-workbench/mobile-history-context"
import { downloadMobileBlob } from "./conversation"
import { workbenches, type MobileWorkbench } from "./workbenches"
import "../general-deepinsight/research.css"

export default function MobileResearchHistory(props: { workbench?: MobileWorkbench; id: string }) {
  return (
    <MobileHistoryContext.Provider value={true}>
      <Show when={props.workbench} fallback={<LangGraphHistory id={props.id} />}>
        {(kind) => <OpenCodeHistory id={props.id} workbench={kind()} />}
      </Show>
    </MobileHistoryContext.Provider>
  )
}

function OpenCodeHistory(props: { id: string; workbench: MobileWorkbench }) {
  const sync = useServerSync()
  createEffect(() => {
    const id = props.id
    sync().session.pin(id)
    onCleanup(() => sync().session.unpin(id))
  })
  return <Dynamic component={workbenches[props.workbench]} id={props.id} />
}

function LangGraphHistory(props: { id: string }) {
  const dock = useDockApi()
  const [detail, actions] = createResource(() => props.id, (id) =>
    dock.research.request<ResearchDetail>(`${RESEARCH_API}/sessions/${encodeURIComponent(id)}`),
  )
  const [busy, setBusy] = createSignal(false)
  const download = async (kind: "pdf" | "html") => {
    if (busy() || detail()?.session.status !== "completed") return
    setBusy(true)
    try {
      const response = await dock.research.fetch(`${RESEARCH_API}/export-${kind}`, {
        method: "POST",
        body: JSON.stringify({ sessionId: props.id }),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      downloadMobileBlob(await response.blob(), `research-report.${kind}`)
    } catch {
      showToast({ variant: "error", title: "报告下载失败" })
    } finally {
      setBusy(false)
    }
  }
  const noop = () => {}
  return (
    <div class="di-mobile-research general-research">
      <Show when={!detail.error && detail.latest} fallback={
        <Show when={detail.error} fallback={<p class="di-mobile-state" role="status">正在读取研究内容…</p>}>
          <button type="button" class="di-mobile-history-status" onClick={() => void actions.refetch()}>研究内容加载失败，重试</button>
        </Show>
      }>
        {(value) => <ResearchResultView
          detail={value()}
          elapsed={value().conversationData.elapsedUnknown ? "--" : `${Math.floor(value().session.elapsedSeconds / 60)}分${value().session.elapsedSeconds % 60}秒`}
          busy={busy()}
          readOnly
          historyView
          small
          editing={false}
          onNew={noop}
          onSame={noop}
          onStop={noop}
          onStart={noop}
          onEdit={noop}
          onMarkdown={() => downloadMobileBlob(new Blob([value().reportContent], { type: "text/markdown;charset=utf-8" }), "research-report.md")}
          onPdf={() => void download("pdf")}
          onHtml={() => void download("html")}
        />}
      </Show>
    </div>
  )
}
