import { For, createMemo, createSignal, onCleanup, onMount } from "solid-js"
import { Dynamic } from "solid-js/web"
import { AgentAvatar } from "../deeptrading/deeptrading-session-view"
import type { AgentDisplayMember, AgentNodeStatus } from "./model"

type Node = AgentDisplayMember & { status?: AgentNodeStatus }
type Edge = readonly [source: string, target: string]
type Path = { edge: Edge; d: string }

export type LayeredDagDefinition = {
  label: string
  levels: readonly (readonly string[])[]
  edges: readonly Edge[]
  avatar: (id: string) => string | undefined
  isEdgeActive: (source: AgentNodeStatus | undefined, target: AgentNodeStatus | undefined) => boolean
  nodeSize: string
  minHeight: number
  scrollable?: boolean
  horizontalEdges?: boolean
}

const VIEWBOX_WIDTH = 1000
const VIEWBOX_HEIGHT = 600

export function LayeredAgentDag(props: {
  definition: LayeredDagDefinition
  nodes: readonly Node[]
  selectedAgentId?: string
  onSelect?: (id: string) => void
}) {
  let container!: HTMLDivElement
  const elements = new Map<string, HTMLElement>()
  const nodes = createMemo(() => new Map(props.nodes.map((node) => [node.id, node])))
  const definition = () => props.definition
  const [paths, setPaths] = createSignal<Path[]>([])
  const activePaths = createMemo(() => {
    if (!props.onSelect) return paths()
    return paths().filter(({ edge: [source, target] }) =>
      definition().isEdgeActive(nodes().get(source)?.status, nodes().get(target)?.status),
    )
  })

  onMount(() => {
    let disposed = false
    const update = () => {
      const bounds = container.getBoundingClientRect()
      if (bounds.width === 0 || bounds.height === 0) return
      setPaths(definition().edges.flatMap((edge) => {
        const source = elements.get(edge[0])?.getBoundingClientRect()
        const target = elements.get(edge[1])?.getBoundingClientRect()
        return source && target ? [{ edge, d: edgePath(source, target, bounds, definition().horizontalEdges) }] : []
      }))
    }
    const schedule = () => queueMicrotask(() => !disposed && update())
    schedule()
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(schedule)
    observer?.observe(container)
    for (const node of elements.values()) observer?.observe(node)
    onCleanup(() => {
      disposed = true
      observer?.disconnect()
    })
  })

  return (
    <section
      aria-label={definition().label}
      data-layered-agent-dag
      class="min-h-0 bg-white px-3 py-1"
      classList={{
        "deeptrading-scrollbar overflow-y-auto": definition().scrollable || !props.onSelect,
        "overflow-hidden": !definition().scrollable && !!props.onSelect,
      }}
    >
      <div
        ref={container}
        class="relative mx-auto h-full w-full"
        classList={{
          "max-w-[900px]": definition().horizontalEdges,
          "max-w-[860px]": !definition().horizontalEdges,
          "min-h-[432px]": definition().scrollable,
        }}
        style={{ "min-height": props.onSelect ? undefined : `${definition().minHeight}px` }}
      >
        <svg
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 z-0 size-full"
          viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
          preserveAspectRatio="none"
        >
          <g fill="none" stroke="#c5ccd8" stroke-width="1.2" stroke-dasharray="5 4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke">
            <For each={paths()}>{(path) => <path d={path.d} />}</For>
          </g>
          <g fill="none" stroke="#4f7df3" stroke-width="1.5" stroke-dasharray="5 4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke">
            <For each={activePaths()}>{(path) => <path d={path.d} />}</For>
          </g>
        </svg>
        <div
          class="relative z-10 grid h-full min-h-0"
          style={{ "grid-template-rows": `repeat(${definition().levels.length}, minmax(0, 1fr))` }}
        >
          <For each={definition().levels}>
            {(level) => (
              <div
                class="grid min-h-0 items-center gap-2"
                style={{ "grid-template-columns": `repeat(${level.length}, minmax(0, 1fr))` }}
              >
                <For each={level}>
                  {(id) => {
                    const node = () => nodes().get(id)
                    const upstream = () => definition().edges.filter((edge) => edge[1] === id).length
                    return (
                      <Dynamic
                        component={props.onSelect ? "button" : "div"}
                        type={props.onSelect ? "button" : undefined}
                        data-dag-node={id}
                        data-status={props.onSelect ? node()?.status ?? "waiting" : undefined}
                        data-selected={props.selectedAgentId === id ? "" : undefined}
                        class={`relative mx-auto flex w-full min-w-0 items-center gap-1.5 rounded-full border bg-white px-1 text-left shadow-[0_2px_8px_rgba(45,68,112,0.06)] ${definition().nodeSize}`}
                        classList={{
                          "border-[#2865fc]": !props.onSelect,
                          "border-[#cfdaee] transition hover:border-[#8fa9df] hover:shadow-[0_4px_12px_rgba(45,68,112,0.10)] data-[selected]:border-[#6687d6] data-[selected]:bg-[#f1f5ff] data-[selected]:shadow-[0_0_0_2px_rgba(82,113,183,0.12)] data-[status=completed]:border-[#a9d8c2] data-[status=failed]:border-[#e6aaaa] data-[status=running]:border-[#91abe2]": !!props.onSelect,
                        }}
                        title={`${node()?.profession ?? id} · ${node()?.name ?? id}${upstream() ? ` · ${upstream()} 个上游节点` : ""}`}
                        ref={(element: HTMLElement) => { elements.set(id, element) }}
                        onClick={props.onSelect ? () => props.onSelect?.(id) : undefined}
                      >
                        <AgentAvatar src={definition().avatar(id)} name={node()?.name ?? "?"} size="compact" />
                        <span class="min-w-0 flex-1">
                          <strong class="block truncate text-[10px] font-semibold leading-4 text-[#303746]">
                            {node()?.profession ?? (props.onSelect ? "等待会话" : id)}
                          </strong>
                          <small class="block truncate text-[9px] leading-3 text-[#8992a3]">{node()?.name ?? id}</small>
                        </span>
                      </Dynamic>
                    )
                  }}
                </For>
              </div>
            )}
          </For>
        </div>
      </div>
    </section>
  )
}

