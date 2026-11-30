import "@/index.css"
import * as Sentry from "@sentry/solid"
import { I18nProvider } from "@opencode-ai/ui/context"
import { DialogProvider } from "@opencode-ai/ui/context/dialog"
import { FileComponentProvider } from "@opencode-ai/ui/context/file"
import { MarkedProvider } from "@opencode-ai/ui/context/marked"
import { wrapMarkdownTables } from "@/utils/markdown-tables"
import { File } from "@opencode-ai/session-ui/file"
import { Font } from "@opencode-ai/ui/font"
import { ThemeProvider } from "@opencode-ai/ui/theme/context"
import { MetaProvider } from "@solidjs/meta"
import { type BaseRouterProps, Navigate, Route, Router, useLocation, useParams, useSearchParams } from "@solidjs/router"
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/solid-query"
import { Effect } from "effect"
import {
  type Component,
  createEffect,
  createMemo,
  createRenderEffect,
  createResource,
  createSignal,
  ErrorBoundary,
  For,
  type JSX,
  lazy,
  onCleanup,
  type ParentProps,
  Show,
} from "solid-js"
import { Dynamic } from "solid-js/web"
import { CommandProvider, useCommand, type CommandOption } from "@/context/command"
import { CommentsProvider } from "@/context/comments"
import { FileProvider } from "@/context/file"
import { ServerSDKProvider, useServerSDK } from "@/context/server-sdk"
import { ServerSyncProvider, useServerSync } from "@/context/server-sync"
import { GlobalProvider, useGlobal } from "@/context/global"
import { HighlightsProvider } from "@/context/highlights"
import { LanguageProvider, type Locale, useLanguage } from "@/context/language"
import { LayoutProvider } from "@/context/layout"
import { ModelsProvider } from "@/context/models"
import { NotificationProvider, useNotification } from "@/context/notification"
import { PermissionProvider } from "@/context/permission"
import { usePlatform } from "@/context/platform"
import { PromptProvider } from "@/context/prompt"
import { ServerConnection, ServerProvider, serverName, useServer } from "@/context/server"
import { SettingsProvider, useSettings } from "@/context/settings"
import { TerminalProvider } from "@/context/terminal"
import { TabsProvider, useTabs, type DraftTab } from "@/context/tabs"
import { SDKProvider, useSDK } from "@/context/sdk"
import { WslServersProvider } from "@/wsl/context"
import DirectoryLayout, { DirectoryDataProvider } from "@/pages/directory-layout"
import NewLayout from "@/pages/layout-new"
import { CmccDeepLensRoute } from "@/pages/cmcc-deeplens"
import { ErrorPage } from "./pages/error"
import { useCheckServerHealth } from "./utils/server-health"
import {
  legacySessionHref,
  legacySessionServer,
  requireServerKey,
  selectSessionLineage,
  sessionHref,
} from "./utils/session-route"
import { isSessionNotFoundError } from "./utils/server-errors"
import { useDockApi } from "./context/dockapi"
import {
  cmccArtifactWorkspace,
  cmccEnsureWorkspace,
  cmccRememberConversationWorkspace,
  cmccRuntimeWorkspace,
} from "./utils/cmcc-workspace"
import { cmccKnowledgeNotebooks } from "./utils/cmcc-knowledge"
import { CMCC_DEFAULT_RESEARCH_EXPERT } from "./utils/cmcc-experts"
import { showToast } from "./utils/toast"
import { DeepInsightMark } from "@/components/brand"
import { AppLoading } from "@/components/app-loading"
import { NewSessionLoading } from "@/components/session/session-new-design-view"
import { pathKey } from "@/utils/path-key"

