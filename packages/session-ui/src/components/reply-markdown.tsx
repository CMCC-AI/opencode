import { createEffect, createSignal, onCleanup } from "solid-js"
import { Markdown } from "./markdown"

const intervalMs = 32
const immediate = 4

export function ReplyMarkdown(props: { text: string; cacheKey: string; streaming: boolean; interrupted?: boolean }) {
  let key = props.cacheKey
  let live = props.streaming
  let target = props.text
  let shown = live ? "" : target
  const [visible, setVisible] = createSignal(shown)
  let timer: ReturnType<typeof setTimeout> | undefined
  let stride = 0
  let motion: MediaQueryList | undefined

  const publish = (text: string) => {
    shown = text
    setVisible(text)
  }
  const clear = () => {
    clearTimeout(timer)
    timer = undefined
    stride = 0
  }
  const skip = () => document.hidden || (motion ??= window.matchMedia("(prefers-reduced-motion: reduce)")).matches
  const advance = (count: number) => {
    let end = Math.min(shown.length + count, target.length)
    const last = target.charCodeAt(end - 1)
    if (last >= 0xd800 && last <= 0xdbff && end < target.length) end++
    publish(target.slice(0, end))
    if (end === target.length) clear()
    else timer = setTimeout(() => advance(skip() ? target.length : stride), intervalMs)
  }

  createEffect(() => {
    const wasLive = live
    live = props.streaming
    target = props.text
    if (key !== props.cacheKey) {
      key = props.cacheKey
      clear()
      publish(live ? "" : target)
    }
    if ((!live && !wasLive && timer === undefined) || props.interrupted || !target.startsWith(shown) || skip()) {
      clear()
      publish(target)
      return
    }
    const remaining = target.length - shown.length
    if (!remaining) return
    // Drain a burst within 24 ticks; a completed reply only needs a short tail.
    const ticks = live ? Math.min(24, Math.max(1, Math.ceil(remaining / 8))) : 4
    stride = Math.max(stride, Math.ceil(remaining / ticks))
    if (timer === undefined) advance(immediate)
  })
  onCleanup(clear)

  return <Markdown text={visible()} cacheKey={props.cacheKey} streaming={props.streaming || visible() !== props.text} />
}
