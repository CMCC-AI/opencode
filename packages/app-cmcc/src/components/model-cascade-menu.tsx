import { DropdownMenu } from "@opencode-ai/ui/dropdown-menu"
import { Icon } from "@opencode-ai/ui/icon"
import { Tag } from "@opencode-ai/ui/tag"
import { For, Show, createMemo, createSignal } from "solid-js"
import type { useLocal } from "@/context/local"
import { modelSelectorCategory, modelSelectorGroups, modelSelectorItems, modelSelectorKey } from "./model-selector"
import { ModelSelectorIcon } from "./model-selector-icon"
import "./prompt-input/home-controls.css"

type ModelState = ReturnType<typeof useLocal>["model"]

// Shared cascade-style model picker: search box + category rows with model submenus.
// Used by the home composer (HomeModelControl) and the in-conversation model popover
// (ModelSelectorPopover) so both surfaces present the same design.
export function ModelCascadeMenu(props: { model: ModelState; provider?: string; onSelected: () => void }) {
  // Menu content unmounts on close, so the query resets naturally on every open.
  const [query, setQuery] = createSignal("")
  const current = createMemo(() => props.model.current())
  const groups = createMemo(() =>
    modelSelectorGroups(
      modelSelectorItems({
        items: props.model.list(),
        current: current(),
        visible: (item) => props.model.visible(item),
        provider: props.provider,
      }).filter((item) =>
        `${modelSelectorCategory(item).name} ${item.provider.name} ${item.name} ${item.id}`
          .toLocaleLowerCase()
          .includes(query().trim().toLocaleLowerCase()),
      ),
    ),
  )
  const currentKey = () => {
    const model = current()
    return model ? modelSelectorKey(model) : ""
  }

  return (
    <>
      <div class="home-model-search">
        <Icon name="magnifying-glass" class="size-4 shrink-0" />
        <input
          type="search"
          aria-label="搜索模型"
          placeholder="搜索模型"
          value={query()}
          onInput={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") event.stopPropagation()
          }}
        />
      </div>
      <div class="home-model-providers">
        <For each={groups()}>
          {(group) => (
            <DropdownMenu.Sub gutter={6} overflowPadding={12} overlap>
              <DropdownMenu.SubTrigger
                class="home-model-provider"
                data-current={
                  group.models.some((model) => modelSelectorKey(model) === currentKey()) ? "" : undefined
                }
              >
                <ModelSelectorIcon id={group.icon} class="size-[18px] shrink-0" />
                <span class="min-w-0 flex-1 truncate">{group.name}</span>
                <Icon name="chevron-right" class="size-3.5 shrink-0" />
              </DropdownMenu.SubTrigger>
              <DropdownMenu.Portal>
                <DropdownMenu.SubContent class="home-model-submenu" aria-label={`${group.name}模型`}>
                  <DropdownMenu.RadioGroup
                    value={currentKey()}
                    onChange={(key) => {
                      const selected = group.models.find((model) => modelSelectorKey(model) === key)
                      if (!selected) return
                      props.model.set({ providerID: selected.provider.id, modelID: selected.id }, { recent: true })
                      props.onSelected()
                    }}
                  >
                    <For each={group.models.toSorted((a, b) => a.name.localeCompare(b.name))}>
                      {(model) => (
                        <DropdownMenu.RadioItem value={modelSelectorKey(model)} class="home-model-option">
                          <DropdownMenu.ItemLabel class="min-w-0 flex-1 break-words">
                            {model.name}
                            <Show when={group.models.some((item) => item !== model && item.name === model.name)}>
                              <span class="block text-[11px] text-v2-text-text-muted">
                                {model.provider.name || model.provider.id}
                              </span>
                            </Show>
                          </DropdownMenu.ItemLabel>
                          <Show when={model.latest}>
                            <Tag>最新</Tag>
                          </Show>
                          <DropdownMenu.ItemIndicator>
                            <Icon name="check" class="size-4 shrink-0" />
                          </DropdownMenu.ItemIndicator>
                        </DropdownMenu.RadioItem>
                      )}
                    </For>
                  </DropdownMenu.RadioGroup>
                </DropdownMenu.SubContent>
              </DropdownMenu.Portal>
            </DropdownMenu.Sub>
          )}
        </For>
        <Show when={!groups().length}>
          <p class="home-model-empty">暂无可选模型</p>
        </Show>
      </div>
    </>
  )
}
