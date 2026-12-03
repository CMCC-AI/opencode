import { ProviderIcon } from "@opencode-ai/ui/provider-icon"
import { Show } from "solid-js"

export function ModelSelectorIcon(props: { id: string; class: string }) {
  return (
    <Show when={props.id === "jiutian"} fallback={<ProviderIcon id={props.id} class={props.class} />}>
      <img src={`${import.meta.env.BASE_URL}product-intro/assets/jiutian-logo.png`} alt="" class={props.class} />
    </Show>
  )
}