const LegacyLayout = lazy(() => import("@/pages/layout"))
const Session = lazy(() => import("@/pages/session"))
const NewSession = lazy(() => import("@/pages/new-session"))
const Mobile = lazy(() => import("@/pages/mobile/page"))
const LegacyHome = lazy(() => import("@/pages/home").then((module) => ({ default: module.LegacyHome })))
const CmccExpertCenterRoute = lazy(() =>
  import("@/pages/cmcc-experts").then((module) => ({ default: module.CmccExpertCenterRoute })),
)
const CmccExpertRoute = lazy(() =>
  import("@/pages/cmcc-experts").then((module) => ({ default: module.CmccExpertRoute })),
)
const MstockForm = lazy(() => import("@/pages/mstock/form"))
const GeneralDeepInsightRoute = lazy(() => import("@/pages/general-deepinsight/page"))
function MstockRoute() {
  const dockapi = useDockApi()
  const server = useServer()
  return <Show when={dockapi.workspace?.directoryPath}>{(directory) => <TargetServerScopedProviders directory={directory}><SDKProvider directory={directory}><DirectoryDataProvider directory={directory} server={() => server.key}><MstockForm /></DirectoryDataProvider></SDKProvider></TargetServerScopedProviders>}</Show>
}
const CmccPluginHubRoute = lazy(() =>
  import("@/pages/cmcc-plugin-hub").then((module) => ({ default: module.CmccPluginHubRoute })),
)
const CmccKnowledgeHomeRoute = lazy(() =>
  import("@/pages/cmcc-knowledge").then((module) => ({ default: module.CmccKnowledgeHomeRoute })),
)
const CmccKnowledgeNotebookRoute = lazy(() =>
  import("@/pages/cmcc-knowledge").then((module) => ({ default: module.CmccKnowledgeNotebookRoute })),
)
const CmccCasesRoute = lazy(() =>
  import("@/pages/cmcc-cases").then((module) => ({ default: module.CmccCasesRoute })),
)
const CmccCaseDetailRoute = lazy(() =>
  import("@/pages/cases/case-detail").then((module) => ({ default: module.CmccCaseDetailRoute })),
)

const SessionRoute = () => {
  const settings = useSettings()
  const params = useParams()
  const [search] = useSearchParams<{ draftId?: string; prompt?: string }>()
  const sdk = useSDK()
  const server = useServer()
  const tabs = useTabs()

  if (params.id && settings.general.newLayoutDesigns()) {
    const sessionID = params.id
    return (
      <Show when={tabs.ready()}>
        {(_) => {
          const persisted = tabs.store.filter((item) => item.type === "session")
          return <Navigate href={sessionHref(legacySessionServer(persisted, sessionID, server.key), sessionID)} />
        }}
      </Show>
    )
  }

  // When the new layout is enabled, the legacy new-session route (/:dir/session with no id)
  // is replaced by a draft at /new-session?draftId=…
  createEffect(() => {
    if (!settings.general.newLayoutDesigns()) return
    if (params.id || search.draftId) return
    if (!tabs.ready() || !sdk().directory) return
    tabs.newDraft({ server: server.key, directory: sdk().directory }, search.prompt)
  })

  return (
    <SessionProviders>
      <Session />
    </SessionProviders>
  )
}

const TargetSessionRoute = () => {
  const params = useParams<{ serverKey: string; id: string }>()
  const global = useGlobal()
  const conn = createMemo(() => {
    const key = requireServerKey(params.serverKey)
    return global.servers.list().find((item) => ServerConnection.key(item) === key)
  })

  return (
    <Show when={requireServerKey(params.serverKey)} keyed>
      <ServerSDKProvider server={conn}>
        <ServerSyncProvider server={conn}>
          <ResolvedTargetSessionRoute />
        </ServerSyncProvider>
      </ServerSDKProvider>
    </Show>
  )
}

