import type { AssistantMessage, Part, Session, UserMessage } from "@opencode-ai/sdk/v2/client"
import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, Show, untrack } from "solid-js"
import { createStore } from "solid-js/store"
import { DropdownMenu } from "@opencode-ai/ui/dropdown-menu"
import { Icon } from "@opencode-ai/ui/icon"
import { useI18n } from "@opencode-ai/ui/context/i18n"
import { useDialog } from "@opencode-ai/ui/context/dialog"
import { ImagePreview } from "@opencode-ai/ui/image-preview"
import { ReplyMarkdown } from "@opencode-ai/session-ui/reply-markdown"
import lingxi from "@/assets/chat/draft-lingxi.png"
import deepinsight from "@/assets/chat/team-avatars/deepinsight.png"
import finance from "@/assets/chat/team-avatars/deeptrading.png"
import shopping from "@/assets/chat/team-avatars/shoppers-pro.png"
import deeplens from "@/assets/chat/team-avatars/deeplens.svg"
import { PromptInput } from "@/components/prompt-input"
import { ACCEPTED_IMAGE_TYPES } from "@/constants/file-picker"
import { useLocal } from "@/context/local"
import { usePrompt } from "@/context/prompt"
import { useSDK } from "@/context/sdk"
import { useServerSync } from "@/context/server-sync"
import { useSync } from "@/context/sync"
import { useTabs } from "@/context/tabs"
import { createPromptInputController } from "@/pages/session/composer"
import { SessionQuestionDock as QuestionDock } from "@/pages/session/composer/session-question-dock"
import { SessionPermissionDock as PermissionDock } from "@/pages/session/composer/session-permission-dock"
import { useSessionKey } from "@/pages/session/session-layout"
import { createTimelineModel } from "@/pages/session/timeline/model"
import { splitClassicProgress } from "@/pages/session/timeline/classic-progress"
import { reasoningHeading } from "@/pages/session/timeline/reasoning-heading"
import { artifactReportFiles } from "@/pages/session/artifact-preview"
import { scanSessionArtifactFiles, sessionArtifactRoot } from "@/pages/session/agent-workbench/artifact-files"
import { QUICK_PRESETS_BY_TEAM } from "@/utils/quick-presets"
import { showToast } from "@/utils/toast"
import type { MobileAssistant } from "./history"
import { financeAnalysisAgent, mobileAssistants, mobileSkills } from "./assistants"

const avatars: Record<MobileAssistant, string> = { lingxi, deepinsight, finance, shopping, deeplens }
const assistants = Object.keys(mobileAssistants) as MobileAssistant[]
const presets = QUICK_PRESETS_BY_TEAM.deeptrading
const researchReports = new Set(["50-report.md", "65-quick-report.html", "66-quick-report.pdf"])

function AssistantAvatar(props: { assistant: MobileAssistant }) {
  return <img src={avatars[props.assistant]} alt="" />
}

