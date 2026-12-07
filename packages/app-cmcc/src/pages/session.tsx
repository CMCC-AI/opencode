import type { Project, UserMessage } from "@opencode-ai/sdk/v2"
import { useDialog } from "@opencode-ai/ui/context/dialog"
import { createQuery, skipToken, useMutation, useQueryClient } from "@tanstack/solid-query"
import {
  batch,
  onCleanup,
  Show,
  Match,
  Switch,
  createMemo,
  createEffect,
  createComputed,
  on,
  onMount,
  untrack,
} from "solid-js"
import { makeEventListener } from "@solid-primitives/event-listener"
import { createMediaQuery } from "@solid-primitives/media"
import { createResizeObserver } from "@solid-primitives/resize-observer"
import { debounce } from "@solid-primitives/scheduled"
import { useLocal } from "@/context/local"
import { selectionFromLines, useFile, type FileSelection, type SelectedLineRange } from "@/context/file"
import { createStore } from "solid-js/store"
import { ResizeHandle } from "@opencode-ai/ui/resize-handle"
import { Select } from "@opencode-ai/ui/select"
import { Tabs } from "@opencode-ai/ui/tabs"
import { Icon } from "@opencode-ai/ui/icon"
import { createAutoScroll } from "@opencode-ai/ui/hooks"
import { previewSelectedLines } from "@opencode-ai/session-ui/pierre/selection-bridge"
import { Button } from "@opencode-ai/ui/button"
import { showToast } from "@/utils/toast"
import { base64Encode, checksum } from "@opencode-ai/core/util/encode"
import { useLocation, useNavigate, useSearchParams } from "@solidjs/router"
import { NewSessionView, SessionHeader } from "@/components/session"
import { useComments } from "@/context/comments"
import { useDockApi } from "@/context/dockapi"
import { useServerSync } from "@/context/server-sync"
import { useLanguage } from "@/context/language"
import { useLayout } from "@/context/layout"
import { usePrompt } from "@/context/prompt"
import { usePlatform } from "@/context/platform"
import { useSDK } from "@/context/sdk"
import { useServerSDK } from "@/context/server-sdk"
import { useSettings } from "@/context/settings"
import { useSync } from "@/context/sync"
import { useTerminal } from "@/context/terminal"
import { PromptInput } from "@/components/prompt-input"
import { isGeneralConversation } from "./session/general-chat"
import { cmccTeamChatAvatarUrl, cmccTeamExpertByAgent } from "@/utils/cmcc-experts"
import { CMCC_DEEPLENS_PRODUCT, cmccHistoryProduct } from "@/utils/cmcc-history-product"
import "./session/general-chat.css"
import { useSettingsCommand } from "@/components/settings-dialog"
import { type FollowupDraft, sendFollowupDraft } from "@/components/prompt-input/submit"
import {
  createPromptInputController,
  createSessionComposerController,
  createSessionComposerRegionController,
  SessionComposerRegion,
} from "@/pages/session/composer"
import {
  createOpenReviewFile,
  createSessionTabs,
  createSizing,
  focusTerminalById,
  shouldFocusTerminalOnKeyDown,
  shouldShowFileTree,
} from "@/pages/session/helpers"
import { MessageTimeline } from "@/pages/session/timeline/message-timeline"
import { createTimelineModel } from "@/pages/session/timeline/model"
import { type DiffStyle, SessionReviewTab, type SessionReviewTabProps } from "@/pages/session/review-tab"
import { useSessionLayout } from "@/pages/session/session-layout"
import { syncSessionModel } from "@/pages/session/session-model-helpers"
import { SessionSidePanel } from "@/pages/session/session-side-panel"
import rightPanelIcons from "@/assets/chat/right-panel-icons.svg?url&no-inline"
import { DeepInsightResultsPanel } from "@/pages/session/deepinsight/deepinsight-results-panel"
import { DeepInsightSessionView } from "@/pages/session/deepinsight/deepinsight-session-view"
import { shouldUseDeepInsightPage } from "@/pages/session/deepinsight/page-selection"
import { DeepInsightWorkbenchProvider } from "@/pages/session/deepinsight/workbench-context"
import { MstockWorkbenchProvider } from "@/pages/session/mstock/workbench-context"
import { MstockResultsPanel } from "@/pages/session/mstock/mstock-results-panel"
import { MstockSessionView } from "@/pages/session/mstock/mstock-session-view"
import { mstockMention, shouldUseMstockPage } from "@/pages/session/mstock/page-selection"
import { AiScienceResultsPanel } from "@/pages/session/ai-science/ai-science-results-panel"
import { AiScienceSessionView } from "@/pages/session/ai-science/ai-science-session-view"
import { shouldUseAiSciencePage } from "@/pages/session/ai-science/page-selection"
import { AiScienceWorkbenchProvider } from "@/pages/session/ai-science/workbench-context"
import { shouldUseDeepGeoPage } from "@/pages/session/deepgeo/page-selection"
import { DeepGeoWorkbenchProvider } from "@/pages/session/deepgeo/workbench-context"
import { DeepGeoResultsPanel } from "@/pages/session/deepgeo/deepgeo-results-panel"
import { DeepGeoSessionView } from "@/pages/session/deepgeo/deepgeo-session-view"
import { DeepInspectResultsPanel } from "@/pages/session/deepinspect/deepinspect-results-panel"
import { DeepInspectSessionView } from "@/pages/session/deepinspect/deepinspect-session-view"
import { shouldUseDeepInspectPage } from "@/pages/session/deepinspect/page-selection"
import { DeepInspectWorkbenchProvider } from "@/pages/session/deepinspect/workbench-context"
import { DeepTradingSessionView } from "@/pages/session/deeptrading/deeptrading-session-view"
import { DeepTradingResultsPanel } from "@/pages/session/deeptrading/deeptrading-results-panel"
import { shouldUseDeepTradingPage } from "@/pages/session/deeptrading/page-selection"
import { DeepTradingSplitLayout } from "@/pages/session/deeptrading/split-layout"
import { DeepTradingWorkbenchProvider } from "@/pages/session/deeptrading/workbench-context"
import { shouldUseShoppersPage } from "@/pages/session/shoppers/page-selection"
import { ShoppersWorkbenchProvider } from "@/pages/session/shoppers/workbench-context"
import { ShoppersResultsPanel } from "@/pages/session/shoppers/shoppers-results-panel"
import { ShoppersSessionView } from "@/pages/session/shoppers/shoppers-session-view"
import { TerminalPanel } from "@/pages/session/terminal-panel"
import { useComposerCommands } from "@/pages/session/use-composer-commands"
import { useSessionCommands } from "@/pages/session/use-session-commands"
import { useSessionHashScroll } from "@/pages/session/use-session-hash-scroll"
import { shouldUseZhengqiPage } from "@/pages/session/zhengqi/page-selection"
import { ZhengqiWorkbenchProvider } from "@/pages/session/zhengqi/workbench-context"
import { ZhengqiResultsPanel } from "@/pages/session/zhengqi/zhengqi-results-panel"
import { ZhengqiSessionView } from "@/pages/session/zhengqi/zhengqi-session-view"
import { Identifier } from "@/utils/id"
import { diffs as list } from "@/utils/diffs"
import { Persist, persisted } from "@/utils/persist"
import { extractPromptFromParts } from "@/utils/prompt"
import { formatServerError } from "@/utils/server-errors"
import { legacySessionHref, requireServerKey, sessionHref } from "@/utils/session-route"
import { useUsageExceededDialogs } from "./session/usage-exceeded-dialogs"
import { createSessionOwnership } from "./session/session-ownership"

type FollowupItem = FollowupDraft & { id: string }
type FollowupEdit = Pick<FollowupItem, "id" | "prompt" | "context">
const emptyFollowups: FollowupItem[] = []

type ChangeMode = "git" | "branch" | "turn"
type VcsMode = "git" | "branch"
const CMCC_RIGHT_MIN_WIDTH = 320
const CMCC_MAIN_MIN_WIDTH = 560
const CMCC_RIGHT_HIDE_THRESHOLD = 120
const CMCC_RIGHT_RESTORE_THRESHOLD = 180

const sessionViewState = () => ({
  messageId: undefined as string | undefined,
  mobileTab: "session" as "session" | "changes",
  changes: "git" as ChangeMode,
})

async function runPromptRollbackMutation<T, R>(input: {
  capturePrompt: () => { current: () => T[]; set: (value: T[]) => void; reset: () => void }
  optimistic: (prompt: { set: (value: T[]) => void; reset: () => void }) => void
  request: () => Promise<R>
  complete: (result: R) => void
  rollback: () => void
  fail: (error: unknown) => void
}) {
  const prompt = input.capturePrompt()
  const previous = prompt.current().slice()
  batch(() => input.optimistic(prompt))
  await input
    .request()
    .then(input.complete)
    .catch((error) => {
      batch(() => {
        input.rollback()
        prompt.set(previous)
      })
      input.fail(error)
    })
}