function ResolvedTargetSessionRoute() {
  const params = useParams<{ serverKey: string; id: string }>()
  const settings = useSettings()
  const tabs = useTabs()
  const sync = useServerSync()
  const dockapi = useDockApi()
  const serverKey = createMemo(() => requireServerKey(params.serverKey))
  const cached = createMemo(() => sync().session.lineage.peek(params.id))
  const binding = createMemo(() => dockapi.sessions.findByOpenCodeId(params.id))
  const [resolved] = createResource(
    () => {
      if (cached()) return
      return { id: params.id, server: serverKey(), sync: sync(), binding: binding() }
    },
    async ({ id, server, sync, binding }) => {
      if (binding) {
        await sync.project.loadSessions(binding.directoryPath)
        const loaded = sync.session.lineage.peek(id)
        if (loaded) return loaded
      }
      return sync.session.lineage.resolve(id).catch((error) => {
        if (isSessionNotFoundError(error, id)) tabs.removeSessionTab({ server, sessionId: id })
        throw error
      })
    },
  )
  const current = createMemo(() => selectSessionLineage(params.id, cached(), resolved()))
  const directory = createMemo(() => current()?.session.directory)
  const targetDirectory = () => directory()!

  createEffect(() => {
    const session = current()
    if (!session) return
    tabs.addSessionTab({
      server: serverKey(),
      sessionId: session.root.id,
    })
  })

  return (
    <TargetServerScopedProviders directory={directory} sessionID={() => params.id}>
      <Show when={!!current() || resolved.state !== "errored"} fallback={<ErrorPage error={resolved.error} />}>
        <Show when={directory()}>
          <Show
            when={settings.general.newLayoutDesigns()}
            fallback={<Navigate href={legacySessionHref(directory()!, params.id)} />}
          >
            <SDKProvider directory={targetDirectory}>
              <DirectoryDataProvider directory={targetDirectory} server={serverKey}>
                <TargetSessionPage />
              </DirectoryDataProvider>
            </SDKProvider>
          </Show>
        </Show>
      </Show>
    </TargetServerScopedProviders>
  )
}

function TargetSessionPage() {
  const sdk = useSDK()
  const serverSDK = useServerSDK()
  return (
    <Show when={`${serverSDK().scope}\0${sdk().directory}`} keyed>
      <SessionProviders>
        <Session />
      </SessionProviders>
    </Show>
  )
}

// Wraps the non-draft routes. They are gated on (and keyed to) the globally selected
// server via ServerKey, then provide the server-scoped shell (Permission/Layout/
// Notification/Models + the visual Layout) for that server.
function SelectedServerProviders(props: ParentProps) {
  return (
    <ServerKey>
      <ServerSDKProvider>
        <ServerSyncProvider>{props.children}</ServerSyncProvider>
      </ServerSDKProvider>
    </ServerKey>
  )
}

function LegacyServerLayout(props: ParentProps) {
  return (
    <SelectedServerProviders>
      <LegacyServerScopedShell>{props.children}</LegacyServerScopedShell>
    </SelectedServerProviders>
  )
}

function DraftRoute() {
  const [search] = useSearchParams<{ draftId?: string }>()
  const tabs = useTabs()
  return (
    <Show when={tabs.ready()}>
      <Show
        when={tabs.store.find((tab): tab is DraftTab => tab.type === "draft" && tab.draftID === search.draftId)}
        keyed
        fallback={<Navigate href="/app" />}
      >
        {(draft) => <ResolvedDraftRoute draft={draft} />}
      </Show>
    </Show>
  )
}

function ResolvedDraftRoute(props: { draft: DraftTab }) {
  const global = useGlobal()
  const conn = createMemo(() => global.servers.list().find((item) => ServerConnection.key(item) === props.draft.server))
  const directory = () => props.draft.directory
  const serverKey = () => props.draft.server

  return (
    <Show when={`${props.draft.server}\0${props.draft.directory}`} keyed>
      <ServerSDKProvider server={conn}>
        <ServerSyncProvider server={conn}>
          <Show when={props.draft.homeTeamPicker || props.draft.researchMode} fallback={
          <TargetServerScopedProviders directory={directory}>
            <SDKProvider directory={directory}>
              <DirectoryDataProvider directory={directory} server={serverKey}>
                <DraftProviders>
                  <NewSession />
                </DraftProviders>
              </DirectoryDataProvider>
            </SDKProvider>
          </TargetServerScopedProviders>
          }>
            <SDKProvider directory={directory}>
              <PromptProvider><NewSession /></PromptProvider>
            </SDKProvider>
          </Show>
        </ServerSyncProvider>
      </ServerSDKProvider>
    </Show>
  )
}

function UiI18nBridge(props: ParentProps) {
  const language = useLanguage()
  return <I18nProvider value={{ locale: language.intl, t: language.t }}>{props.children}</I18nProvider>
}

declare global {
  interface Window {
    __OPENCODE__?: {
      deepLinks?: string[]
    }
    api?: {
      setTitlebar?: (theme: { mode: "light" | "dark" }) => Promise<void>
      exportDebugLogs?: () => Promise<string>
    }
  }
}

function QueryProvider(props: ParentProps) {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnReconnect: false,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
      },
    },
  })
  onCleanup(() => client.clear())
  return <QueryClientProvider client={client}>{props.children}</QueryClientProvider>
}