export function MobileConversation(props: {
  draftID?: string
  session?: Session
  existing?: { assistant: MobileAssistant; agent: string }
}) {
  const sdk = useSDK()
  const sync = useSync()
  const serverSync = useServerSync()
  const tabs = useTabs()
  const local = useLocal()
  const prompt = usePrompt()
  const route = useSessionKey()
  const id = () => props.session?.id
  const info = () => id() ? sync().session.get(id()!) ?? props.session : undefined
  const draftAgent = () => props.draftID ? tabs.draft(props.draftID).agent : undefined
  const [assistant, setAssistant] = createSignal<MobileAssistant>(
    props.existing?.assistant ?? assistants.find((key) => mobileAssistants[key].agent === draftAgent()) ??
    (draftAgent() === financeAnalysisAgent ? "finance" : "lingxi"),
  )
  const [group, setGroup] = createSignal(draftAgent() === financeAnalysisAgent ? presets.groups[0]?.id ?? "" : "")
  const [item, setItem] = createSignal("")
  const controls = createPromptInputController({ sessionKey: route.sessionKey, sessionID: id, queryOptions: serverSync().queryOptions })
  const available = (key: MobileAssistant) => {
    const agent = mobileAssistants[key].agent
    return !!agent && ((key !== "deepinsight" && key !== "deeplens") || controls().agents.available.some((entry) => entry.name === agent))
  }
  const agent = () => props.existing?.agent ?? (assistant() === "finance" && group() ? financeAnalysisAgent : mobileAssistants[assistant()].agent)
  const setDraftAgent = (key: MobileAssistant, next: string | undefined) => {
    if (props.draftID) tabs.updateDraft(props.draftID, { agent: next, expertID: mobileAssistants[key].expertID })
  }
  const select = (key: MobileAssistant) => {
    if (!available(key)) return
    setAssistant(key)
    setGroup("")
    setItem("")
    setDraftAgent(key, mobileAssistants[key].agent)
  }
  const setCategory = (next: string) => {
    setGroup(next)
    setItem("")
    setDraftAgent("finance", next ? financeAnalysisAgent : mobileAssistants.finance.agent)
  }
  const applyPreset = (text: string) => prompt.set([
    { type: "text", content: text, start: 0, end: text.length },
    ...prompt.current().filter((part) => part.type === "image"),
  ], text.length)
  const selectedGroup = createMemo(() => presets.groups.find((entry) => entry.id === group()))
  const timeline = createTimelineModel({ sessionID: id, revertMessageID: () => info()?.revert?.messageID })
  const turns = createMemo(() => {
    const limit = info()?.revert?.messageID
    const groups = new Map<string, { user?: UserMessage; replies: AssistantMessage[] }>()
    for (const message of timeline.messages()) {
      const parent = message.role === "user" ? message.id : message.parentID
      if (limit && parent >= limit) continue
      const turn = groups.get(parent) ?? { replies: [] }
      if (message.role === "user") turn.user = message
      else turn.replies.push(message)
      groups.set(parent, turn)
    }
    return groups
  })
  createEffect(on(() => timeline.lastUserMessage()?.id, () => {
    const latest = timeline.lastUserMessage()
    if (latest) local.session.restore(latest)
  }))
  createEffect(() => {
    const sessionID = id()
    if (!sessionID) return
    serverSync().session.pin(sessionID)
    onCleanup(() => serverSync().session.unpin(sessionID))
  })
  const working = () => sync().data.session_working(id() ?? "")
  let scroll!: HTMLDivElement
  let follow = true
  const [history, setHistory] = createStore<{ first?: string; state: "idle" | "loading" | "error" }>({ state: "idle" })
  const keys = createMemo(() => [...turns().keys()].sort())
  const visibleKeys = createMemo(() => keys().filter((key) => history.first !== undefined && key >= history.first))
  const older = () => !!history.first && (keys()[0] < history.first || timeline.history.more())
  let disposed = false
  onCleanup(() => { disposed = true })
  const loadTurn = async () => {
    const sessionID = id()
    if (!sessionID || history.state === "loading" || timeline.history.loading()) return
    const first = history.first
    const previous = () => first ? keys().findLast((key) => key < first) : keys().at(-1)
    let target = previous()
    setHistory("state", "loading")
    try {
      // The API pages individual messages. Stop as soon as the requested turn includes its question.
      while ((!target || !turns().get(target)?.user) && timeline.history.more()) {
        const count = timeline.messages().length
        await sync().session.history.loadMore(sessionID, 16)
        if (disposed || id() !== sessionID) return
        target ??= previous()
        if (timeline.history.more() && timeline.messages().length === count) throw new Error("History did not advance")
      }
      if (target) {
        const anchor = first && scroll?.querySelector<HTMLElement>(".di-mobile-turn")
        const top = anchor ? anchor.getBoundingClientRect().top : 0
        if (first) follow = false
        setHistory("first", target)
        if (anchor) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
          if (!disposed && anchor.isConnected) scroll.scrollTop += anchor.getBoundingClientRect().top - top
        }
      }
      if (!disposed) setHistory("state", "idle")
    } catch {
      if (!disposed) setHistory("state", "error")
    }
  }
  createEffect(() => {
    if (history.first || history.state !== "idle" || !timeline.ready()) return
    const latest = keys().at(-1)
    if (working() && latest && turns().get(latest)?.user) {
      setHistory("first", latest)
      return
    }
    if (timeline.resource.loading || timeline.history.loading()) return
    if (keys().length || timeline.history.more()) untrack(() => void loadTurn())
  })
  let pull: Touch | undefined
  const downloadFiles = () => id() && !working() && assistant() !== "deeplens"
    ? sessionArtifactRoot(sdk().directory, info()?.metadata)
    : undefined
  const [files, fileActions] = createResource(downloadFiles, async (root) => {
    const { paths } = await scanSessionArtifactFiles({
      directory: sdk().directory,
      root,
      list: async (path) => (await sdk().client.file.list({ path }, { throwOnError: true })).data ?? [],
    })
    const list = paths.filter((path) =>
      !/(?:^|\/)(?:inputs|attachments)\//.test(path) &&
      (assistant() !== "deepinsight" || researchReports.has(path.split("/").at(-1) ?? "")),
    ).map((path) => ({ path }))
    return [...artifactReportFiles(list, "text"), ...artifactReportFiles(list, "visual")]
  })
  const [downloading, setDownloading] = createSignal("")
  const download = async (path: string) => {
    if (downloading()) return
    setDownloading(path)
    try {
      const result = await sdk().client.file.download({ path }, { parseAs: "blob", throwOnError: true })
      if (result.data instanceof Blob) downloadMobileBlob(result.data, path.split("/").at(-1)!)
      else throw new Error("报告不可下载")
    } catch {
      showToast({ variant: "error", title: "报告下载失败" })
    } finally {
      setDownloading("")
    }
  }
  const [retrying, setRetrying] = createSignal(false)
  const retry = async () => {
    if (!id() || retrying()) return
    setRetrying(true)
    try {
      await sync().session.sync(id()!, { force: true })
    } catch {
      showToast({ variant: "error", title: "对话加载失败，请重试" })
    } finally {
      setRetrying(false)
    }
  }
  const question = () => id() ? sync().data.question[id()!]?.[0] : undefined
  const permission = () => id() ? sync().data.permission[id()!]?.[0] : undefined
  const [responding, setResponding] = createSignal(false)
  const decide = async (response: "once" | "always" | "reject") => {
    const request = permission()
    if (!request || responding()) return
    setResponding(true)
    try {
      await sdk().client.permission.reply({ requestID: request.id, reply: response }, { throwOnError: true })
    } catch {
      showToast({ variant: "error", title: "权限操作失败" })
    } finally {
      setResponding(false)
    }
  }
  return (
    <div class="di-mobile-conversation">
      <Show when={id()} fallback={
        <section class="di-mobile-greeting">
          <div class="di-mobile-assistant">
            <AssistantAvatar assistant={assistant()} />
            <span>您好，我是</span>
            <DropdownMenu placement="bottom-start">
              <DropdownMenu.Trigger class="di-mobile-assistant-trigger" aria-label="选择助手">
                {mobileAssistants[assistant()].name}<Icon name="chevron-down" />
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content class="di-mobile-assistant-menu">
                  <For each={assistants}>
                    {(key) => <DropdownMenu.Item disabled={!available(key)} onSelect={() => select(key)}>
                      <AssistantAvatar assistant={key} />
                      <DropdownMenu.ItemLabel>{mobileAssistants[key].name}</DropdownMenu.ItemLabel>
                      <Show when={available(key)} fallback={<small>暂未开放</small>}>
                        <Show when={key === assistant()}><Icon name="check" /></Show>
                      </Show>
                    </DropdownMenu.Item>}
                  </For>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu>
          </div>
          <h2>DeepInsight深度洞察</h2>
          <p>您的私人研究助理，一键生成博士级深度研究报告，AI赋能产业洞察</p>
        </section>
      }>
        <div ref={scroll} class="di-mobile-scroll" onScroll={() => {
          follow = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 80
        }} onTouchStart={(e) => {
          pull = scroll.scrollTop <= 1 && older() && e.touches.length === 1 ? e.touches[0] : undefined
        }} onTouchCancel={() => { pull = undefined }} onTouchEnd={(e) => {
          const start = pull
          pull = undefined
          const end = e.changedTouches[0]
          if (!start || !end || end.identifier !== start.identifier) return
          const dy = end.clientY - start.clientY
          if (dy >= 48 && dy > Math.abs(end.clientX - start.clientX) && older()) void loadTurn()
        }}>
          <div class="di-mobile-messages" ref={(el) => {
            const observer = new ResizeObserver(() => { if (follow && scroll) scroll.scrollTop = scroll.scrollHeight })
            observer.observe(el)
            onCleanup(() => observer.disconnect())
          }}>
            <Show when={timeline.ready()} fallback={
              <Show when={timeline.resource.error} fallback={<p class="di-mobile-state" role="status">正在加载对话…</p>}>
                <button class="di-mobile-history-status" type="button" disabled={retrying()} onClick={() => void retry()}>加载失败，重试</button>
              </Show>
            }>
              <Show when={older() || history.state === "error" || (!history.first && history.state === "loading")}>
                <button class="di-mobile-history-status" type="button" disabled={history.state === "loading" || timeline.history.loading()}
                  onClick={() => void loadTurn()}>
                  {history.state === "error" ? "历史消息加载失败，重试" : history.state === "loading" ? "正在加载…" : "加载更早消息"}
                </button>
              </Show>
              <For each={visibleKeys()}>{(key) => <>
                <Show when={turns().get(key)?.user}>
                  {(message) => <article class="di-mobile-turn" data-speaker="user">
                    <MobileQuestion message={message()} />
                  </article>}
                </Show>
                <MobileReply messages={turns().get(key)?.replies ?? []} assistant={assistant()}
                  started={turns().get(key)?.user?.time.created}
                  working={working() && key === timeline.lastUserMessage()?.id} />
              </>}</For>
              <Show when={!files.error} fallback={<button class="di-mobile-history-status" type="button" onClick={() => void fileActions.refetch()}>报告列表加载失败，重试</button>}>
                <For each={downloadFiles() ? files.latest ?? [] : []}>
                  {(file) => <button class="di-mobile-download" type="button" disabled={!!downloading()} onClick={() => void download(file.path)}>
                    <Icon name="download" />
                    <span>{file.path.split("/").at(-1)}</span>
                  </button>}
                </For>
              </Show>
            </Show>
          </div>
        </div>
      </Show>
      <div class="di-mobile-compose">
        <Show when={!id() && assistant() === "finance"}>
          <div class="di-mobile-finance">
            <div class="di-mobile-finance-modes" role="group" aria-label="财经模式">
              <button type="button" aria-pressed={!group()} onClick={() => {
                setCategory("")
                if (presets.lite.prompt) applyPreset(presets.lite.prompt)
              }}>{presets.lite.label}</button>
              <span class="di-mobile-finance-divider" aria-hidden="true" />
              <label classList={{ active: !!group() }}>
                <span aria-hidden="true">{selectedGroup()?.label ?? "行业分析"}</span>
                <select aria-label="财经分析分类" value={group()}
                  onPointerDown={(e) => e.currentTarget.toggleAttribute("data-pointer-focus", true)}
                  onKeyDown={(e) => e.currentTarget.removeAttribute("data-pointer-focus")}
                  onBlur={(e) => e.currentTarget.removeAttribute("data-pointer-focus")}
                  onChange={(e) => setCategory(e.currentTarget.value)}>
                  <option value="" disabled hidden>行业分析</option>
                  <For each={presets.groups}>{(entry) => <option value={entry.id}>{entry.label}</option>}</For>
                </select>
              </label>
            </div>
            <Show when={selectedGroup()}>
              {(entry) => <div class="di-mobile-finance-items" role="group" aria-label="财经分析小类">
                <For each={entry().items}>{(preset) => <button type="button" aria-pressed={item() === preset.id} onClick={() => {
                  setItem(preset.id)
                  applyPreset(preset.prompt)
                }}>{preset.label}</button>}</For>
              </div>}
            </Show>
          </div>
        </Show>
        <Show when={question()} fallback={
          <Show when={permission()} keyed fallback={
            <PromptInput
              controls={controls()}
              variant="mobile"
              mobileImages={assistant() === "deeplens"}
              mobileUnavailable={!available(assistant())}
              artifactSkill={mobileSkills[assistant()]}
              selectedExpertAgent={agent()}
              onSubmit={() => { follow = true }}
            />
          }>
            {(request) => <PermissionDock request={request} responding={responding()} onDecide={(response) => void decide(response)} />}
          </Show>
        } keyed>
          {(request) => <QuestionDock request={request} onSubmit={() => { follow = true }} />}
        </Show>
      </div>
    </div>
  )
}