export default function Page() {
  const serverSync = useServerSync()
  const layout = useLayout()
  const local = useLocal()
  const file = useFile()
  const sync = useSync()
  const dockapi = useDockApi()
  const queryClient = useQueryClient()
  const dialog = useDialog()
  const language = useLanguage()
  const sdk = useSDK()
  const serverSDK = useServerSDK()
  const settings = useSettings()
  const platform = usePlatform()
  const prompt = usePrompt()
  const comments = useComments()
  const terminal = useTerminal()
  const [searchParams, setSearchParams] = useSearchParams<{ prompt?: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const { params, sessionKey, workspaceKey, tabs, view } = useSessionLayout()
  const sessionOwnership = createSessionOwnership(sessionKey)
  const newSessionDesign = createMemo(() => settings.general.newLayoutDesigns())

  createEffect(() => {
    if (!prompt.ready()) return
    untrack(() => {
      if (params.id) return
      const text = searchParams.prompt
      if (!text) return
      prompt.set([{ type: "text", content: text, start: 0, end: text.length }], text.length)
      setSearchParams({ ...searchParams, prompt: undefined })
    })
  })

  const [ui, setUi] = createStore({
    pendingMessage: undefined as string | undefined,
    reviewSnap: false,
    rightSizing: false,
    rightMaxWidth: 0,
    rightStartX: 0,
    rightStartWidth: 0,
    scrollGesture: 0,
    keepTimelinePosition: false,
    scroll: {
      overflow: false,
      bottom: true,
      jump: false,
    },
  })

  const composer = createSessionComposerController()
  const inputController = createPromptInputController({
    sessionKey,
    sessionID: () => params.id,
    queryOptions: serverSync().queryOptions,
  })

  const workspaceTabs = createMemo(() => layout.tabs(workspaceKey))

  createEffect(
    on(
      () => params.id,
      (id, prev) => {
        if (!id) return
        if (prev) return

        const pending = layout.handoff.tabs()
        if (!pending) return
        if (Date.now() - pending.at > 60_000) {
          layout.handoff.clearTabs()
          return
        }
        if (pending.scope !== serverSDK().scope) return

        if (pending.id !== id) return
        layout.handoff.clearTabs()
        if (pending.dir !== base64Encode(sdk().directory)) return

        const from = workspaceTabs().tabs()
        if (from.all.length === 0 && !from.active) return

        const current = tabs().tabs()
        if (current.all.length > 0 || current.active) return

        const all = normalizeTabs(from.all)
        const active = from.active ? normalizeTab(from.active) : undefined
        tabs().setAll(all)
        tabs().setActive(active && all.includes(active) ? active : all[0])

        workspaceTabs().setAll([])
        workspaceTabs().setActive(undefined)
      },
      { defer: true },
    ),
  )

  const isDesktop = createMediaQuery("(min-width: 768px)")
  const cmccLayout = createMemo(() => newSessionDesign() && isDesktop())
  const size = createSizing()
  const desktopReviewOpen = createMemo(() => isDesktop() && view().reviewPanel.opened())
  const desktopFileTreeOpen = createMemo(
    () =>
      isDesktop() &&
      shouldShowFileTree({
        visible: settings.visibility.fileTree(),
        opened: layout.fileTree.opened(),
      }),
  )
  const desktopSidePanelOpen = createMemo(() => desktopReviewOpen() || desktopFileTreeOpen())
  const sessionPanelWidth = createMemo(() => {
    if (cmccLayout()) return "auto"
    if (!desktopSidePanelOpen()) return "100%"
    if (desktopReviewOpen()) return `${layout.session.width()}px`
    return `calc(100% - ${layout.fileTree.width()}px)`
  })
  const centered = createMemo(() => isDesktop() && !desktopReviewOpen())
  const cmccRightOpen = createMemo(() => cmccLayout() && !!params.id && view().reviewPanel.opened())
  const cmccRightMaxWidth = createMemo(() => {
    if (typeof window === "undefined") return 1000
    return Math.max(CMCC_RIGHT_MIN_WIDTH, window.innerWidth - CMCC_MAIN_MIN_WIDTH)
  })
  const cmccRightWidth = createMemo(() => {
    if (!cmccRightOpen()) return "0px"
    return `${Math.min(cmccRightMaxWidth(), Math.max(CMCC_RIGHT_MIN_WIDTH, layout.session.width()))}px`
  })

  function normalizeTab(tab: string) {
    if (!tab.startsWith("file://")) return tab
    return file.tab(tab)
  }

  function normalizeTabs(list: string[]) {
    const seen = new Set<string>()
    const next: string[] = []
    for (const item of list) {
      const value = normalizeTab(item)
      if (seen.has(value)) continue
      seen.add(value)
      next.push(value)
    }
    return next
  }

  const openReviewPanel = () => {
    if (!view().reviewPanel.opened()) view().reviewPanel.open()
  }

  const toggleCmccRightPanel = () => {
    if (!params.id) return
    view().reviewPanel.toggle()
  }

  const info = createMemo(() => (params.id ? sync().session.get(params.id) : undefined))
  const businessAgentType = createMemo(() =>
    params.id ? dockapi.sessions.findByOpenCodeId(params.id)?.agentType : undefined,
  )
  const initialUserAgent = createMemo(() => {
    const id = params.id
    if (!id) return
    return (sync().data.message[id] ?? [])
      .filter((message): message is UserMessage => message.role === "user")
      .sort((left, right) => left.time.created - right.time.created || left.id.localeCompare(right.id))[0]?.agent
  })
  const mstock = createMemo(() => shouldUseMstockPage(info(), businessAgentType(), mstockMention(sync().data.message[params.id ?? ""] ?? [], sync().data.part)))
  const quickChat = createMemo(() => {
    if (!params.id || info()?.parentID || mstock()) return
    const agent = initialUserAgent() ?? info()?.agent
    if (!agent) return
    const team = cmccTeamExpertByAgent(agent)
    if (team && (team.quickAgent === agent || team.liteQuickAgent === agent)) {
      return { agent, name: team.name, avatar: cmccTeamChatAvatarUrl(team) }
    }
  })
  const deepTrading = createMemo(() => !quickChat() && shouldUseDeepTradingPage(info(), businessAgentType(), initialUserAgent()))
  const deepInspect = createMemo(() => !quickChat() && shouldUseDeepInspectPage(info(), businessAgentType(), initialUserAgent()))
  const zhengqi = createMemo(() => !quickChat() && shouldUseZhengqiPage(info(), businessAgentType(), initialUserAgent()))
  const shoppers = createMemo(() => !quickChat() && shouldUseShoppersPage(info(), businessAgentType(), initialUserAgent()))
  const deepGeo = createMemo(() => !quickChat() && shouldUseDeepGeoPage(info(), businessAgentType(), initialUserAgent()))
  const aiScience = createMemo(() => !quickChat() && shouldUseAiSciencePage(info(), businessAgentType(), initialUserAgent()))
  const deepInsight = createMemo(() => !quickChat() && shouldUseDeepInsightPage(info(), initialUserAgent()))
  const dedicatedAnalysis = createMemo(() => deepTrading() || deepInspect() || zhengqi() || shoppers() || deepGeo() || aiScience() || deepInsight() || mstock())
  const contentPanelWidth = createMemo(() => (dedicatedAnalysis() ? "100%" : sessionPanelWidth()))
  const isChildSession = createMemo(() => !!info()?.parentID)
  const deepLensHistory = createMemo(
    () =>
      !isChildSession() &&
      cmccHistoryProduct(businessAgentType(), info()?.agent, initialUserAgent()) === CMCC_DEEPLENS_PRODUCT,
  )
  const generalChat = createMemo(() =>
    !!quickChat() || (settings.general.newLayoutDesigns() && isGeneralConversation({
      session: info(),
      agentType: businessAgentType(),
      initialAgent: initialUserAgent(),
      dedicated: dedicatedAnalysis(),
    })),
  )
  const diffs = createMemo(() => (params.id ? list(sync().data.session_diff[params.id]) : []))
  const canReview = createMemo(() => !!sync().project)
  const reviewTab = createMemo(() => isDesktop())
  const tabState = createSessionTabs({
    tabs,
    pathFromTab: file.pathFromTab,
    normalizeTab,
    review: reviewTab,
    hasReview: canReview,
  })
  const activeTab = tabState.activeTab
  const activeFileTab = tabState.activeFileTab
  const revertMessageID = createMemo(() => info()?.revert?.messageID)
  const timeline = createTimelineModel({ sessionID: () => params.id, revertMessageID })
  const historyLoading = timeline.history.loading
  const historyMore = timeline.history.more
  const lastUserMessage = timeline.lastUserMessage
  const messages = timeline.messages
  const messagesReady = timeline.ready
  const sessionSync = timeline.resource
  const userMessages = timeline.userMessages
  const visibleUserMessages = timeline.visibleUserMessages

  createEffect(() => {
    const tab = activeFileTab()
    if (!tab) return

    const path = file.pathFromTab(tab)
    if (path) void file.load(path)
  })

  createEffect(
    on(
      () => lastUserMessage()?.id,
      () => {
        const msg = lastUserMessage()
        if (!msg) return
        syncSessionModel(local, msg)
      },
    ),
  )

  createEffect(
    on(
      () => ({ dir: sdk().directory, id: params.id }),
      (next, prev) => {
        if (!prev) return
        if (next.dir === prev.dir && next.id === prev.id) return
        if (prev.id && !next.id) local.session.reset()
      },
      { defer: true },
    ),
  )

  const [store, setStore] = createStore({
    ...sessionViewState(),
    newSessionWorktree: "main",
    deferRender: false,
  })

  const [followup, setFollowup] = persisted(
    Persist.serverWorkspace(serverSDK().scope, sdk().directory, "followup", ["followup.v1"]),
    createStore<{
      items: Record<string, FollowupItem[] | undefined>
      failed: Record<string, string | undefined>
      paused: Record<string, boolean | undefined>
      edit: Record<string, FollowupEdit | undefined>
    }>({
      items: {},
      failed: {},
      paused: {},
      edit: {},
    }),
  )

  createComputed((prev) => {
    const key = sessionKey()
    if (key !== prev) {
      setStore("deferRender", true)
      const owner = sessionOwnership.capture()
      requestAnimationFrame(() => {
        setTimeout(() => owner.run(() => setStore("deferRender", false)), 0)
      })
    }
    return key
  })

  let reviewFrame: number | undefined
  let todoFrame: number | undefined
  let todoTimer: number | undefined
  let diffFrame: number | undefined
  let diffTimer: number | undefined

  createComputed((prev) => {
    const open = desktopReviewOpen()
    if (prev === undefined || prev === open) return open

    if (reviewFrame !== undefined) cancelAnimationFrame(reviewFrame)
    setUi("reviewSnap", true)
    reviewFrame = requestAnimationFrame(() => {
      reviewFrame = undefined
      setUi("reviewSnap", false)
    })
    return open
  }, desktopReviewOpen())

  const turnDiffs = createMemo(() => list(lastUserMessage()?.summary?.diffs))
  const nogit = createMemo(() => {
    const project = sync().project
    return !!project && project.vcs !== "git"
  })
  const changesOptions = createMemo<ChangeMode[]>(() => {
    const list: ChangeMode[] = []
    const project = sync().project
    const vcs = sync().data.vcs
    if (project?.vcs === "git") list.push("git")
    if (project?.vcs === "git" && vcs?.branch && vcs?.default_branch && vcs.branch !== vcs.default_branch) {
      list.push("branch")
    }
    list.push("turn")
    return list
  })
  const mobileChanges = createMemo(() => !isDesktop() && store.mobileTab === "changes")
  const wantsReview = createMemo(() =>
    dedicatedAnalysis()
      ? false
      : isDesktop()
        ? desktopFileTreeOpen() || (desktopReviewOpen() && activeTab() === "review")
        : store.mobileTab === "changes",
  )
  const vcsMode = createMemo<VcsMode | undefined>(() => {
    if (store.changes === "git" || store.changes === "branch") return store.changes
  })
  const vcsKey = createMemo(
    () =>
      ["session-vcs", sdk().directory, sync().data.vcs?.branch ?? "", sync().data.vcs?.default_branch ?? ""] as const,
  )
  const vcsQuery = createQuery(() => {
    const mode = vcsMode()
    const enabled = wantsReview() && sync().project?.vcs === "git"

    return {
      queryKey: [...vcsKey(), mode] as const,
      enabled,
      queryFn: mode
        ? () =>
            sdk()
              .client.vcs.diff({ mode })
              .then((result) => list(result.data))
              .catch((error) => {
                console.debug("[session-review] failed to load vcs diff", { mode, error })
                return []
              })
        : skipToken,
    }
  })
  const refreshVcs = debounce(() => void queryClient.invalidateQueries({ queryKey: vcsKey() }), 100)
  const reviewDiffs = () => {
    if (store.changes === "git" || store.changes === "branch")
      // avoids suspense
      return vcsQuery.isFetched ? (vcsQuery.data ?? []) : []
    return turnDiffs()
  }
  const reviewCount = () => reviewDiffs().length
  const hasReview = () => reviewCount() > 0
  const reviewReady = () => {
    if (store.changes === "git" || store.changes === "branch") return !vcsQuery.isPending
    return true
  }

  const newSessionWorktree = createMemo(() => {
    if (store.newSessionWorktree === "create") return "create"
    const project = sync().project
    if (project && sdk().directory !== project.worktree) return sdk().directory
    return "main"
  })

  const setActiveMessage = (message: UserMessage | undefined) => {
    messageMark = scrollMark
    setStore("messageId", message?.id)
  }

  const anchor = (id: string) => `message-${id}`

  const cursor = () => {
    const root = scroller
    if (!root) return store.messageId

    const box = root.getBoundingClientRect()
    const line = box.top + 100
    const list = [...root.querySelectorAll<HTMLElement>("[data-message-id]")]
      .map((el) => {
        const id = el.dataset.messageId
        if (!id) return

        const rect = el.getBoundingClientRect()
        return { id, top: rect.top, bottom: rect.bottom }
      })
      .filter((item): item is { id: string; top: number; bottom: number } => !!item)

    const shown = list.filter((item) => item.bottom > box.top && item.top < box.bottom)
    const hit = shown.find((item) => item.top <= line && item.bottom >= line)
    if (hit) return hit.id

    const near = [...shown].sort((a, b) => {
      const da = Math.abs(a.top - line)
      const db = Math.abs(b.top - line)
      if (da !== db) return da - db
      return a.top - b.top
    })[0]
    if (near) return near.id

    return list.filter((item) => item.top <= line).at(-1)?.id ?? list[0]?.id ?? store.messageId
  }

  function navigateMessageByOffset(offset: number) {
    const msgs = visibleUserMessages()
    if (msgs.length === 0) return

    const current = store.messageId && messageMark === scrollMark ? store.messageId : cursor()
    const base = current ? msgs.findIndex((m) => m.id === current) : msgs.length
    const currentIndex = base === -1 ? msgs.length : base
    const targetIndex = currentIndex + offset
    if (targetIndex < 0 || targetIndex > msgs.length) return

    if (targetIndex === msgs.length) {
      resumeScroll()
      return
    }

    autoScroll.pause()
    scrollToMessage(msgs[targetIndex], "auto")
  }

  function upsert(next: Project) {
    const list = serverSync().data.project
    sync().set("project", next.id)
    const idx = list.findIndex((item) => item.id === next.id)
    if (idx >= 0) {
      serverSync().set(
        "project",
        list.map((item, i) => (i === idx ? { ...item, ...next } : item)),
      )
      return
    }
    const at = list.findIndex((item) => item.id > next.id)
    if (at >= 0) {
      serverSync().set("project", [...list.slice(0, at), next, ...list.slice(at)])
      return
    }
    serverSync().set("project", [...list, next])
  }

  const gitMutation = useMutation(() => ({
    mutationFn: () => sdk().client.project.initGit(),
    onSuccess: (x) => {
      if (!x.data) return
      upsert(x.data)
    },
    onError: (err) => {
      showToast({
        variant: "error",
        title: language.t("common.requestFailed"),
        description: formatServerError(err, language.t),
      })
    },
  }))

  function initGit() {
    if (gitMutation.isPending) return
    gitMutation.mutate()
  }

  let inputRef!: HTMLDivElement
  let promptDock: HTMLDivElement | undefined
  let dockHeight = 0
  let scroller: HTMLDivElement | undefined
  let content: HTMLDivElement | undefined
  let revealMessage = (_id: string) => {}
  let scrollToEnd = () => {}
  let scrollMark = 0
  let messageMark = 0

  const scrollGestureWindowMs = 250

  const markScrollGesture = (target?: EventTarget | null) => {
    const root = scroller
    if (!root) return

    const el = target instanceof Element ? target : undefined
    const nested = el?.closest("[data-scrollable]")
    if (nested && nested !== root) return

    setUi("scrollGesture", Date.now())
  }

  const hasScrollGesture = () => Date.now() - ui.scrollGesture < scrollGestureWindowMs

  createEffect(
    on(
      () => {
        const id = params.id
        return [
          sdk().directory,
          id,
          id ? (sync().data.session_status[id]?.type ?? "idle") : "idle",
          id ? composer.blocked() : false,
        ] as const
      },
      ([dir, id, status, blocked]) => {
        if (todoFrame !== undefined) cancelAnimationFrame(todoFrame)
        if (todoTimer !== undefined) window.clearTimeout(todoTimer)
        todoFrame = undefined
        todoTimer = undefined
        if (!id) return
        if (status === "idle" && !blocked) return
        const cached = untrack(() => sync().data.todo[id] !== undefined)

        todoFrame = requestAnimationFrame(() => {
          todoFrame = undefined
          todoTimer = window.setTimeout(() => {
            todoTimer = undefined
            if (sdk().directory !== dir || params.id !== id) return
            untrack(() => {
              void sync().session.todo(id, cached ? { force: true } : undefined)
            })
          }, 0)
        })
      },
      { defer: true },
    ),
  )

  createEffect(
    on(
      () => visibleUserMessages().at(-1)?.id,
      (lastId, prevLastId) => {
        if (lastId && prevLastId && lastId > prevLastId) {
          setStore("messageId", undefined)
        }
      },
      { defer: true },
    ),
  )

  createEffect(
    on(
      sessionKey,
      () => {
        setStore(sessionViewState())
        setUi("pendingMessage", undefined)
      },
      { defer: true },
    ),
  )

  const stopVcs = sdk().event.listen((evt) => {
    if (evt.details.type !== "file.watcher.updated") return
    const props =
      typeof evt.details.properties === "object" && evt.details.properties
        ? (evt.details.properties as Record<string, unknown>)
        : undefined
    const file = typeof props?.file === "string" ? props.file : undefined
    if (!file || file.startsWith(".git/")) return
    refreshVcs()
  })
  onCleanup(stopVcs)

  createEffect(
    on(
      () => sdk().directory,
      (dir) => {
        if (!dir) return
        setStore("newSessionWorktree", "main")
      },
      { defer: true },
    ),
  )

  const selectionPreview = (path: string, selection: FileSelection) => {
    const content = file.get(path)?.content?.content
    if (!content) return undefined
    return previewSelectedLines(content, { start: selection.startLine, end: selection.endLine })
  }

  const addCommentToContext = (input: {
    file: string
    selection: SelectedLineRange
    comment: string
    preview?: string
    origin?: "review" | "file"
  }) => {
    const selection = selectionFromLines(input.selection)
    const preview = input.preview ?? selectionPreview(input.file, selection)
    const saved = comments.add({
      file: input.file,
      selection: input.selection,
      comment: input.comment,
    })
    prompt.context.add({
      type: "file",
      path: input.file,
      selection,
      comment: input.comment,
      commentID: saved.id,
      commentOrigin: input.origin,
      preview,
    })
  }

  const updateCommentInContext = (input: {
    id: string
    file: string
    selection: SelectedLineRange
    comment: string
    preview?: string
  }) => {
    comments.update(input.file, input.id, input.comment)
    prompt.context.updateComment(input.file, input.id, {
      comment: input.comment,
      ...(input.preview ? { preview: input.preview } : {}),
    })
  }

  const removeCommentFromContext = (input: { id: string; file: string }) => {
    comments.remove(input.file, input.id)
    prompt.context.removeComment(input.file, input.id)
  }

  const reviewCommentActions = createMemo(() => ({
    moreLabel: language.t("common.moreOptions"),
    editLabel: language.t("common.edit"),
    deleteLabel: language.t("common.delete"),
    saveLabel: language.t("common.save"),
  }))

  const isEditableTarget = (target: EventTarget | null | undefined) => {
    if (!(target instanceof HTMLElement)) return false
    return /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName) || target.isContentEditable
  }

  const deepActiveElement = () => {
    let current: Element | null = document.activeElement
    while (current instanceof HTMLElement && current.shadowRoot?.activeElement) {
      current = current.shadowRoot.activeElement
    }
    return current instanceof HTMLElement ? current : undefined
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    const path = event.composedPath()
    const target = path.find((item): item is HTMLElement => item instanceof HTMLElement)
    const activeElement = deepActiveElement()

    const protectedTarget = path.some(
      (item) => item instanceof HTMLElement && item.closest("[data-prevent-autofocus]") !== null,
    )
    if (protectedTarget || isEditableTarget(target)) return

    if (activeElement) {
      const isProtected = activeElement.closest("[data-prevent-autofocus]")
      const isInput = isEditableTarget(activeElement)
      if (isProtected || isInput) return
    }
    if (dialog.active) return

    if (activeElement === inputRef) {
      if (event.key === "Escape") inputRef?.blur()
      return
    }

    // Prefer the open terminal over the composer when it can take focus
    if (view().terminal.opened()) {
      const id = terminal.active()
      if (id && shouldFocusTerminalOnKeyDown(event) && focusTerminalById(id)) return
    }

    // Only treat explicit scroll keys as potential "user scroll" gestures.
    if (event.key === "PageUp" || event.key === "PageDown" || event.key === "Home" || event.key === "End") {
      markScrollGesture()
      return
    }

    if (event.key.length === 1 && event.key !== "Unidentified" && !(event.ctrlKey || event.metaKey)) {
      if (composer.blocked() || isChildSession()) return
      inputRef?.focus()
    }
  }

  let rightPreviousUserSelect = ""
  let rightPreviousCursor = ""

  const stopRightSizing = () => {
    if (!ui.rightSizing) return
    setUi("rightSizing", false)
    document.body.style.userSelect = rightPreviousUserSelect
    document.body.style.cursor = rightPreviousCursor
    window.removeEventListener("pointermove", moveRightSizing)
    window.removeEventListener("pointerup", stopRightSizing)
    window.removeEventListener("pointercancel", stopRightSizing)
  }

  const moveRightSizing = (event: PointerEvent) => {
    const raw = ui.rightStartWidth + ui.rightStartX - event.clientX
    if (raw <= CMCC_RIGHT_HIDE_THRESHOLD) {
      view().reviewPanel.close()
      return
    }
    if (!view().reviewPanel.opened() && raw < CMCC_RIGHT_RESTORE_THRESHOLD) return
    if (!view().reviewPanel.opened()) view().reviewPanel.open()
    size.touch()
    layout.session.resize(Math.min(ui.rightMaxWidth || cmccRightMaxWidth(), Math.max(CMCC_RIGHT_MIN_WIDTH, raw)))
  }

  const startRightSizing = (event: PointerEvent) => {
    if (!cmccLayout()) return
    event.preventDefault()
    size.start()
    rightPreviousUserSelect = document.body.style.userSelect
    rightPreviousCursor = document.body.style.cursor
    document.body.style.userSelect = "none"
    document.body.style.cursor = "col-resize"
    const handle = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined
    const panel = handle?.nextElementSibling
    const parentWidth = handle?.parentElement?.getBoundingClientRect().width
    const handleWidth = handle?.getBoundingClientRect().width
    const rightMaxWidth =
      parentWidth === undefined || handleWidth === undefined
        ? cmccRightMaxWidth()
        : Math.max(CMCC_RIGHT_MIN_WIDTH, parentWidth - handleWidth - CMCC_MAIN_MIN_WIDTH)
    setUi({
      rightSizing: true,
      rightMaxWidth,
      rightStartX: event.clientX,
      rightStartWidth:
        cmccRightOpen() && panel instanceof HTMLElement
          ? panel.getBoundingClientRect().width
          : cmccRightOpen()
            ? Math.max(CMCC_RIGHT_MIN_WIDTH, layout.session.width())
            : 0,
    })
    window.addEventListener("pointermove", moveRightSizing)
    window.addEventListener("pointerup", stopRightSizing)
    window.addEventListener("pointercancel", stopRightSizing)
  }

  createEffect(() => {
    if (!sync().project) return
    const list = changesOptions()
    if (list.includes(store.changes)) return
    const next = list[0]
    if (!next) return
    setStore("changes", next)
  })

  createEffect(
    on(
      () => sync().data.session_status[params.id ?? ""]?.type,
      (next, prev) => {
        if (next !== "idle" || prev === undefined || prev === "idle") return
        refreshVcs()
      },
      { defer: true },
    ),
  )

  const fileTreeTab = () => layout.fileTree.tab()
  const setFileTreeTab = (value: "changes" | "all") => layout.fileTree.setTab(value)

  const [tree, setTree] = createStore({
    reviewScroll: undefined as HTMLDivElement | undefined,
    pendingDiff: undefined as string | undefined,
    activeDiff: undefined as string | undefined,
  })

  createEffect(
    on(
      sessionKey,
      () => {
        setTree({
          reviewScroll: undefined,
          pendingDiff: undefined,
          activeDiff: undefined,
        })
      },
      { defer: true },
    ),
  )

  const showAllFiles = () => {
    if (fileTreeTab() !== "changes") return
    setFileTreeTab("all")
  }

  const focusInput = () => {
    if (isChildSession()) return
    inputRef?.focus()
  }

  useComposerCommands()
  useSettingsCommand()
  useSessionCommands({
    navigateMessageByOffset,
    setActiveMessage,
    focusInput,
    review: reviewTab,
  })

  const openReviewFile = createOpenReviewFile({
    showAllFiles,
    tabForPath: file.tab,
    openTab: tabs().open,
    setActive: tabs().setActive,
    loadFile: file.load,
  })

  const changesTitle = () => {
    if (!canReview()) {
      return null
    }

    const label = (option: ChangeMode) => {
      if (option === "git") return language.t("ui.sessionReview.title.git")
      if (option === "branch") return language.t("ui.sessionReview.title.branch")
      return language.t("ui.sessionReview.title.lastTurn")
    }

    return (
      <Select
        options={changesOptions()}
        current={store.changes}
        label={label}
        onSelect={(option) => option && setStore("changes", option)}
        variant="ghost"
        size="small"
        valueClass="text-14-medium"
      />
    )
  }

  const empty = (text: string) => (
    <div class="h-full pb-64 -mt-4 flex flex-col items-center justify-center text-center gap-6">
      <div class="text-14-regular text-text-weak max-w-56">{text}</div>
    </div>
  )

  const createGit = (input: { emptyClass: string }) => (
    <div class={input.emptyClass}>
      <div class="flex flex-col gap-3">
        <div class="text-14-medium text-text-strong">{language.t("session.review.noVcs.createGit.title")}</div>
        <div class="text-14-regular text-text-base max-w-md" style={{ "line-height": "var(--line-height-normal)" }}>
          {language.t("session.review.noVcs.createGit.description")}
        </div>
      </div>
      <Button size="large" disabled={gitMutation.isPending} onClick={initGit}>
        {gitMutation.isPending
          ? language.t("session.review.noVcs.createGit.actionLoading")
          : language.t("session.review.noVcs.createGit.action")}
      </Button>
    </div>
  )

  const reviewEmptyText = createMemo(() => {
    if (store.changes === "git") return language.t("session.review.noUncommittedChanges")
    if (store.changes === "branch") return language.t("session.review.noBranchChanges")
    return language.t("session.review.noChanges")
  })

  const reviewEmpty = (input: { loadingClass: string; emptyClass: string }) => {
    if (store.changes === "git" || store.changes === "branch") {
      if (!reviewReady()) return <div class={input.loadingClass}>{language.t("session.review.loadingChanges")}</div>
      return empty(reviewEmptyText())
    }

    if (store.changes === "turn") {
      if (nogit()) return createGit(input)
      return empty(reviewEmptyText())
    }

    return (
      <div class={input.emptyClass}>
        <div class="text-14-regular text-text-weak max-w-56">{reviewEmptyText()}</div>
      </div>
    )
  }

  const reviewContent = (input: {
    diffStyle: DiffStyle
    onDiffStyleChange?: (style: DiffStyle) => void
    classes?: SessionReviewTabProps["classes"]
    loadingClass: string
    emptyClass: string
  }) => (
    <Show when={!store.deferRender}>
      <SessionReviewTab
        title={changesTitle()}
        empty={reviewEmpty(input)}
        diffs={reviewDiffs}
        view={view}
        diffStyle={input.diffStyle}
        onDiffStyleChange={input.onDiffStyleChange}
        onScrollRef={(el) => setTree("reviewScroll", el)}
        focusedFile={tree.activeDiff}
        onLineComment={(comment) => addCommentToContext({ ...comment, origin: "review" })}
        onLineCommentUpdate={updateCommentInContext}
        onLineCommentDelete={removeCommentFromContext}
        lineCommentActions={reviewCommentActions()}
        commentMentions={{
          items: file.searchFilesAndDirectories,
        }}
        comments={comments.all()}
        focusedComment={comments.focus()}
        onFocusedCommentChange={comments.setFocus}
        onViewFile={openReviewFile}
        classes={input.classes}
      />
    </Show>
  )

  const reviewPanel = () => (
    <div
      classList={{
        "flex flex-col h-full overflow-hidden contain-strict": true,
        "bg-v2-background-bg-base": settings.general.newLayoutDesigns(),
        "bg-background-stronger": !settings.general.newLayoutDesigns(),
      }}
    >
      <div class="relative pt-2 flex-1 min-h-0 overflow-hidden">
        {reviewContent({
          diffStyle: layout.review.diffStyle(),
          onDiffStyleChange: layout.review.setDiffStyle,
          loadingClass: "px-6 py-4 text-text-weak",
          emptyClass: "h-full pb-64 -mt-4 flex flex-col items-center justify-center text-center gap-6",
        })}
      </div>
    </div>
  )

  createEffect(
    on(
      activeFileTab,
      (active) => {
        if (!active) return
        if (fileTreeTab() !== "changes") return
        showAllFiles()
      },
      { defer: true },
    ),
  )

  const reviewDiffId = (path: string) => {
    const sum = checksum(path)
    if (!sum) return
    return `session-review-diff-${sum}`
  }

  const reviewDiffTop = (path: string) => {
    const root = tree.reviewScroll
    if (!root) return

    const id = reviewDiffId(path)
    if (!id) return

    const el = document.getElementById(id)
    if (!(el instanceof HTMLElement)) return
    if (!root.contains(el)) return

    const a = el.getBoundingClientRect()
    const b = root.getBoundingClientRect()
    return a.top - b.top + root.scrollTop
  }

  const scrollToReviewDiff = (path: string) => {
    const root = tree.reviewScroll
    if (!root) return false

    const top = reviewDiffTop(path)
    if (top === undefined) return false

    view().setScroll("review", { x: root.scrollLeft, y: top })
    root.scrollTo({ top, behavior: "auto" })
    return true
  }

  const focusReviewDiff = (path: string) => {
    openReviewPanel()
    view().review.openPath(path)
    setTree({ activeDiff: path, pendingDiff: path })
  }

  createEffect(() => {
    const pending = tree.pendingDiff
    if (!pending) return
    if (!tree.reviewScroll) return
    if (!reviewReady()) return

    const attempt = (count: number) => {
      if (tree.pendingDiff !== pending) return
      if (count > 60) {
        setTree("pendingDiff", undefined)
        return
      }

      const root = tree.reviewScroll
      if (!root) {
        requestAnimationFrame(() => attempt(count + 1))
        return
      }

      if (!scrollToReviewDiff(pending)) {
        requestAnimationFrame(() => attempt(count + 1))
        return
      }

      const top = reviewDiffTop(pending)
      if (top === undefined) {
        requestAnimationFrame(() => attempt(count + 1))
        return
      }

      if (Math.abs(root.scrollTop - top) <= 1) {
        setTree("pendingDiff", undefined)
        return
      }

      requestAnimationFrame(() => attempt(count + 1))
    }

    requestAnimationFrame(() => attempt(0))
  })

  createEffect(() => {
    const id = params.id
    if (!id) return

    if (!wantsReview()) return
    if (sync().data.session_diff[id] !== undefined) return
    if (sync().status === "loading") return

    void sync().session.diff(id)
  })

  createEffect(
    on(
      () => [sessionKey(), wantsReview()] as const,
      ([key, wants]) => {
        if (diffFrame !== undefined) cancelAnimationFrame(diffFrame)
        if (diffTimer !== undefined) window.clearTimeout(diffTimer)
        diffFrame = undefined
        diffTimer = undefined
        if (!wants) return

        const id = params.id
        if (!id) return
        if (!untrack(() => sync().data.session_diff[id] !== undefined)) return

        diffFrame = requestAnimationFrame(() => {
          diffFrame = undefined
          diffTimer = window.setTimeout(() => {
            diffTimer = undefined
            if (sessionKey() !== key) return
            void sync().session.diff(id, { force: true })
          }, 0)
        })
      },
      { defer: true },
    ),
  )

  let treeDir: string | undefined
  createEffect(() => {
    const dir = sdk().directory
    if (!isDesktop()) return
    if (!layout.fileTree.opened()) return
    if (sync().status === "loading") return

    fileTreeTab()
    const refresh = treeDir !== dir
    treeDir = dir
    void (refresh ? file.tree.refresh("") : file.tree.list(""))
  })

  createEffect(
    on(
      () => sdk().directory,
      () => {
        const tab = activeFileTab()
        if (!tab) return
        const path = file.pathFromTab(tab)
        if (!path) return
        void file.load(path, { force: true })
      },
      { defer: true },
    ),
  )

  const autoScroll = createAutoScroll({
    working: () => true,
    shouldFollow: () => !ui.keepTimelinePosition,
    overflowAnchor: "none",
  })
  const resumeAutoScroll = () => {
    setUi("keepTimelinePosition", false)
    autoScroll.resume()
  }
  createEffect(
    on(
      () => params.id,
      (id, previous) => {
        if (!id || !previous || id === previous) return
        setUi("keepTimelinePosition", false)
        if (location.hash || store.messageId || ui.pendingMessage) return
        autoScroll.resume()
      },
    ),
  )

  let scrollStateFrame: number | undefined
  let scrollStateTarget: HTMLDivElement | undefined
  let fillFrame: number | undefined

  const jumpThreshold = (el: HTMLDivElement) => Math.max(400, el.clientHeight)

  const updateScrollState = (el: HTMLDivElement) => {
    const max = el.scrollHeight - el.clientHeight
    const distance = max - el.scrollTop
    const overflow = max > 1
    const bottom = !overflow || distance <= 2
    const jump = overflow && distance > jumpThreshold(el)

    if (ui.scroll.overflow === overflow && ui.scroll.bottom === bottom && ui.scroll.jump === jump) return
    setUi("scroll", { overflow, bottom, jump })
  }

  const scheduleScrollState = (el: HTMLDivElement) => {
    scrollStateTarget = el
    if (scrollStateFrame !== undefined) return

    scrollStateFrame = requestAnimationFrame(() => {
      scrollStateFrame = undefined

      const target = scrollStateTarget
      scrollStateTarget = undefined
      if (!target) return

      updateScrollState(target)
    })
  }

  const resumeScroll = () => {
    setStore("messageId", undefined)
    resumeAutoScroll()
    scrollToEnd()
    clearMessageHash()

    const el = scroller
    if (el) scheduleScrollState(el)
  }

  // When the user returns to the bottom, treat the active message as "latest".
  createEffect(
    on(
      autoScroll.userScrolled,
      (scrolled) => {
        if (scrolled) return
        setStore("messageId", undefined)
        clearMessageHash()
      },
      { defer: true },
    ),
  )

  let fill = () => {}

  const setScrollRef = (el: HTMLDivElement | undefined) => {
    scroller = el
    autoScroll.scrollRef(el)
    if (!el) return
    scheduleScrollState(el)
    fill()
  }

  const markUserScroll = () => {
    scrollMark += 1
    if (ui.keepTimelinePosition) setUi("keepTimelinePosition", false)
  }

  createResizeObserver(
    () => content,
    () => {
      const el = scroller
      if (el) scheduleScrollState(el)
      fill()
    },
  )

  let captureHistoryAnchor = () => {}
  let restoreHistoryAnchor = (_done: boolean) => {}
  const historyRequests = new Set<string>()
  let historyContinuationFrame: number | undefined
  const loadOlder = async () => {
    const owner = sessionOwnership.capture()
    if (historyLoading() || historyRequests.has(owner.key)) return
    historyRequests.add(owner.key)
    const before = timeline.messages().length
    try {
      await timeline.history.loadOlder({
        before: () => owner.run(captureHistoryAnchor),
        after: (done) => owner.run(() => restoreHistoryAnchor(done)),
      })
    } finally {
      historyRequests.delete(owner.key)
    }
    if (!owner.current() || timeline.messages().length <= before) return
    if (!autoScroll.userScrolled() || !scroller || scroller.scrollTop >= 200 || !historyMore()) return
    if (historyContinuationFrame !== undefined) cancelAnimationFrame(historyContinuationFrame)
    historyContinuationFrame = requestAnimationFrame(() => {
      historyContinuationFrame = undefined
      owner.run(onHistoryScroll)
    })
  }
  const onHistoryScroll = () => {
    if (
      historyRequests.has(sessionOwnership.key()) ||
      historyLoading() ||
      !autoScroll.userScrolled() ||
      !scroller ||
      scroller.scrollTop >= 200
    )
      return
    void loadOlder()
  }

  onCleanup(() => {
    if (historyContinuationFrame !== undefined) cancelAnimationFrame(historyContinuationFrame)
  })

  fill = () => {
    if (fillFrame !== undefined) return

    fillFrame = requestAnimationFrame(() => {
      fillFrame = undefined

      if (!params.id || !messagesReady()) return
      if (autoScroll.userScrolled() || historyLoading()) return

      const el = scroller
      if (!el) return
      if (el.scrollHeight > el.clientHeight + 1) return
      if (!historyMore()) return

      void loadOlder()
    })
  }

  createEffect(
    on(
      () =>
        [
          params.id,
          messagesReady(),
          historyMore(),
          historyLoading(),
          autoScroll.userScrolled(),
          visibleUserMessages().length,
        ] as const,
      ([id, ready, more, loading, scrolled]) => {
        if (!id || !ready || loading || scrolled) return
        if (!more) return
        fill()
      },
      { defer: true },
    ),
  )

  const draft = (id: string) =>
    extractPromptFromParts(sync().data.part[id] ?? [], {
      directory: sdk().directory,
      attachmentName: language.t("common.attachment"),
    })

  const line = (id: string) => {
    const text = draft(id)
      .map((part) => (part.type === "image" ? `[image:${part.filename}]` : part.content))
      .join("")
      .replace(/\s+/g, " ")
      .trim()
    if (text) return text
    return `[${language.t("common.attachment")}]`
  }

  const fail = (err: unknown) => {
    showToast({
      variant: "error",
      title: language.t("common.requestFailed"),
      description: formatServerError(err, language.t),
    })
  }

  const merge = (next: NonNullable<ReturnType<typeof info>>, target = sync()) => target.session.remember(next)

  const roll = (sessionID: string, next: NonNullable<ReturnType<typeof info>>["revert"], target = sync()) => {
    const session = target.session.get(sessionID)
    if (!session) return
    target.session.remember({ ...session, revert: next })
  }

  const busy = (sessionID: string) => sync().data.session_working(sessionID)

  const queuedFollowups = createMemo(() => {
    const id = params.id
    if (!id) return emptyFollowups
    return followup.items[id] ?? emptyFollowups
  })

  const editingFollowup = createMemo(() => {
    const id = params.id
    if (!id) return
    return followup.edit[id]
  })

  const followupMutation = useMutation(() => ({
    mutationFn: async (input: { sessionID: string; id: string; manual?: boolean }) => {
      const owner = sessionOwnership.capture()
      const item = (followup.items[input.sessionID] ?? []).find((entry) => entry.id === input.id)
      if (!item) return

      if (input.manual) setFollowup("paused", input.sessionID, undefined)
      setFollowup("failed", input.sessionID, undefined)

      const ok = await sendFollowupDraft({
        client: sdk().client,
        sync: sync(),
        serverSync: serverSync(),
        draft: item,
        optimisticBusy: item.sessionDirectory === sdk().directory,
      }).catch((err) => {
        setFollowup("failed", input.sessionID, input.id)
        fail(err)
        return false
      })
      if (!ok) return

      setFollowup("items", input.sessionID, (items) => (items ?? []).filter((entry) => entry.id !== input.id))
      if (input.manual) owner.run(resumeScroll)
    },
  }))

  const followupBusy = (sessionID: string) =>
    followupMutation.isPending && followupMutation.variables?.sessionID === sessionID

  const sendingFollowup = createMemo(() => {
    const id = params.id
    if (!id) return
    if (!followupBusy(id)) return
    return followupMutation.variables?.id
  })

  const queueEnabled = createMemo(() => {
    const id = params.id
    if (!id) return false
    return settings.general.followup() === "queue" && busy(id) && !composer.blocked() && !isChildSession()
  })

  const followupText = (item: FollowupDraft) => {
    const text = item.prompt
      .map((part) => {
        if (part.type === "image") return `[image:${part.filename}]`
        if (part.type === "file") return `[file:${part.path}]`
        if (part.type === "agent") return `@${part.name}`
        return part.content
      })
      .join("")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => !!line)

    if (text) return text
    return `[${language.t("common.attachment")}]`
  }

  const queueFollowup = (draft: FollowupDraft) => {
    setFollowup("items", draft.sessionID, (items) => [
      ...(items ?? []),
      { id: Identifier.ascending("message"), ...draft },
    ])
    setFollowup("failed", draft.sessionID, undefined)
    setFollowup("paused", draft.sessionID, undefined)
  }

  const followupDock = createMemo(() => queuedFollowups().map((item) => ({ id: item.id, text: followupText(item) })))

  const sendFollowup = (sessionID: string, id: string, opts?: { manual?: boolean }) => {
    if (sync().session.get(sessionID)?.parentID) return Promise.resolve()
    const item = (followup.items[sessionID] ?? []).find((entry) => entry.id === id)
    if (!item) return Promise.resolve()
    if (followupBusy(sessionID)) return Promise.resolve()

    return followupMutation.mutateAsync({ sessionID, id, manual: opts?.manual })
  }

  const editFollowup = (id: string) => {
    const sessionID = params.id
    if (!sessionID) return
    if (followupBusy(sessionID)) return

    const item = queuedFollowups().find((entry) => entry.id === id)
    if (!item) return

    setFollowup("items", sessionID, (items) => (items ?? []).filter((entry) => entry.id !== id))
    setFollowup("failed", sessionID, (value) => (value === id ? undefined : value))
    setFollowup("edit", sessionID, {
      id: item.id,
      prompt: item.prompt,
      context: item.context,
    })
  }

  const clearFollowupEdit = () => {
    const id = params.id
    if (!id) return
    setFollowup("edit", id, undefined)
  }

  const halt = (sessionID: string) =>
    busy(sessionID)
      ? sdk()
          .client.session.abort({ sessionID })
          .catch(() => {})
      : Promise.resolve()

  const revertMutation = useMutation(() => ({
    mutationFn: async (input: { sessionID: string; messageID: string }) => {
      const client = sdk().client
      const target = sync()
      const last = target.session.get(input.sessionID)?.revert
      const value = draft(input.messageID)
      await runPromptRollbackMutation({
        capturePrompt: prompt.capture,
        optimistic: (prompt) => {
          roll(input.sessionID, { messageID: input.messageID }, target)
          prompt.set(value)
        },
        request: () => halt(input.sessionID).then(() => client.session.revert(input)),
        complete: (result) => {
          if (result.data) merge(result.data, target)
        },
        rollback: () => roll(input.sessionID, last, target),
        fail,
      })
    },
  }))

  const restoreMutation = useMutation(() => ({
    mutationFn: async (id: string) => {
      const sessionID = params.id
      if (!sessionID) return

      const client = sdk().client
      const target = sync()
      const next = userMessages().find((item) => item.id > id)
      const last = target.session.get(sessionID)?.revert

      await runPromptRollbackMutation({
        capturePrompt: prompt.capture,
        optimistic: (promptSession) => {
          roll(sessionID, next ? { messageID: next.id } : undefined, target)
          if (next) {
            promptSession.set(draft(next.id))
            return
          }
          promptSession.reset()
        },
        request: () =>
          !next
            ? halt(sessionID).then(() => client.session.unrevert({ sessionID }))
            : halt(sessionID).then(() => client.session.revert({ sessionID, messageID: next.id })),
        complete: (result) => {
          if (result.data) merge(result.data, target)
        },
        rollback: () => roll(sessionID, last, target),
        fail,
      })
    },
  }))

  const reverting = createMemo(() => revertMutation.isPending || restoreMutation.isPending)
  const restoring = createMemo(() => (restoreMutation.isPending ? restoreMutation.variables : undefined))

  const revert = (input: { sessionID: string; messageID: string }) => {
    if (reverting()) return
    return revertMutation.mutateAsync(input)
  }

  const restore = (id: string) => {
    if (!params.id || reverting()) return
    return restoreMutation.mutateAsync(id)
  }

  const rolled = createMemo(() => {
    const id = revertMessageID()
    if (!id) return []
    return userMessages()
      .filter((item) => item.id >= id)
      .map((item) => ({ id: item.id, text: line(item.id) }))
  })

  const actions = { revert }

  createEffect(() => {
    const sessionID = params.id
    if (!sessionID) return

    const item = queuedFollowups()[0]
    if (!item) return
    if (followupBusy(sessionID)) return
    if (followup.failed[sessionID] === item.id) return
    if (followup.paused[sessionID]) return
    if (isChildSession()) return
    if (composer.blocked()) return
    if (busy(sessionID)) return

    void sendFollowup(sessionID, item.id)
  })

  createResizeObserver(
    () => promptDock,
    ({ height }) => {
      const next = Math.ceil(height)

      if (next === dockHeight) return

      const el = scroller
      const delta = next - dockHeight
      const stick = el && !ui.keepTimelinePosition
        ? !autoScroll.userScrolled() || el.scrollHeight - el.clientHeight - el.scrollTop < 10 + Math.max(0, delta)
        : false

      dockHeight = next

      if (stick) scrollToEnd()

      if (el) scheduleScrollState(el)
      fill()
    },
  )

  const { clearMessageHash, scrollToMessage } = useSessionHashScroll({
    sessionKey,
    sessionID: () => params.id,
    messagesReady,
    visibleUserMessages,
    historyMore,
    historyLoading,
    loadMore: (sessionID) => sync().session.history.loadMore(sessionID),
    currentMessageId: () => store.messageId,
    pendingMessage: () => ui.pendingMessage,
    setPendingMessage: (value) => setUi("pendingMessage", value),
    setActiveMessage,
    autoScroll: {
      pause: autoScroll.pause,
      forceScrollToBottom: () => {
        resumeAutoScroll()
        scrollToEnd()
      },
    },
    scroller: () => scroller,
    anchor,
    revealMessage: (id) => revealMessage(id),
    scheduleScrollState,
    consumePendingMessage: layout.pendingMessage.consume,
  })

  createEffect(
    on(
      () => params.id,
      (id) => {
        if (!id) requestAnimationFrame(() => inputRef?.focus())
      },
    ),
  )

  onMount(() => {
    makeEventListener(document, "keydown", handleKeyDown)
  })

  onCleanup(() => {
    if (reviewFrame !== undefined) cancelAnimationFrame(reviewFrame)
    if (todoFrame !== undefined) cancelAnimationFrame(todoFrame)
    if (todoTimer !== undefined) window.clearTimeout(todoTimer)
    if (diffFrame !== undefined) cancelAnimationFrame(diffFrame)
    if (diffTimer !== undefined) window.clearTimeout(diffTimer)
    if (scrollStateFrame !== undefined) cancelAnimationFrame(scrollStateFrame)
    if (fillFrame !== undefined) cancelAnimationFrame(fillFrame)
    stopRightSizing()
  })

  useUsageExceededDialogs()

  const composerRegion = () => {
    const controller = createSessionComposerRegionController({
      state: composer,
      sessionKey,
      sessionID: () => params.id,
      prompt,
      ready: () => !store.deferRender && messagesReady(),
      centered,
      hideTodo: dedicatedAnalysis,
      todo: {
        collapsed: () => view().todoCollapsed.get(),
        onToggle: () => view().todoCollapsed.set(!view().todoCollapsed.get()),
      },
      followup: () =>
        params.id && !isChildSession()
          ? {
              items: followupDock(),
              sending: sendingFollowup(),
              onSend: (id) => void sendFollowup(params.id!, id, { manual: true }),
              onEdit: editFollowup,
            }
          : undefined,
      revert: () =>
        rolled().length > 0
          ? {
              items: rolled(),
              restoring: restoring(),
              disabled: reverting(),
              onRestore: restore,
            }
          : undefined,
      onResponseSubmit: resumeScroll,
      openParent: () => {
        const id = info()?.parentID
        if (!id) return
        navigate(
          params.serverKey
            ? sessionHref(requireServerKey(params.serverKey), id)
            : legacySessionHref(sdk().directory, id),
        )
      },
      setPromptRef: (el) => {
        inputRef = el
      },
      setDockRef: (el) => {
        promptDock = el
      },
    })
    return (
      <SessionComposerRegion
        controller={controller}
        promptInput={
          <PromptInput
            variant="dock"
            controls={inputController()}
            hideVariantControl={generalChat()}
            expandComposerOnFocus={!generalChat()}
            hideAgentControl={dedicatedAnalysis() || (isDesktop() && deepLensHistory())}
            selectedExpertAgent={quickChat()?.agent}
            ref={(el) => {
              inputRef = el
            }}
            newSessionWorktree={newSessionWorktree()}
            onNewSessionWorktreeReset={() => setStore("newSessionWorktree", "main")}
            onSubmit={() => {
              comments.clear()
              resumeScroll()
            }}
            edit={editingFollowup()}
            onEditLoaded={clearFollowupEdit}
            shouldQueue={queueEnabled}
            onQueue={queueFollowup}
            onAbort={() => {
              const id = params.id
              if (!id) return
              setFollowup("paused", id, true)
            }}
          />
        }
      />
    )
  }

  const mobileTabs = (compact = false, bottom = false) => (
    <Tabs value={store.mobileTab} class="h-auto">
      <Tabs.List
        classList={{
          "!h-9": compact,
          "[&::after]:!border-b-0 [&::after]:!border-t [&::after]:!border-border-weak-base": bottom,
        }}
      >
        <Tabs.Trigger
          value="session"
          classList={{
            "!w-1/2 !max-w-none": true,
            "!border-b-0 !border-t !border-border-weak-base [&:has([data-selected])]:!border-t-transparent": bottom,
          }}
          classes={{ button: compact ? "w-full !py-2" : "w-full" }}
          onClick={() => setStore("mobileTab", "session")}
        >
          {dedicatedAnalysis() ? "分析内容" : language.t("session.tab.session")}
        </Tabs.Trigger>
        <Tabs.Trigger
          value="changes"
          classList={{
            "!w-1/2 !max-w-none !border-r-0": true,
            "!border-b-0 !border-t !border-border-weak-base [&:has([data-selected])]:!border-t-transparent": bottom,
          }}
          classes={{ button: compact ? "w-full !py-2" : "w-full" }}
          onClick={() => setStore("mobileTab", "changes")}
        >
          {dedicatedAnalysis()
            ? "分析结果"
            : hasReview()
              ? language.t("session.review.filesChanged", { count: reviewCount() })
              : language.t("session.review.change.other")}
        </Tabs.Trigger>
      </Tabs.List>
    </Tabs>
  )
  const mobileTabsBottom = createMemo(
    () => !isDesktop() && settings.general.newLayoutDesigns() && settings.general.mobileTitlebarPosition() === "bottom",
  )

  return (
    <DeepTradingWorkbenchProvider sessionID={() => params.id} active={deepTrading}>
      <DeepInsightWorkbenchProvider sessionID={() => params.id} active={deepInsight}>
      <MstockWorkbenchProvider sessionID={() => params.id} active={mstock}>
      <DeepInspectWorkbenchProvider sessionID={() => params.id} active={deepInspect}>
      <ZhengqiWorkbenchProvider sessionID={() => params.id} active={zhengqi}>
      <ShoppersWorkbenchProvider sessionID={() => params.id} active={shoppers}>
      <DeepGeoWorkbenchProvider sessionID={() => params.id} active={deepGeo}>
      <AiScienceWorkbenchProvider sessionID={() => params.id} active={aiScience}>
      <div
        class="relative size-full overflow-hidden flex flex-col"
        classList={{ "cmcc-general-chat": generalChat() }}
        data-cmcc-general-chat={generalChat() ? "true" : undefined}
      >
        {sessionSync() ?? ""}
        <SessionHeader />
          <Show when={cmccLayout() && !dedicatedAnalysis()}>
          <button
            type="button"
            class="absolute right-3 top-2 z-50 flex size-8 shrink-0 items-center justify-center rounded-[6px] text-v2-icon-icon-muted transition-[background-color,color] duration-150 hover:bg-v2-overlay-simple-overlay-hover hover:text-v2-icon-icon-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-v2-border-border-active data-[pressed]:bg-v2-overlay-simple-overlay-hover data-[pressed]:text-v2-icon-icon-base disabled:pointer-events-none disabled:opacity-35"
            classList={{ "cmcc-side-toggle": generalChat() }}
            data-pressed={view().reviewPanel.opened() ? "" : undefined}
            title={view().reviewPanel.opened() ? "隐藏右栏" : "展开右栏"}
            aria-label={view().reviewPanel.opened() ? "隐藏右栏" : "展开右栏"}
            aria-controls="review-panel"
            aria-pressed={view().reviewPanel.opened()}
            disabled={!params.id}
            onClick={toggleCmccRightPanel}
          >
            <Show
              when={generalChat()}
              fallback={<Icon name={view().reviewPanel.opened() ? "layout-right-full" : "layout-right"} class="size-4" />}
            >
              <svg viewBox="0 0 24 24" class="size-5" aria-hidden="true">
                <use href={`${rightPanelIcons}#${view().reviewPanel.opened() ? "close" : "open"}`} width="24" height="24" />
              </svg>
            </Show>
          </button>
        </Show>
        <div
          class="flex-1 min-h-0 flex flex-col md:flex-row"
          classList={{
            "gap-2 p-2": settings.general.newLayoutDesigns() && !cmccLayout(),
          }}
        >
          <Show when={!isDesktop() && !!params.id && !settings.general.newLayoutDesigns()}>{mobileTabs()}</Show>

          <div
            classList={{
              "@container relative shrink-0 flex flex-col min-h-0 h-full transition-[width]": true,
              "flex-1": cmccLayout(),
              "flex-1 md:flex-none": !cmccLayout(),
              "duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[width] motion-reduce:transition-none":
                !size.active() && !ui.reviewSnap && !ui.rightSizing,
            }}
            style={{
              width: contentPanelWidth(),
            }}
          >
            <div
              classList={{
                "flex-1 min-h-0 flex flex-col": true,
                "bg-[var(--cmcc-home-background)]": settings.general.newLayoutDesigns(),
                "bg-background-stronger": !settings.general.newLayoutDesigns(),
                "rounded-[10px] overflow-hidden": settings.general.newLayoutDesigns() && !cmccLayout(),
                "shadow-[var(--v2-elevation-raised)]":
                  settings.general.newLayoutDesigns() && !!params.id && !cmccLayout(),
                  "border-r border-v2-border-border-base": cmccLayout() && !dedicatedAnalysis(),
              }}
            >
              <Show when={!isDesktop() && !!params.id && settings.general.newLayoutDesigns() && !mobileTabsBottom()}>
                {mobileTabs(true)}
              </Show>
              <div class="flex-1 min-h-0 overflow-hidden">
                <Switch>
                  <Match when={params.id && mobileChanges()}>
                      <Switch>
                        <Match when={deepTrading()}>
                          <DeepTradingResultsPanel />
                        </Match>
                        <Match when={deepInspect()}>
                          <DeepInspectResultsPanel />
                        </Match>
                        <Match when={deepInsight()}>
                          <DeepInsightResultsPanel />
                        </Match>
                        <Match when={mstock()}><MstockResultsPanel /></Match>
                        <Match when={zhengqi()}>
                          <ZhengqiResultsPanel />
                        </Match>
                        <Match when={shoppers()}>
                          <ShoppersResultsPanel />
                        </Match>
                        <Match when={deepGeo()}>
                          <DeepGeoResultsPanel />
                        </Match>
                        <Match when={aiScience()}>
                          <AiScienceResultsPanel />
                        </Match>
                        <Match when={true}>
                        <div class="relative h-full overflow-hidden">
                          {reviewContent({
                            diffStyle: "unified",
                            classes: {
                              root: "pb-8 [&_[data-slot=session-review-list]]:pb-0",
                              header: "px-4 !h-16 !pb-4",
                              container: "px-4",
                            },
                            loadingClass: "px-4 py-4 text-text-weak",
                            emptyClass:
                              "h-full pb-64 -mt-4 flex flex-col items-center justify-center text-center gap-6",
                          })}
                        </div>
                        </Match>
                      </Switch>
                  </Match>
                  <Match when={params.id}>
                    <Show when={messagesReady() ? params.id : undefined} keyed>
                      {(_id) => (
                          <Switch>
                            <Match when={deepTrading()}>
                              <Show when={isDesktop()} fallback={<DeepTradingSessionView />}>
                                <DeepTradingSplitLayout
                                  left={
                                    <>
                                      <div class="min-h-0 flex-1 overflow-hidden">
                                        <DeepTradingSessionView />
                                      </div>
                                      {composerRegion()}
                                    </>
                                  }
                                  right={<DeepTradingResultsPanel />}
                                />
                              </Show>
                            </Match>
                            <Match when={deepInsight()}>
                              <Show when={isDesktop()} fallback={<DeepInsightSessionView />}>
                                <DeepTradingSplitLayout persistKey="deepinsight-panels" label="深度研究"
                                  left={<><div class="min-h-0 flex-1 overflow-hidden"><DeepInsightSessionView /></div>{composerRegion()}</>}
                                  right={<DeepInsightResultsPanel />} />
                              </Show>
                            </Match>
                            <Match when={mstock()}>
                              <Show when={isDesktop()} fallback={<MstockSessionView />}>
                                <DeepTradingSplitLayout persistKey="mstock-panels" label="多股对比" left={<><div class="min-h-0 flex-1 overflow-hidden"><MstockSessionView /></div>{composerRegion()}</>} right={<MstockResultsPanel />} />
                              </Show>
                            </Match>
                            <Match when={deepInspect()}>
                              <Show when={isDesktop()} fallback={<DeepInspectSessionView />}>
                                <DeepTradingSplitLayout
                                  persistKey="deepinspect-panels"
                                  label="DeepInspect"
                                  left={
                                    <>
                                      <div class="min-h-0 flex-1 overflow-hidden">
                                        <DeepInspectSessionView />
                                      </div>
                                      {composerRegion()}
                                    </>
                                  }
                                  right={<DeepInspectResultsPanel />}
                                />
                              </Show>
                            </Match>
                            <Match when={zhengqi()}>
                              <Show when={isDesktop()} fallback={<ZhengqiSessionView />}>
                                <DeepTradingSplitLayout
                                  persistKey="zhengqi-panels"
                                  label="DeepEngage"
                                  left={
                                    <>
                                      <div class="min-h-0 flex-1 overflow-hidden">
                                        <ZhengqiSessionView />
                                      </div>
                                      {composerRegion()}
                                    </>
                                  }
                                  right={<ZhengqiResultsPanel />}
                                />
                              </Show>
                            </Match>
                            <Match when={shoppers()}>
                              <Show when={isDesktop()} fallback={<ShoppersSessionView />}>
                                <DeepTradingSplitLayout
                                  persistKey="shoppers-pro-panels"
                                  label="好买手"
                                  left={
                                    <>
                                      <div class="min-h-0 flex-1 overflow-hidden">
                                        <ShoppersSessionView />
                                      </div>
                                      {composerRegion()}
                                    </>
                                  }
                                  right={<ShoppersResultsPanel />}
                                />
                              </Show>
                            </Match>
                            <Match when={deepGeo()}>
                              <Show when={isDesktop()} fallback={<DeepGeoSessionView />}>
                                <DeepTradingSplitLayout
                                  persistKey="deepgeo-panels"
                                  label="AI+位置"
                                  left={
                                    <>
                                      <div class="min-h-0 flex-1 overflow-hidden">
                                        <DeepGeoSessionView />
                                      </div>
                                      {composerRegion()}
                                    </>
                                  }
                                  right={<DeepGeoResultsPanel />}
                                />
                              </Show>
                            </Match>
                            <Match when={aiScience()}>
                              <Show when={isDesktop()} fallback={<AiScienceSessionView />}>
                                <DeepTradingSplitLayout
                                  persistKey="ai-for-science-panels"
                                  label="AI for Science"
                                  left={
                                    <>
                                      <div class="min-h-0 flex-1 overflow-hidden">
                                        <AiScienceSessionView />
                                      </div>
                                      {composerRegion()}
                                    </>
                                  }
                                  right={<AiScienceResultsPanel />}
                                />
                              </Show>
                            </Match>
                            <Match when={true}>
                            <MessageTimeline
                              generalChat={generalChat()}
                              classicProgress={isDesktop() && generalChat()}
                              assistantIdentity={quickChat()}
                              actions={actions}
                              scroll={ui.scroll}
                              onResumeScroll={resumeScroll}
                              setScrollRef={setScrollRef}
                              onScheduleScrollState={scheduleScrollState}
                              onAutoScrollHandleScroll={autoScroll.handleScroll}
                              onMarkScrollGesture={markScrollGesture}
                              hasScrollGesture={hasScrollGesture}
                              onUserScroll={markUserScroll}
                              onHistoryScroll={onHistoryScroll}
                              onAutoScrollInteraction={autoScroll.handleInteraction}
                              keepScrollPosition={() => ui.keepTimelinePosition}
                              onKeepScrollPosition={() => setUi("keepTimelinePosition", true)}
                              shouldAnchorBottom={() =>
                                !ui.keepTimelinePosition &&
                                !location.hash && !store.messageId && !ui.pendingMessage && !autoScroll.userScrolled()
                              }
                              centered={centered()}
                              setContentRef={(el) => {
                                content = el
                                autoScroll.contentRef(el)

                                const root = scroller
                                if (root) scheduleScrollState(root)
                              }}
                              userMessages={visibleUserMessages()}
                              setHistoryAnchor={(handlers) => {
                                captureHistoryAnchor = handlers.capture
                                restoreHistoryAnchor = handlers.restore
                              }}
                              anchor={anchor}
                              setRevealMessage={(fn) => {
                                revealMessage = fn
                              }}
                              setScrollToEnd={(fn) => {
                                scrollToEnd = fn
                              }}
                            />
                            </Match>
                          </Switch>
                      )}
                    </Show>
                  </Match>
                  <Match when={true}>
                    <NewSessionView worktree={newSessionWorktree()} />
                  </Match>
                </Switch>
              </div>

              <Show
                  when={
                    (params.id || !newSessionDesign()) && !mobileChanges() && (!dedicatedAnalysis() || !isDesktop())
                  }
              >
                {(_) => composerRegion()}
              </Show>
              <Show when={!!params.id && mobileTabsBottom()}>{mobileTabs(true, true)}</Show>
            </div>

              <Show when={desktopReviewOpen() && !cmccLayout() && !dedicatedAnalysis()}>
              <div onPointerDown={() => size.start()}>
                <ResizeHandle
                  classList={{
                    "-right-1": settings.general.newLayoutDesigns(),
                  }}
                  direction="horizontal"
                  size={layout.session.width()}
                  min={450}
                  max={typeof window === "undefined" ? 1000 : window.innerWidth * 0.45}
                  onResize={(width) => {
                    size.touch()
                    layout.session.resize(width)
                  }}
                />
              </div>
            </Show>
          </div>

            <Show when={cmccLayout() && !dedicatedAnalysis()}>
            <div
              role="separator"
              aria-orientation="vertical"
              class="relative z-20 h-full w-1 shrink-0 cursor-col-resize bg-transparent before:absolute before:inset-y-0 before:left-1/2 before:w-px before:-translate-x-1/2 before:bg-v2-border-border-base hover:before:bg-v2-border-border-strong"
              onPointerDown={startRightSizing}
            />
          </Show>

            <Show when={!dedicatedAnalysis()}>
            <SessionSidePanel
              generalChat={generalChat()}
              canReview={canReview}
              diffs={reviewDiffs}
              diffsReady={reviewReady}
              empty={reviewEmptyText}
              hasReview={hasReview}
              reviewCount={reviewCount}
              reviewPanel={reviewPanel}
              activeDiff={tree.activeDiff}
              focusReviewDiff={focusReviewDiff}
              reviewSnap={ui.reviewSnap}
              size={size}
              open={cmccLayout() ? cmccRightOpen : undefined}
              width={cmccLayout() ? cmccRightWidth : undefined}
              plain={cmccLayout()}
            />
          </Show>
        </div>

        <TerminalPanel />
      </div>
      </AiScienceWorkbenchProvider>
      </DeepGeoWorkbenchProvider>
      </ShoppersWorkbenchProvider>
      </ZhengqiWorkbenchProvider>
      </DeepInspectWorkbenchProvider>
      </MstockWorkbenchProvider>
      </DeepInsightWorkbenchProvider>
    </DeepTradingWorkbenchProvider>
  )
}