function BodyDesignClass() {
  const settings = useSettings()

  createRenderEffect(() => {
    if (typeof document === "undefined") return

    const enabled = settings.general.newLayoutDesigns()
    document.body.toggleAttribute("data-new-layout", enabled)
    document.body.classList.toggle("text-12-regular", !enabled)
    document.body.classList.toggle("font-(family-name:--font-family-text)", enabled)
    document.body.classList.toggle("text-[13px]", enabled)
    document.body.classList.toggle("font-[440]", enabled)
  })

  return null
}

// Server-agnostic providers shared across every route. These live in the shared
// shell (router root) so they stay mounted regardless of the active server/route.
function SharedProviders(props: ParentProps) {
  return (
    <>
      <BodyDesignClass />
      <CommandProvider>
        <DesktopCommands />
        <HighlightsProvider>{props.children}</HighlightsProvider>
      </CommandProvider>
    </>
  )
}

function DesktopCommands() {
  const command = useCommand()
  const language = useLanguage()
  const platform = usePlatform()

  command.register("desktop", () => {
    const commands: CommandOption[] = []
    if (platform.platform === "desktop" && platform.exportDebugLogs) {
      commands.push({
        id: "logs.export",
        title: "Export logs",
        category: language.t("command.category.settings"),
        onSelect: () => {
          void platform.exportDebugLogs?.()
        },
      })
    }
    return commands
  })

  return null
}

// Server-scoped providers shared by the legacy shell and the top-level new shell.
type ServerScopedShellProps = ParentProps<{
  directory?: () => string | undefined
  sessionID?: () => string | undefined
}>

function ServerScopedProviders(props: ServerScopedShellProps) {
  return (
    <PermissionProvider directory={props.directory}>
      <LayoutProvider>
        <ModelsProvider directory={props.directory}>{props.children}</ModelsProvider>
      </LayoutProvider>
    </PermissionProvider>
  )
}

function LegacyServerScopedShell(props: ServerScopedShellProps) {
  return (
    <ServerScopedProviders directory={props.directory} sessionID={props.sessionID}>
      <LegacyLayout>{props.children}</LegacyLayout>
    </ServerScopedProviders>
  )
}

function NewAppLayout(props: ParentProps) {
  return (
    <SelectedServerProviders>
      <ServerScopedProviders>
        <CmccRuntimePrewarm />
        <NewLayout>{props.children}</NewLayout>
      </ServerScopedProviders>
    </SelectedServerProviders>
  )
}

function BusinessLayout(props: ParentProps) {
  const location = useLocation()
  const settings = useSettings()
  const mobile = () => /^\/mobile(?:\/|$)/.test(location.pathname)
  return (
    <Show when={mobile()} fallback={
      <Show when={settings.general.newLayoutDesigns()} fallback={props.children}>
        <NewAppLayout>{props.children}</NewAppLayout>
      </Show>
    }>
      <SelectedServerProviders>
        <ServerScopedProviders>{props.children}</ServerScopedProviders>
      </SelectedServerProviders>
    </Show>
  )
}

function MobileRoute() {
  const dockapi = useDockApi()
  const server = useServer()
  const identity = () => dockapi.user && dockapi.workspace?.directoryPath
    ? `${dockapi.user.id}\0${dockapi.workspace.directoryPath}`
    : undefined
  return (
    <Show when={identity()} keyed fallback={<AppLoading />}>
      {(key) => {
        const directory = () => key.slice(key.indexOf("\0") + 1)
        return (
          <TargetServerScopedProviders directory={directory}>
            <SDKProvider directory={directory}>
              <DirectoryDataProvider directory={directory} server={() => server.key} sessionID={() => undefined}>
                <DraftProviders><Mobile /></DraftProviders>
              </DirectoryDataProvider>
            </SDKProvider>
          </TargetServerScopedProviders>
        )
      }}
    </Show>
  )
}

function CmccRuntimePrewarm() {
  const queryClient = useQueryClient()
  const sync = useServerSync()
  const dockapi = useDockApi()

  createEffect(() => {
    const runtime = dockapi.workspace?.directoryPath
    if (!runtime) return
    void queryClient.ensureQueryData(sync().queryOptions.agents(pathKey(runtime))).catch(() => undefined)
  })

  return null
}

