import { Markdown } from "@opencode-ai/session-ui/markdown"
import { IconButton } from "@opencode-ai/ui/icon-button"
import { Icon } from "@opencode-ai/ui/icon"
import { Tooltip } from "@opencode-ai/ui/tooltip"
import { For, Index, Show, createEffect, createMemo, createUniqueId, on, onCleanup, onMount, useContext, type JSX } from "solid-js"
import { createStore } from "solid-js/store"
import { showToast } from "@/utils/toast"
import type { AgentNodeView, AgentWorkbench, WorkbenchMessage } from "./model"
import { completedExpertElapsed } from "./session-adapter"
import { groupWorkbenchMessages } from "./conversation-turns"
import { MobileHistoryContext } from "./mobile-history-context"
import "./card-surfaces.css"
import "./reply-actions.css"

type Vote = "thumbs-up" | "thumbs-down"

export function WorkbenchQuery(props: { workbench: AgentWorkbench; overview: boolean }) {
  const message = createMemo(() => props.workbench.overviewMessages?.find((item) => item.role === "user"))
  return (
    <Show when={!props.overview || props.workbench.overviewMessages === undefined}>
      <Show when={props.workbench.query}>
        <div class="mb-5">
          <WorkbenchMessagePanel
            message={message() ?? { id: "query", role: "user", text: props.workbench.query }}
            cacheKey={`${props.workbench.rootSessionId}:query`}
          />
        </div>
      </Show>
    </Show>
  )
}

export function WorkbenchConversation(props: {
  messages?: WorkbenchMessage[]
  markdown: string
  cacheKey: string
  streaming: boolean
  empty: JSX.Element
  header: () => JSX.Element
}) {
  const messages = createMemo(
    () =>
      props.messages ?? (props.markdown ? [{ id: "legacy", role: "assistant" as const, text: props.markdown }] : []),
  )
  const turns = createMemo(() => groupWorkbenchMessages(messages()))
  const [votes, setVotes] = createStore<Record<string, Vote | undefined>>({})
  return (
    <Show
      when={turns().length}
      fallback={
        <>
          {props.header()}
          {props.empty}
        </>
      }
    >
      <div class="space-y-5" data-component="workbench-conversation">
        <Index each={turns()}>
          {(turn) => {
            const replyKey = () => `${props.cacheKey}:${turn().id}`
            return (
              <div class="min-w-0 space-y-5" data-workbench-turn={turn().id}>
                <Show when={turn().user}>
                  {(user) => <WorkbenchMessagePanel message={user()} cacheKey={`${props.cacheKey}:${user().id}`} />}
                </Show>
                <section class="min-w-0" data-component="workbench-response">
                  <div data-component="workbench-expert-header">{props.header()}</div>
                  <Show when={turn().replies.length} fallback={props.empty}>
                    <div class="workbench-message-group">
                      <div
                        data-component="workbench-response-card"
                        tabIndex={-1}
                        class="w-full min-w-0 space-y-5 rounded-[8px] border border-[#e3e6ed] bg-white px-5 py-5 shadow-[0_2px_10px_rgba(36,42,60,0.04)] sm:px-7"
                      >
                        <Index each={turn().replies}>
                          {(message) => (
                            <WorkbenchMessagePanel
                              message={message()}
                              cacheKey={`${props.cacheKey}:${message().id}`}
                              streaming={props.streaming && message().completedAt === undefined}
                            />
                          )}
                        </Index>
                      </div>
                      <WorkbenchMessageFooter
                        messages={turn().replies}
                        cacheKey={replyKey()}
                        vote={votes[replyKey()]}
                        onVote={(vote) => setVotes(replyKey(), (current) => (current === vote ? undefined : vote))}
                      />
                    </div>
                  </Show>
                </section>
              </div>
            )
          }}
        </Index>
      </div>
    </Show>
  )
}