const isVisibleText = (part: Part): part is Extract<Part, { type: "text" }> =>
  part.type === "text" && !part.synthetic && !part.ignored
const isProcessPart = (part: Part) => part.type === "reasoning" || part.type === "tool"
type ProcessPart = Extract<Part, { type: "reasoning" | "tool" }>

function MobileReply(props: { messages: AssistantMessage[]; assistant: MobileAssistant; started?: number; working: boolean }) {
  const sync = useSync()
  const i18n = useI18n()
  const last = () => props.messages.at(-1)
  const messages = createMemo(() => new Map(props.messages.map((message) => [message.id, message])))
  const layout = createMemo(() => {
    const parts = props.messages.flatMap((message) => (sync().data.part[message.id] ?? [])
      .filter((p) => isProcessPart(p) || isVisibleText(p)))
    const end = last()
    const finished = !props.working && !!end?.finish && !end.error && !["tool-calls", "unknown"].includes(end.finish)
    const split = splitClassicProgress(parts.map((part) => ({ part, messageID: part.messageID })), finished)
    const answer = split.answer.map(({ part }) => part).filter((p) => p.type === "text")
    const body = new Set<Part>(answer)
    // Mobile question prompts live in the composer. Keep their tool steps in the timeline with the other tools.
    const progress = parts.filter((part) => !body.has(part))
    return { answer, progress }
  })
  const activeStep = createMemo(() => {
    const message = last()
    if (!props.working || !message || message.error || message.time.completed !== undefined) return
    const parts = sync().data.part[message.id] ?? []
    for (let i = parts.length - 1; i >= 0; i--) {
      const part = parts[i]
      if (isVisibleText(part)) return
      if (part.type === "reasoning" && part.time?.end === undefined) return part.id
      if (part.type === "tool" && (part.state.status === "pending" || part.state.status === "running")) return part.id
    }
  })
  const error = () => props.messages.some((message) => message.error)
  const hasReply = createMemo(() => error() || layout().progress.some((part) => part.type === "tool" || /\S/.test(part.text))
    || layout().answer.some((part) => /\S/.test(part.text)))
  const meta = createMemo(() => {
    if (props.working || props.started === undefined) return
    const last = props.messages.at(-1)
    const end = last?.time.completed
    if (!last || end === undefined || end < props.started || (last.finish === "tool-calls" && !last.error)) return
    const seconds = Math.round((end - props.started) / 1000)
    const duration = seconds < 60
      ? i18n.t("ui.message.duration.seconds", { count: seconds })
      : i18n.t("ui.message.duration.minutesSeconds", { minutes: Math.floor(seconds / 60), seconds: seconds % 60 })
    const model = sync().data.provider.all.get(last.providerID)?.models[last.modelID]?.name ?? last.modelID
    const agent = last.agent
    return [agent && agent[0].toUpperCase() + agent.slice(1), model, duration,
      last.error?.name === "MessageAbortedError" && i18n.t("ui.message.interrupted")].filter(Boolean).join(" · ")
  })
  return (
    <Show when={props.working || hasReply()}>
      <article class="di-mobile-turn" data-speaker="assistant">
        <header><AssistantAvatar assistant={props.assistant} />{mobileAssistants[props.assistant].name}</header>
        <Show when={hasReply()} fallback={<p class="di-mobile-status" role="status">正在思考…</p>}>
          <Show when={layout().progress.length}>
            <details class="di-mobile-process" open={props.working}>
              <summary>{props.working ? "正在思考" : "思考过程"}<Icon name="chevron-right" size="small" /></summary>
              <div class="di-mobile-process-list">
                <For each={layout().progress}>{(part) => part.type === "text" ? <p>{part.text}</p> :
                  <ThinkingStep part={part} live={activeStep() === part.id} />
                }</For>
              </div>
            </details>
          </Show>
          <For each={layout().answer}>{(part) => <div class="di-mobile-reply-part">
            <ReplyMarkdown text={part.text} cacheKey={part.id} streaming={messages().get(part.messageID)?.time.completed === undefined}
              interrupted={!!messages().get(part.messageID)?.error} />
          </div>}</For>
          <Show when={error()}><p class="di-mobile-status" role="status">回复未完成，请重新发送。</p></Show>
          <Show when={meta()}>{(value) => <footer class="mt-2 text-12-regular text-text-weak">{value()}</footer>}</Show>
        </Show>
      </article>
    </Show>
  )
}