function edgePath(source: DOMRect, target: DOMRect, bounds: DOMRect, horizontalEdges?: boolean) {
  const fromCenterY = source.top + source.height / 2
  const toCenterY = target.top + target.height / 2
  const x = (value: number) => (value - bounds.left) / bounds.width * VIEWBOX_WIDTH
  const y = (value: number) => (value - bounds.top) / bounds.height * VIEWBOX_HEIGHT
  if (horizontalEdges && Math.abs(fromCenterY - toCenterY) < Math.max(source.height, target.height)) {
    const forward = target.left > source.left
    return `M ${x(forward ? source.right : source.left)} ${y(fromCenterY)} H ${x(forward ? target.left : target.right)}`
  }

  const fromX = x(source.left + source.width / 2)
  const fromY = y(source.bottom)
  const toX = x(target.left + target.width / 2)
  const toY = y(target.top)
  if (fromX === toX) return `M ${fromX} ${fromY} V ${toY}`
  const midY = (fromY + toY) / 2
  const direction = toX > fromX ? 1 : -1
  const radius = Math.min(10, Math.abs(toX - fromX) / 2, Math.abs(toY - fromY) / 4)
  return [
    `M ${fromX} ${fromY}`,
    `V ${midY - radius}`,
    `Q ${fromX} ${midY} ${fromX + direction * radius} ${midY}`,
    `H ${toX - direction * radius}`,
    `Q ${toX} ${midY} ${toX} ${midY + radius}`,
    `V ${toY}`,
  ].join(" ")
}