function WorkbenchQueryText(props: { text: string; messageKey: string }) {
  const lines = 4
  const id = createUniqueId()
  const [state, setState] = createStore({ long: false, expanded: false })
  let content!: HTMLDivElement
  onMount(() => {
    // Measure the unclipped text so reflow is detected even while the preview stays four lines tall.
    const observer = new ResizeObserver(([entry]) => {
      const long = entry.contentRect.height > lines * parseFloat(getComputedStyle(content).lineHeight) + 1
      setState("long", long)
      if (!long) setState("expanded", false)
    })
    observer.observe(content)
    onCleanup(() => observer.disconnect())
  })
  createEffect(on(() => props.messageKey, () => setState("expanded", false), { defer: true }))
  return (
    <>
      <div id={id} class="overflow-clip" style={{ "max-height": state.expanded ? undefined : `${lines}lh` }}>
        <div ref={content} class="[overflow-wrap:anywhere]">{props.text}</div>
      </div>
      <Show when={state.long}>
        <button
          type="button"
          class="mt-1 inline-flex items-center gap-1 text-[13px] font-medium text-[#435f93] hover:underline"
          aria-expanded={state.expanded}
          aria-controls={id}
          onClick={() => setState("expanded", (expanded) => !expanded)}
        >
          {state.expanded ? "收起" : "更多"}
          <Icon name="chevron-down" size="small" class={state.expanded ? "rotate-180" : undefined} />
        </button>
      </Show>
    </>
  )
}

function WorkbenchMessagePanel(props: { message: WorkbenchMessage; cacheKey: string; streaming?: boolean }) {
  const mobileHistory = useContext(MobileHistoryContext)
  return (
    <article
      data-workbench-message={props.message.id}
      data-role={props.message.role}
      class="min-w-0"
      classList={{
        "workbench-message-group ml-auto flex w-fit max-w-[85%] flex-col items-end": props.message.role === "user",
      }}
    >
      <Show
        when={props.message.role === "user"}
        fallback={
          <Markdown
            text={props.message.text}
            cacheKey={props.cacheKey}
            streaming={!!props.streaming}
            class="cmcc-markdown select-text"
          />
        }
      >
        <div
          data-component="workbench-query-bubble"
          tabIndex={-1}
          class="max-w-full whitespace-pre-wrap break-words rounded-[8px] bg-[#e9ecf3] px-4 py-3 text-[14px] leading-6 text-[#323949]"
        >
          <Show when={!mobileHistory} fallback={props.message.text}>
            <WorkbenchQueryText text={props.message.text} messageKey={props.cacheKey} />
          </Show>
        </div>
      </Show>
      <Show when={props.message.attachments?.length}>
        <div
          class="mt-2 flex flex-wrap justify-end gap-2"
          classList={{ "max-w-full": props.message.role === "user", "max-w-[85%]": props.message.role !== "user" }}
          data-component="workbench-attachments"
        >
          <For each={props.message.attachments}>
            {(file) => (
              <div
                class="flex min-w-0 max-w-full items-center gap-2 rounded-[6px] border border-[#dce3f1] bg-white px-3 py-2 text-[12px] text-[#536078]"
                title={file.filename}
              >
                <Icon name="folder" class="size-4 shrink-0" />
                <span class="truncate">{file.filename}</span>
              </div>
            )}
          </For>
        </div>
      </Show>
      <Show when={props.message.role === "user"}>
        <WorkbenchMessageFooter messages={[props.message]} cacheKey={props.cacheKey} />
      </Show>
    </article>
  )
}

