import { createEffect, onCleanup, type Accessor } from "solid-js"
import { resolveArtifactPath } from "./artifact-preview"

function markdownArtifactElement(target: EventTarget | null) {
  if (!(target instanceof Element)) return undefined
  const element = target.closest<HTMLElement>("a") ?? target.closest<HTMLElement>("code")
  if (!element?.closest('[data-component="markdown"]')) return undefined
  return element
}

function markdownArtifactCandidate(element: HTMLElement) {
  if (element instanceof HTMLAnchorElement) return element.getAttribute("href") ?? element.textContent ?? ""
  return element.textContent ?? ""
}

export function bindMarkdownArtifacts(
  artifactPaths: Accessor<string[]>,
  openArtifact: (path: string) => void,
  scope?: () => HTMLElement | undefined,
) {
  const activateMarkdownArtifact = (target: EventTarget | null) => {
    const element = markdownArtifactElement(target)
    if (!element || (scope && !scope()?.contains(element))) return false
    const path = resolveArtifactPath(markdownArtifactCandidate(element), artifactPaths())
    if (!path) return false
    openArtifact(path)
    return true
  }

  createEffect(() => {
    const paths = artifactPaths()
    queueMicrotask(() => {
      const root = scope ? scope() : document
      root?.querySelectorAll<HTMLElement>('[data-component="markdown"] :is(a, code)').forEach((element) => {
        const path = resolveArtifactPath(markdownArtifactCandidate(element), paths)
        if (!path) {
          delete element.dataset.cmccArtifactPath
          if (element.dataset.cmccArtifactInteractive === "true") {
            delete element.dataset.cmccArtifactInteractive
            element.removeAttribute("role")
            element.removeAttribute("tabindex")
            element.removeAttribute("title")
          }
          return
        }

        element.dataset.cmccArtifactPath = path
        element.title = "在右侧预览"
        if (element instanceof HTMLAnchorElement) return
        element.dataset.cmccArtifactInteractive = "true"
        element.setAttribute("role", "button")
        element.tabIndex = 0
      })
    })
  })

  createEffect(() => {
    const click = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      if (!activateMarkdownArtifact(event.target)) return
      event.preventDefault()
      event.stopPropagation()
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return
      if (!activateMarkdownArtifact(event.target)) return
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener("click", click, true)
    window.addEventListener("keydown", keydown, true)
    onCleanup(() => {
      window.removeEventListener("click", click, true)
      window.removeEventListener("keydown", keydown, true)
    })
  })
}
