import { Popover } from "@kobalte/core/popover"
import { DropdownMenu } from "@opencode-ai/ui/dropdown-menu"
import { Icon } from "@opencode-ai/ui/icon"
import { For, Show, createMemo, type JSX, type ParentProps } from "solid-js"
import { createStore } from "solid-js/store"
import { useLocal } from "@/context/local"
import { ModelCascadeMenu } from "../model-cascade-menu"
import { modelSelectorCategory } from "../model-selector"
import { ModelSelectorIcon } from "../model-selector-icon"
import "./home-controls.css"

export function HomeActionsPopover(
  props: ParentProps<{
    open: boolean
    menu: boolean
    content: JSX.Element
    ref: (element: HTMLDivElement) => void
  }>,
) {
  // The composer owns dismissal so the skills panel can keep accepting input from the editor.
  return (
    <Popover
      open={props.open}
      modal={false}
      placement={props.menu ? "top" : "top-start"}
      gutter={8}
      overflowPadding={12}
      fitViewport
    >
      <Popover.Anchor class="flex shrink-0">{props.children}</Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          ref={props.ref}
          class="home-actions-popover"
          classList={{ "home-actions-popover-menu": props.menu }}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <Popover.Title class="sr-only">更多操作</Popover.Title>
          {props.content}
        </Popover.Content>
      </Popover.Portal>
    </Popover>
  )
}

export function HomeModelControl(props: {
  model: ReturnType<typeof useLocal>["model"]
  loading: boolean
  style: JSX.CSSProperties
  onOpen: () => void
  onClose: () => void
}) {
  const [state, setState] = createStore({ open: false, focusEditor: false })
  const current = createMemo(() => props.model.current())

  return (
    <DropdownMenu
      modal={false}
      placement="bottom-start"
      gutter={8}
      overflowPadding={12}
      open={state.open}
      onOpenChange={(open) => {
        if (open) {
          props.onOpen()
          setState("focusEditor", false)
        }
        setState("open", open)
      }}
    >
      <DropdownMenu.Trigger
        type="button"
        class="home-model-trigger"
        data-action="prompt-model"
        aria-label="选择模型"
        disabled={props.loading}
        style={props.style}
        title={current()?.name ?? "选择模型"}
      >
        <ModelSelectorIcon
          id={current() ? modelSelectorCategory(current()!).icon : "synthetic"}
          class="size-4 shrink-0"
        />
        <span class="min-w-0 truncate">{current()?.name ?? (props.loading ? "加载中" : "选择模型")}</span>
        <Icon name="chevron-down" class="size-3 shrink-0" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          class="home-model-menu"
          aria-label="选择模型"
          onEscapeKeyDown={() => setState("focusEditor", true)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (state.focusEditor) props.onClose()
          }}
        >
          <ModelCascadeMenu model={props.model} onSelected={() => setState({ focusEditor: true, open: false })} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu>
  )
}

export function HomeAgentControl(props: {
  options: string[]
  current: string
  onSelect: (name: string) => void
  style: JSX.CSSProperties
}) {
  const extras = () => props.options.filter((name) => name !== "build" && name !== "plan")
  return (
    <div class="home-agent-control" role="group" aria-label="执行模式" style={props.style}>
      <For
        each={[
          { id: "build", label: "执行" },
          { id: "plan", label: "计划" },
        ]}
      >
        {(mode) => (
          <button
            type="button"
            disabled={!props.options.includes(mode.id)}
            aria-pressed={props.current === mode.id}
            onClick={() => props.onSelect(mode.id)}
          >
            {mode.label}
          </button>
        )}
      </For>
      <Show when={extras().length}>
        <DropdownMenu modal={false} placement="top-end">
          <DropdownMenu.Trigger
            type="button"
            aria-label="其他 Agent"
            title={extras().includes(props.current) ? props.current : "其他 Agent"}
            aria-pressed={extras().includes(props.current)}
          >
            <Icon name="chevron-down" class="size-3.5" />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content>
              <For each={extras()}>
                {(name) => <DropdownMenu.Item onSelect={() => props.onSelect(name)}>{name}</DropdownMenu.Item>}
              </For>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu>
      </Show>
    </div>
  )
}
