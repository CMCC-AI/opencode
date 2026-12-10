import { ProviderIcon } from "@opencode-ai/ui/provider-icon"
import { Match, Switch } from "solid-js"

export function ModelSelectorIcon(props: { id: string; class: string }) {
  return (
    <Switch fallback={<ProviderIcon id={props.id} class={props.class} />}>
      <Match when={props.id === "jiutian"}>
        <img src={`${import.meta.env.BASE_URL}product-intro/assets/jiutian-logo.png`} alt="" class={props.class} />
      </Match>
      <Match when={props.id === "brand"}>
        <img src={`${import.meta.env.BASE_URL}brand/logo.svg`} alt="" class={props.class} />
      </Match>
    </Switch>
  )
}
