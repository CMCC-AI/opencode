import { Show, useContext } from "solid-js"
import watchReplay from "@/assets/chat/watch-replay.svg"
import { MobileHistoryContext } from "./mobile-history-context"
import "./results-panel.css"

export function WorkbenchReplayToolbar(props: {
  preparing?: boolean
  playing: boolean
  onReplay: () => void
}) {
  if (useContext(MobileHistoryContext)) return null
  return (
    <div role="group" aria-label="回放操作" class="workbench-replay-anchor workbench-replay-toolbar">
      <button
        type="button"
        class="workbench-replay-action"
        data-playing={props.playing ? "" : undefined}
        aria-label={props.playing ? "停止回放" : "看回放"}
        aria-busy={props.preparing}
        disabled={props.preparing}
        onClick={props.onReplay}
      >
        <Show when={props.playing} fallback={<img src={watchReplay} alt="" width="74" height="32" />}>
          停止回放
        </Show>
      </button>
    </div>
  )
}