function TargetServerScopedProviders(props: ServerScopedShellProps) {
  return (
    <PermissionProvider directory={props.directory}>
      <MarkSessionNotificationsViewed sessionID={props.sessionID} />
      <ModelsProvider directory={props.directory}>{props.children}</ModelsProvider>
    </PermissionProvider>
  )
}

function MarkSessionNotificationsViewed(props: { sessionID?: () => string | undefined }) {
  const notification = useNotification()
  createEffect(() => {
    const sessionID = props.sessionID?.()
    if (!notification.ready() || !sessionID) return
    if (notification.session.unseenCount(sessionID) === 0) return
    notification.session.markViewed(sessionID)
  })
  return null
}

function SessionProviders(props: ParentProps) {
  return (
    <TerminalProvider>
      <FileProvider>
        <PromptProvider>
          <CommentsProvider>{props.children}</CommentsProvider>
        </PromptProvider>
      </FileProvider>
    </TerminalProvider>
  )
}

// The draft page only renders the prompt composer, so it drops TerminalProvider.
// FileProvider and CommentsProvider stay because PromptInput uses file search and comment context.
function DraftProviders(props: ParentProps) {
  return (
    <FileProvider>
      <PromptProvider>
        <CommentsProvider>{props.children}</CommentsProvider>
      </PromptProvider>
    </FileProvider>
  )
}

export function AppBaseProviders(props: ParentProps<{ locale?: Locale }>) {
  return (
    <MetaProvider>
      <Font />
      <ThemeProvider
        onThemeApplied={(_, mode) => {
          void window.api?.setTitlebar?.({ mode })
        }}
      >
        <LanguageProvider locale={props.locale}>
          <UiI18nBridge>
            <ErrorBoundary
              fallback={(error) => {
                Sentry.captureException(error)
                return <ErrorPage error={error} />
              }}
            >
              <QueryProvider>
                <WslServersProvider>
                  <DialogProvider>
                    <MarkedProvider transformHtml={wrapMarkdownTables}>
                      <FileComponentProvider component={File}>{props.children}</FileComponentProvider>
                    </MarkedProvider>
                  </DialogProvider>
                </WslServersProvider>
              </QueryProvider>
            </ErrorBoundary>
          </UiI18nBridge>
        </LanguageProvider>
      </ThemeProvider>
    </MetaProvider>
  )
}

function ConnectionGate(props: ParentProps<{ disableHealthCheck?: boolean }>) {
  const server = useServer()
  const checkServerHealth = useCheckServerHealth()

  const [checkMode, setCheckMode] = createSignal<"blocking" | "background">("blocking")

  // performs repeated health check with a grace period for
  // non-http connections, otherwise fails instantly
  const [startupHealthCheck, healthCheckActions] = createResource(() =>
    props.disableHealthCheck
      ? true
      : Effect.gen(function* () {
          if (!server.current) return true
          const { http, type } = server.current

          while (true) {
            const res = yield* Effect.promise(() => checkServerHealth(http))
            if (res.healthy) return true
            if (checkMode() === "background" || type === "http") return false
          }
        }).pipe(
          Effect.timeoutOrElse({ duration: "10 seconds", orElse: () => Effect.succeed(false) }),
          Effect.ensuring(Effect.sync(() => setCheckMode("background"))),
          Effect.runPromise,
        ),
  )
  const checking = createMemo(
    () => checkMode() === "blocking" && ["unresolved", "pending"].includes(startupHealthCheck.state),
  )

  return (
    <Show when={!checking()} fallback={<AppLoading />}>
      <Show
        when={startupHealthCheck.latest}
        fallback={
          <ConnectionError
            onRetry={() => {
              if (checkMode() === "background") void healthCheckActions.refetch()
            }}
            onServerSelected={(key) => {
              setCheckMode("blocking")
              server.setActive(key)
              void healthCheckActions.refetch()
            }}
          />
        }
      >
        {props.children}
      </Show>
    </Show>
  )
}

