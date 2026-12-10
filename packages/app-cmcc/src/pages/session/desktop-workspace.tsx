import { Icon } from "@opencode-ai/ui/icon"
import { For, Show, createContext, useContext, type JSX } from "solid-js"
import { createStore } from "solid-js/store"
import workspaceIcons from "@/assets/workbench/workspace-icons.svg?url"
import { WorkspaceResizeHandle } from "./workspace-resize-handle"
import "./desktop-workspace.css"

export type WorkspaceTab<Id extends string> = { id: Id; label: string; count?: number }
export const expertWorkspaceTabs = [
  { id: "team", label: "分析团队" },
  { id: "files", label: "文件" },
  { id: "text", label: "文字报告" },
  { id: "visual", label: "可视化报告" },
] as const
export type ExpertWorkspaceTab = (typeof expertWorkspaceTabs)[number]["id"]

const svgIcons = new Set(["team", "files", "text", "visual", "artifacts"])
const classicIcons = { plan: "checklist", process: "checklist", browser: "layout-right", review: "review" } as const

function WorkspaceIcon(props: { id: string }) {
  const name = () => classicIcons[props.id as keyof typeof classicIcons]
  return (
    <Show
      when={svgIcons.has(props.id) || props.id === "collapse"}
      fallback={<Show when={name()}>{(icon) => <Icon name={icon()} size="small" class="session-workspace-icon" />}</Show>}
    >
      <svg viewBox="0 0 16 16" class="session-workspace-icon" aria-hidden="true">
        <use href={`${workspaceIcons}#${props.id === "artifacts" ? "files" : props.id}`} />
      </svg>
    </Show>
  )
}

export function WorkspaceNavigation<Id extends string>(props: {
  label: string
  tabs: readonly WorkspaceTab<Id>[]
  active: Id
  select: (tab: Id) => void
  expanded: boolean
  setExpanded: (value: boolean) => void
  actionsRef?: (element: HTMLDivElement) => void
}) {
  let nav!: HTMLElement
  const isSelected = (id: Id) => props.expanded && props.active === id
  return (
    <nav ref={nav} data-workspace-navigation data-prevent-autofocus aria-label={props.label}>
      <Show when={!props.expanded}>
        <div data-workspace-label>工作区</div>
      </Show>
      <div data-workspace-tabs>
        <For each={props.tabs}>
          {(tab) => (
            <button
              type="button"
              data-workspace-tab={tab.id}
              data-selected={isSelected(tab.id) ? "" : undefined}
              aria-pressed={isSelected(tab.id)}
              onClick={() => {
                props.select(tab.id)
                props.setExpanded(true)
              }}
            >
              <WorkspaceIcon id={tab.id} />
              <span>{tab.label}</span>
              <Show when={props.expanded && tab.count !== undefined}>
                <small>{tab.count}</small>
              </Show>
            </button>
          )}
        </For>
      </div>
      <Show when={props.actionsRef}>
        {(mount) => <div data-workspace-actions ref={mount()} />}
      </Show>
      <Show when={props.expanded}>
        <button
          type="button"
          data-workspace-collapse
          aria-label="收起工作区"
          title="收起工作区"
          onClick={() => {
            const selected = nav.querySelector<HTMLButtonElement>("[data-workspace-tab][data-selected]")
            props.setExpanded(false)
            selected?.focus()
          }}
        >
          <WorkspaceIcon id="collapse" />
        </button>
      </Show>
    </nav>
  )
}

const DesktopExpertWorkspaceContext = createContext<{
  expanded: () => boolean
  visited: () => boolean
  setExpanded: (value: boolean) => void
  conversation: () => HTMLElement | undefined
}>()

export function useDesktopExpertWorkspace() {
  return useContext(DesktopExpertWorkspaceContext)
}

export function DesktopExpertWorkspace(props: { left: JSX.Element; right: JSX.Element; label?: string }) {
  const [state, setState] = createStore({ expanded: false, visited: false })
  const setExpanded = (expanded: boolean) => setState({ expanded, visited: state.visited || expanded })
  let conversation: HTMLElement | undefined
  return (
    <DesktopExpertWorkspaceContext.Provider
      value={{
        expanded: () => state.expanded,
        visited: () => state.visited,
        setExpanded,
        conversation: () => conversation,
      }}
    >
      <div data-desktop-expert-workspace class="relative flex size-full min-h-0 min-w-0">
        <section ref={conversation} data-expert-workspace-conversation class="flex min-h-0 min-w-0 flex-1 flex-col">
          {props.left}
        </section>
        <aside data-session-workspace="expert" data-collapsed={state.expanded ? undefined : ""} aria-label={props.label ?? "专家工作区"}>
          <Show when={state.expanded}><WorkspaceResizeHandle /></Show>
          {props.right}
        </aside>
      </div>
    </DesktopExpertWorkspaceContext.Provider>
  )
}

export function ExpertResultsNavigation(props: {
  label: string
  active: ExpertWorkspaceTab
  select: (tab: ExpertWorkspaceTab) => void
}) {
  const workspace = useDesktopExpertWorkspace()
  if (workspace) {
    return (
      <WorkspaceNavigation
        {...props}
        tabs={expertWorkspaceTabs}
        expanded={workspace.expanded()}
        setExpanded={workspace.setExpanded}
      />
    )
  }
  return (
    <nav class="flex h-12 shrink-0 items-end gap-1 border-b border-[#dfe3ea] bg-white px-3" aria-label={props.label}>
      <For each={expertWorkspaceTabs}>
        {(tab) => (
          <button
            type="button"
            data-selected={props.active === tab.id ? "" : undefined}
            class="relative h-11 min-w-0 flex-1 px-1 text-[12px] leading-4 text-[#7b8392] hover:text-[#384050] data-[selected]:font-medium data-[selected]:text-[#345897] after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-transparent data-[selected]:after:bg-[#5271b7]"
            onClick={() => props.select(tab.id)}
          >
            <span class="block truncate">{tab.label}</span>
          </button>
        )}
      </For>
    </nav>
  )
}

export function ExpertResultsContent(props: { children: JSX.Element }) {
  const workspace = useDesktopExpertWorkspace()
  return <Show when={!workspace || workspace.visited()}>{props.children}</Show>
}