function ThinkingStep(props: { part: ProcessPart; live: boolean }) {
  const title = () => {
    const part = props.part
    if (part.type === "reasoning") return reasoningHeading(part.text) || "思考"
    return ("title" in part.state && part.state.title?.trim()) || part.tool
  }
  let viewport!: HTMLDivElement
  let content!: HTMLDivElement
  createEffect(() => {
    if (!props.live) return
    const follow = () => { viewport.scrollTop = viewport.scrollHeight }
    const observer = new ResizeObserver(follow)
    observer.observe(content)
    follow()
    onCleanup(() => observer.disconnect())
  })
  return (
    <details class="di-mobile-step" open={props.live} data-live={props.live ? "" : undefined}>
      <summary onClick={(event) => { if (props.live) event.preventDefault() }}>
        {title()}<Icon name="chevron-right" size="small" />
      </summary>
      <div class="di-mobile-process-viewport" ref={viewport}>
        <div ref={content}>
          <p>{props.part.type === "tool" ? `工具：${props.part.tool}` : props.part.text}</p>
        </div>
      </div>
    </details>
  )
}

function MobileQuestion(props: { message: UserMessage }) {
  const sync = useSync()
  const dialog = useDialog()
  const parts = () => sync().data.part[props.message.id] ?? []
  return (
    <>
      <For each={parts().filter(isVisibleText)}>{(part) => <p>{part.text}</p>}</For>
      <For each={parts().filter((part) => part.type === "file")}>{(part) => {
        const [failed, setFailed] = createSignal<string>()
        const image = () => ACCEPTED_IMAGE_TYPES.includes(part.mime) && part.url.startsWith(`data:${part.mime};base64,`) && failed() !== part.url
        return <Show when={image()} fallback={<span class="di-mobile-attachment"><Icon name="file-tree" />{part.filename ?? "附件"}</span>}>
          <button type="button" class="di-mobile-photo" aria-label={`查看大图：${part.filename ?? "图片"}`}
            onClick={() => dialog.show(() => <ImagePreview src={part.url} alt={part.filename ?? "图片"} />)}>
            <img src={part.url} alt={part.filename ?? "图片"} onError={() => setFailed(part.url)} />
          </button>
        </Show>
      }}</For>
    </>
  )
}

export function downloadMobileBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