function ConnectionError(props: { onRetry?: () => void; onServerSelected?: (key: ServerConnection.Key) => void }) {
  const language = useLanguage()
  const server = useServer()
  const others = () => server.list.filter((s) => ServerConnection.key(s) !== server.key)
  const name = createMemo(() => server.name || server.key)
  const serverToken = "\u0000server\u0000"
  const unreachable = createMemo(() => language.t("app.server.unreachable", { server: serverToken }).split(serverToken))

  const timer = setInterval(() => props.onRetry?.(), 1000)
  onCleanup(() => clearInterval(timer))

  return (
    <div class="h-dvh w-screen flex flex-col items-center justify-center bg-background-base gap-6 p-6">
      <div class="flex flex-col items-center max-w-md text-center">
        <DeepInsightMark class="w-12 h-15 mb-4" />
        <p class="text-14-regular text-text-base">
          {unreachable()[0]}
          <span class="text-text-strong font-medium">{name()}</span>
          {unreachable()[1]}
        </p>
        <p class="mt-1 text-12-regular text-text-weak">{language.t("app.server.retrying")}</p>
      </div>
      <Show when={others().length > 0}>
        <div class="flex flex-col gap-2 w-full max-w-sm">
          <span class="text-12-regular text-text-base text-center">{language.t("app.server.otherServers")}</span>
          <div class="flex flex-col gap-1 bg-surface-base rounded-lg p-2">
            <For each={others()}>
              {(conn) => {
                const key = ServerConnection.key(conn)
                return (
                  <button
                    type="button"
                    class="flex items-center gap-3 w-full px-3 py-2 rounded-md hover:bg-surface-raised-base-hover transition-colors text-left"
                    onClick={() => props.onServerSelected?.(key)}
                  >
                    <span class="text-14-regular text-text-strong truncate">{serverName(conn)}</span>
                  </button>
                )
              }}
            </For>
          </div>
        </div>
      </Show>
    </div>
  )
}

function ServerKey(props: ParentProps) {
  const server = useServer()
  return (
    <Show when={server.key} keyed>
      {props.children}
    </Show>
  )
}

export function AppInterface(props: {
  children?: JSX.Element
  defaultServer: ServerConnection.Key
  canonicalLocalServer?: ServerConnection.Key
  servers?: Array<ServerConnection.Any>
  router?: Component<BaseRouterProps>
  disableHealthCheck?: boolean
}) {
  // The visual new layout lives in the router root so it remains mounted across
  // route changes. Draft and session routes override only their server-bound data
  // providers beneath it.
  const ServerShell = (shellProps: ParentProps) => (
    <SharedProviders>
      {props.children}
      {shellProps.children}
    </SharedProviders>
  )

  return (
    <QueryProvider>
      <ServerProvider
        defaultServer={props.defaultServer}
        canonicalLocalServer={props.canonicalLocalServer}
        servers={props.servers}
      >
        <GlobalProvider>
          <SettingsProvider>
            <ConnectionGate disableHealthCheck={props.disableHealthCheck}>
              <Show when={useSettings().general.newLayoutDesigns().toString()} keyed>
                <Dynamic
                  component={props.router ?? Router}
                  root={(routerProps) => (
                    <TabsProvider>
                      <NotificationProvider>
                        <ServerShell>
                          <BusinessLayout>{routerProps.children}</BusinessLayout>
                        </ServerShell>
                      </NotificationProvider>
                    </TabsProvider>
                  )}
                >
                  <Routes />
                </Dynamic>
              </Show>
            </ConnectionGate>
          </SettingsProvider>
        </GlobalProvider>
      </ServerProvider>
    </QueryProvider>
  )
}

