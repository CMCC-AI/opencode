import { expect, test } from "@playwright/test"
import { CMCC_KNOWLEDGE_STORAGE_KEY, cmccKnowledgeRoot } from "../../src/utils/cmcc-knowledge"
import { homeDirectory, setupHomePage } from "./home-fixture"

test.use({ locale: "zh-CN" })

for (const cached of [false, true]) {
  test(`graph fits all nodes, highlights hovered links and resets layout on entry (cached=${cached})`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await setupHomePage(page, { models: true })
    // Track painted curves and labels so the hover test exercises the real canvas.
    await page.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype
      const clear = proto.clearRect
      const move = proto.moveTo
      const curve = proto.quadraticCurveTo
      const fill = proto.fillText
      const starts = new WeakMap<CanvasRenderingContext2D, { x: number; y: number }>()
      const graph = (ctx: CanvasRenderingContext2D) => ctx.canvas.closest('[data-testid="knowledge-graph-canvas"]')
      proto.clearRect = function (x, y, w, h) {
        clear.call(this, x, y, w, h)
        if (!graph(this)) return
        this.canvas.dataset.curves = "[]"
        this.canvas.dataset.references = "[]"
      }
      proto.moveTo = function (x, y) {
        starts.set(this, { x, y })
        move.call(this, x, y)
      }
      proto.quadraticCurveTo = function (cx, cy, x, y) {
        const start = starts.get(this)
        if (start && graph(this)) {
          const t = this.getTransform()
          const point = t.transformPoint({ x: (start.x + 2 * cx + x) / 4, y: (start.y + 2 * cy + y) / 4 })
          const { canvas } = this
          canvas.dataset.curves = JSON.stringify([...JSON.parse(canvas.dataset.curves ?? "[]"), {
            x: point.x * canvas.clientWidth / canvas.width, y: point.y * canvas.clientHeight / canvas.height,
          }])
        }
        curve.call(this, cx, cy, x, y)
      }
      proto.fillText = function (text, x, y, maxWidth) {
        fill.call(this, text, x, y, maxWidth)
        if (text !== "引用" || !graph(this)) return
        const point = this.getTransform().transformPoint({ x, y })
        const { canvas } = this
        canvas.dataset.references = JSON.stringify([...JSON.parse(canvas.dataset.references ?? "[]"), [point.x, point.y]])
      }
    })
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))
    const notebook = {
      id: "graph-size-test",
      name: "图谱节点大小测试",
      emoji: "",
      description: "测试数据",
      directory: `${cmccKnowledgeRoot("C:/OpenCode")}/graph-size-test`,
      createdAt: 1,
      updatedAt: 1,
      lastOpenedAt: 1,
    }
    await page.addInitScript(
      ({ key, notebook, cached }) => {
        if (window !== window.top) return
        localStorage.setItem("settings.v3", JSON.stringify({ general: { newLayoutDesigns: true } }))
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify([notebook]))
        const graphKey = "opencode.global.dat:knowledge-graph"
        if (cached && !localStorage.getItem(graphKey))
          localStorage.setItem(graphKey, JSON.stringify({ nodeScale: 1.6, linkDistance: 95, repulsion: 250 }))
      },
      { key: CMCC_KNOWLEDGE_STORAGE_KEY, notebook, cached },
    )
    await page.route("**/file?*", (route) => {
      const directory = new URL(route.request().url()).searchParams.get("directory")
        ?? decodeURIComponent(route.request().headers()["x-opencode-directory"] ?? "")
      return route.fulfill({
        json: directory === cmccKnowledgeRoot("C:/OpenCode")
          ? [{ name: "graph-size-test", path: "graph-size-test", absolute: notebook.directory, type: "directory" }]
          : [],
      })
    })
    await page.route("**/path?*", (route) => {
      const directory = new URL(route.request().url()).searchParams.get("directory")
        ?? (decodeURIComponent(route.request().headers()["x-opencode-directory"] ?? "") || homeDirectory)
      return route.fulfill({ json: { home: "C:/OpenCode", directory, worktree: directory, state: directory, config: directory } })
    })
    const session = {
      id: "ses_graph_size_test",
      slug: "graph-size-test",
      projectID: "graph-size-test",
      directory: notebook.directory,
      title: "图谱参数测试对话",
      version: "v2",
      time: { created: 1, updated: 1 },
      metadata: { cmccKnowledgeNotebookID: notebook.id, cmccKnowledgeKind: "chat" },
    }
    await page.route(/\/session(?:\?.*)?$/, (route) => route.fulfill({ json: [session] }))
    await page.route(/\/session\/ses_graph_size_test(?:\?.*)?$/, (route) =>
      route.request().isNavigationRequest() ? route.fallback() : route.fulfill({ json: session }),
    )
    const labels = cached ? Array.from({ length: 13 }, (_, i) => `知识页 ${i + 1}`) : ["研究主题", "研究方法", "研究结论"]
    const links = cached
      ? [...Array.from({ length: 11 }, (_, i) => [0, i + 1]), ...[0, 3, 4, 5, 6].map((i) => [1, i])]
      : [[0, 1], [1, 2], [2, 0]]
    let documentReads = 0
    await page.route("**/file/content?*", (route) => {
      if (!new URL(route.request().url()).searchParams.get("path")?.startsWith("02_LLM_Wiki/page-")) return route.fallback()
      documentReads++
      return route.fulfill({ json: { type: "text", content: "知识页正文" } })
    })
    await page.route("**/file/knowledge-graph?*", (route) => route.fulfill({
      json: {
        nodes: labels.map((label, index) => ({
          id: `02_LLM_Wiki/page-${index}.md`,
          path: `02_LLM_Wiki/page-${index}.md`,
          label,
          degree: links.filter((edge) => edge.includes(index)).length,
          inDegree: links.filter(([, to]) => to === index).length,
          outDegree: links.filter(([from]) => from === index).length,
          x: 0,
          y: 0,
        })),
        edges: links.map(([from, to], index) => ({
          id: `edge-${index}`,
          source: `02_LLM_Wiki/page-${from}.md`,
          target: `02_LLM_Wiki/page-${to}.md`,
        })),
      },
    }))
    await page.goto("/app")
    await expect(page.locator('[data-component="prompt-input"][contenteditable="true"]')).toBeVisible()
    await page.getByRole("button", { name: "AI Wiki", exact: true }).click()
    await expect(page.getByRole("heading", { name: "DeepInsight Wiki", exact: true })).toBeVisible()
    await page.getByText(notebook.name, { exact: true }).click()
    const canvas = page.getByTestId("knowledge-graph-canvas").locator("canvas")
    await expect(canvas).toBeVisible()
    await page.getByRole("button", { name: "图谱参数", exact: true }).click()
    const size = page.getByRole("slider", { name: /节点大小/ })
    const distance = page.getByRole("slider", { name: /连线距离/ })
    const repulsion = page.getByRole("slider", { name: /节点斥力/ })
    await expect(size).toHaveValue("0.65")
    await expect(size).toHaveAttribute("min", "0.65")
    await expect(distance).toHaveValue("180")
    await expect(repulsion).toHaveValue("800")
    const nodeCenters = (rgb = [97, 163, 145]) => canvas.evaluate((canvas: HTMLCanvasElement, rgb) => {
      const { width, height } = canvas
      const pixels = canvas.getContext("2d")!.getImageData(0, 0, width, height).data
      const blobs: { x: number; y: number; sx: number; sy: number; count: number }[] = []
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] !== rgb[0] || pixels[i + 1] !== rgb[1] || pixels[i + 2] !== rgb[2] || pixels[i + 3] !== 255) continue
        const x = (i / 4) % width, y = Math.floor(i / 4 / width)
        const blob = blobs.find((p) => Math.hypot(p.x - x, p.y - y) < 32)
        if (blob) {
          blob.sx += x
          blob.sy += y
          blob.count++
        } else blobs.push({ x, y, sx: x, sy: y, count: 1 })
      }
      return blobs.map(({ sx, sy, count }) => ({ x: Math.round(sx / count), y: Math.round(sy / count) }))
    }, rgb)
    await expect(page.getByRole("button", { name: "重新运行力导向布局" })).toBeVisible()
    await expect.poll(async () => (await nodeCenters()).length).toBe(cached ? 4 : 3)
    if (cached) {
      for (const [rgb, expected] of [
        [[146, 161, 180], 7], [[116, 143, 194], 1], [[196, 153, 89], 1],
      ] as const) await expect.poll(async () => (await nodeCenters([...rgb])).length).toBe(expected)
    }
    await page.screenshot({ path: info.outputPath("graph-default.png") })

    if (!cached) {
      await page.getByRole("button", { name: "图谱参数", exact: true }).click()
      const original = await nodeCenters()
      const references = async (): Promise<[number, number][]> =>
        JSON.parse((await canvas.getAttribute("data-references")) ?? "[]")
      await expect.poll(references).toEqual([])
      const curves: { x: number; y: number }[] = JSON.parse((await canvas.getAttribute("data-curves"))!)
      const first = curves[0]
      const second = curves.find((point) => Math.hypot(point.x - first.x, point.y - first.y) > 20)!
      await canvas.hover({ position: first })
      await expect.poll(references).toHaveLength(1)
      await expect.poll(async () => (await nodeCenters()).length).toBe(2)
      await page.screenshot({ path: info.outputPath("graph-focused.png") })
      const firstLabel = await references()
      await canvas.hover({ position: second })
      await expect.poll(async () => {
        const labels = await references()
        return labels.length === 1 && Math.hypot(labels[0][0] - firstLabel[0][0], labels[0][1] - firstLabel[0][1]) > 20
      }).toBe(true)
      await expect.poll(async () => (await nodeCenters()).length).toBe(2)
      await canvas.hover({ position: { x: 3, y: 3 } })
      await expect.poll(references).toEqual([])
      await expect.poll(nodeCenters).toEqual(original)
      await canvas.click({ position: first })
      await expect.poll(references).toHaveLength(1)
      await page.getByRole("button", { name: "适配全部节点" }).hover()
      await expect.poll(references).toEqual([])
      await expect.poll(nodeCenters).toEqual(original)
      expect(documentReads).toBe(0)
      const scale = await canvas.evaluate((el: HTMLCanvasElement) => el.clientWidth / el.width)
      await canvas.click({ position: { x: original[0].x * scale, y: original[0].y * scale } })
      await expect.poll(() => documentReads).toBe(1)
      await page.getByRole("button", { name: "图谱参数", exact: true }).click()
    }

    await size.focus()
    await page.keyboard.press("End")
    await expect(size).toHaveValue("1.6")
    await distance.focus()
    await page.keyboard.press("ArrowLeft")
    await repulsion.focus()
    await page.keyboard.press("ArrowLeft")
    await expect(distance).toHaveValue("175")
    await expect(repulsion).toHaveValue("790")
    await page.getByRole("button", { name: "图谱参数", exact: true }).click()
    await page.getByRole("button", { name: "图谱参数", exact: true }).click()
    await expect(size).toHaveValue("1.6")

    await page.reload()
    await expect(canvas).toBeVisible()
    await page.getByRole("button", { name: "图谱参数", exact: true }).click()
    await expect(size).toHaveValue("0.65")
    await expect(distance).toHaveValue("180")
    await expect(repulsion).toHaveValue("800")
    await size.focus()
    await page.keyboard.press("End")
    await expect(size).toHaveValue("1.6")
    await page.getByRole("button", { name: "AI Wiki", exact: true }).click()
    await expect(page.getByRole("heading", { name: "DeepInsight Wiki", exact: true })).toBeVisible()
    await page.getByText(notebook.name, { exact: true }).click()
    await expect(canvas).toBeVisible()
    await page.getByRole("button", { name: "图谱参数", exact: true }).click()
    await expect(size).toHaveValue("0.65")
    await expect(distance).toHaveValue("180")
    await expect(repulsion).toHaveValue("800")
    expect(errors).toEqual([])
  })
}