function WorkbenchMessageFooter(props: {
  messages: WorkbenchMessage[]
  cacheKey: string
  vote?: Vote
  onVote?: (vote: Vote) => void
}) {
  const [state, setState] = createStore({ copied: false })
  let timer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => clearTimeout(timer))
  createEffect(
    on(
      () => props.cacheKey,
      () => {
        clearTimeout(timer)
        setState("copied", false)
      },
    ),
  )
  const time = createMemo(() => {
    const value = props.messages[0]?.createdAt
    if (value === undefined || !Number.isFinite(value)) return undefined
    const date = new Date(value)
    return Number.isFinite(date.getTime()) ? date : undefined
  })
  const models = createMemo(() => [...new Set(props.messages.map((message) => message.modelID || "模型未知"))])
  const label = () => (props.messages[0]?.role === "user" ? "复制消息" : "复制全部回复")
  const copy = async () => {
    const text = props.messages
      .map((message) => message.text)
      .filter((value) => value.trim())
      .join("\n\n")
    if (!(await copyMessage(text))) {
      showToast({ variant: "error", title: "复制失败", description: "请选中正文手动复制。" })
      return
    }
    setState("copied", true)
    clearTimeout(timer)
    timer = setTimeout(() => setState("copied", false), 2000)
  }
  return (
    <footer
      data-component="workbench-message-footer"
      class="mt-1 flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-5 text-[#7a8292]"
    >
      <Show when={props.onVote}>
        {(onVote) => (
          <For each={["thumbs-up", "thumbs-down"] as const}>
            {(vote) => {
              const name = vote === "thumbs-up" ? "点赞" : "点踩"
              return (
                <Tooltip value={name}>
                  <IconButton
                    type="button"
                    icon={vote}
                    variant="ghost"
                    aria-label={name}
                    aria-pressed={props.vote === vote}
                    onClick={() => onVote()(vote)}
                  />
                </Tooltip>
              )
            }}
          </For>
        )}
      </Show>
      <Tooltip value={state.copied ? "已复制" : label()}>
        <IconButton
          type="button"
          icon={state.copied ? "check" : "copy"}
          variant="ghost"
          aria-label={state.copied ? "已复制" : label()}
          onClick={() => void copy()}
        />
      </Tooltip>
      <Show when={time()} fallback={<span>时间未知</span>}>
        {(date) => <time dateTime={date().toISOString()}>{date().toLocaleString("zh-CN", { hour12: false })}</time>}
      </Show>
      <Show when={props.messages[0]?.role === "assistant"}>
        <For each={models()}>
          {(model) => (
            <span
              class="break-all"
              title={[
                ...new Set(
                  props.messages
                    .filter((message) => (message.modelID || "模型未知") === model)
                    .map((message) => message.providerID)
                    .filter(Boolean),
                ),
              ].join("、")}
            >
              {model}
            </span>
          )}
        </For>
      </Show>
    </footer>
  )
}

export function WorkbenchExpertDuration(props: { node: Pick<AgentNodeView, "status" | "startedAt" | "completedAt"> }) {
  const elapsed = createMemo(() => completedExpertElapsed(props.node))
  const label = createMemo(() => {
    const seconds = Math.floor((elapsed() ?? 0) / 1000)
    const hours = Math.floor(seconds / 3600)
    const minutes = Math.floor((seconds % 3600) / 60)
    return `${hours ? `${hours}时` : ""}${minutes ? `${minutes}分` : ""}${seconds % 60}秒`
  })
  return (
    <Show when={elapsed() !== undefined}>
      <div data-component="expert-duration" class="mt-3 text-right text-[12px] leading-5 text-[#7a8292]">
        用时 {label()}
      </div>
    </Show>
  )
}

async function copyMessage(text: string) {
  // The deployed HTTP origin cannot use the secure-context Clipboard API.
  const textarea = document.createElement("textarea")
  textarea.value = text
  textarea.setAttribute("readonly", "")
  textarea.style.cssText = "position:fixed;opacity:0;pointer-events:none"
  document.body.appendChild(textarea)
  const focused = document.activeElement
  try {
    textarea.select()
    if (document.execCommand("copy")) return true
  } catch {
    // Some browsers expose only the asynchronous clipboard API.
  } finally {
    textarea.remove()
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  }
  if (!navigator.clipboard?.writeText) return false
  return navigator.clipboard.writeText(text).then(
    () => true,
    () => false,
  )
}