function Routes() {
  const settings = useSettings()

  return (
    <>
      <Route component={LegacyServerLayout}>
        <Show when={!settings.general.newLayoutDesigns()}>{<Route path="/app" component={LegacyHome} />}</Show>
        <Route path="/:dir" component={DirectoryLayout}>
          <Route path="/" component={() => <Navigate href="session" />} />
          <Route path="/session/:id?" component={SessionRoute} />
        </Route>
      </Route>
      <Show when={settings.general.newLayoutDesigns()}>
        <Route path="/app" component={CmccDefaultRoute} />
        <Route path="/expert" component={CmccExpertCenterRoute} />
        <Route path="/mstock" component={MstockRoute} />
        <Route path="/general-deepinsight" component={GeneralDeepInsightRoute} />
        <Route path="/general-deepinsight/session/:id" component={GeneralDeepInsightRoute} />
        <Route path="/general-deepinsight/cases/:caseCode" component={GeneralDeepInsightRoute} />
        <Route path="/expert/:id" component={CmccExpertRoute} />
        <Route path="/knowledge" component={CmccKnowledgeHomeRoute} />
        <Route path="/knowledge/:id/session/:sessionID" component={KnowledgeNotebookRoute} />
        <Route path="/knowledge/:id" component={KnowledgeNotebookRoute} />
        <Route path="/deeplens" component={CmccDeepLensRoute} />
        <Route path="/deeplens/" component={CmccDeepLensRoute} />
        <Route path="/plugins" component={CmccPluginHubRoute} />
        <Route path="/cases" component={CmccCasesRoute} />
        <Route path="/cases/:caseCode" component={CmccCaseDetailRoute} />
        <Route path="/:dir/session/:id" component={LegacyTargetSessionRoute} />
      </Show>
      <Route path={["/mobile", "/mobile/history/:source/:id"]} component={MobileRoute} />
      <Route path="/new-session" component={DraftRoute} />
      <Route path="/server/:serverKey/session/:id" component={TargetSessionRoute} />
    </>
  )
}

function KnowledgeNotebookRoute() {
  const params = useParams<{ id: string; sessionID?: string }>()
  const notebook = createMemo(() => cmccKnowledgeNotebooks().find((item) => item.id === params.id))
  const directory = () => notebook()!.directory
  const sessionID = () => (params.sessionID === "new" ? undefined : (params.sessionID ?? notebook()?.sessionID))

  return (
    <Show when={notebook()} fallback={<Navigate href="/knowledge" />}>
      <TargetServerScopedProviders directory={() => notebook()?.directory}>
        <SDKProvider directory={directory}>
          <DirectoryDataProvider directory={directory} sessionID={sessionID}>
            <SessionProviders>
              <CmccKnowledgeNotebookRoute />
            </SessionProviders>
          </DirectoryDataProvider>
        </SDKProvider>
      </TargetServerScopedProviders>
    </Show>
  )
}

function CmccDefaultRoute() {
  const server = useServer()
  const serverSDK = useServerSDK()
  const dockapi = useDockApi()
  const tabs = useTabs()
  let started = false

  createEffect(() => {
    const directory = dockapi.workspace?.directoryPath
    if (!directory || started || !tabs.ready()) return
    started = true
    const existing = tabs.store.findLast(
      (tab) => tab.type === "draft" && tab.server === server.key && tab.directory === directory &&
        tab.homeTeamPicker && tab.expertID === CMCC_DEFAULT_RESEARCH_EXPERT.id && tab.researchMode === "medium",
    )
    if (existing) {
      tabs.select(existing)
      return
    }
    const artifactDirectory = cmccArtifactWorkspace(directory)
    if (!artifactDirectory) return
    tabs.newDraft({
      server: server.key, directory, artifactDirectory, homeTeamPicker: true,
      expertID: CMCC_DEFAULT_RESEARCH_EXPERT.id,
      agent: CMCC_DEFAULT_RESEARCH_EXPERT.quickAgent ?? CMCC_DEFAULT_RESEARCH_EXPERT.leadAgent,
      researchMode: "medium",
    })
    cmccRememberConversationWorkspace(directory)
    server.projects.touch(directory)
    void cmccEnsureWorkspace(
      artifactDirectory,
      (path) => serverSDK().client.file.createDirectory({ path }, { throwOnError: true }),
      serverSDK().scope,
    ).catch((error) => {
      showToast({
        title: "无法准备会话产物目录",
        description: error instanceof Error ? error.message : String(error),
        variant: "error",
      })
    })
  })

  return <NewSessionLoading team={CMCC_DEFAULT_RESEARCH_EXPERT} />
}

function LegacyTargetSessionRoute() {
  const server = useServer()
  const tabs = useTabs()
  const params = useParams<{ id: string }>()

  return (
    <Show when={tabs.ready()}>
      <Navigate
        href={sessionHref(
          legacySessionServer(
            tabs.store.filter((item) => item.type === "session"),
            params.id,
            server.key,
          ),
          params.id,
        )}
      />
    </Show>
  )
}
