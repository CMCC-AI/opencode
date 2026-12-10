import { onCleanup, onMount } from "solid-js"
import { createStore } from "solid-js/store"

export function WorkspaceResizeHandle() {
  let handle!: HTMLDivElement
  let drag: { pointer: number; x: number; width: number } | undefined
  const [size, setSize] = createStore({ min: 0, max: 0, width: 0, dragging: false })
  const panel = () => handle.parentElement

  const measure = () => {
    const element = panel()
    const available = element?.parentElement?.clientWidth ?? 0
    const min = Math.min(320, available * 0.4)
    const max = Math.max(min, Math.min(available * 0.7, available - min - 20))
    const width = element?.getBoundingClientRect().width ?? 0
    setSize({ min, max, width })
    return { min, max, width }
  }

  const resize = (width: number) => {
    if (size.max <= size.min) return
    panel()?.style.setProperty("--workspace-panel-width", `${Math.min(size.max, Math.max(size.min, width))}px`)
  }

  onMount(() => {
    measure()
    const observer = new ResizeObserver(measure)
    const element = panel()
    if (element) observer.observe(element)
    if (element?.parentElement) observer.observe(element.parentElement)
    onCleanup(() => observer.disconnect())
  })

  return (
    <div
      ref={handle}
      role="separator"
      aria-label="调整工作区宽度"
      aria-orientation="vertical"
      aria-valuemin={Math.round(size.min)}
      aria-valuemax={Math.round(size.max)}
      aria-valuenow={Math.round(size.width)}
      aria-valuetext={`工作区宽度 ${Math.round(size.width)} 像素`}
      tabIndex={0}
      data-workspace-resizer
      data-prevent-autofocus
      data-dragging={size.dragging ? "" : undefined}
      onPointerDown={(event) => {
        if (event.button !== 0 || drag) return
        event.preventDefault()
        drag = { pointer: event.pointerId, x: event.clientX, width: measure().width }
        setSize("dragging", true)
        handle.focus({ preventScroll: true })
        handle.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (drag?.pointer !== event.pointerId) return
        resize(drag.width + drag.x - event.clientX)
      }}
      onLostPointerCapture={(event) => {
        if (drag?.pointer !== event.pointerId) return
        drag = undefined
        setSize("dragging", false)
      }}
      onKeyDown={(event) => {
        const { min, max, width } = measure()
        const step = event.shiftKey ? 40 : 16
        const targets: Partial<Record<string, number>> = {
          ArrowLeft: width + step,
          ArrowRight: width - step,
          Home: min,
          End: max,
        }
        const target = targets[event.key]
        if (target === undefined) return
        event.preventDefault()
        event.stopPropagation()
        resize(target)
      }}
    />
  )
}
