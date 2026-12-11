import { expect, test, type Page } from "@playwright/test"
import JSZip from "jszip"
import { readFile } from "node:fs/promises"
import type { DockApiCaseSnapshot } from "../../src/context/dockapi"
import { mockOpenCodeServer } from "../utils/mock-server"
import { expectTeamPanelResize, expectTeamStatIcons, expectTeamSurfaceColors } from "../utils/workbench-surfaces"
import { expectWorkspaceDrag } from "../utils/workspace-resize"
import { fixture } from "../smoke/session-timeline.fixture"
import { htmlReportFixture, htmlReportPreview, serveReportRuntime } from "../startup/html-report.fixture"

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL, video: "off" })

const cases = [
  {
    type: "deepinspect",
    lead: "deepinspect/deepinspect-team-lead",
    member: "deepinspect/report-writer",
    category: "inspection",
    experts: 13,
  },
  {
    type: "zhengqi-visit-intel",
    lead: "zhengqi-visit-intel/zhengqi-visit-intel-team-lead",
    member: "zhengqi-visit-intel/report-chief-writer",
    category: "government",
    experts: 12,
  },
  {
    type: "shoppers-pro",
    lead: "shoppers-pro/shoppers-pro-team-lead",
    member: "shoppers-pro/card-editor",
    category: "recommendation",
    experts: 5,
  },
  {
    type: "ai-for-science-team",
    lead: "ai-for-science-team/ai-for-science-team-team-lead",
    member: "ai-for-science-team/as-evidence-writer",
    category: "science",
    experts: 20,
  },
  {
    type: "deepinsight",
    lead: "deepinsight/deepinsight-team-lead",
    member: "deepinsight/di-report-writer",
    category: "deep-research",
    experts: 10,
  },
]

type CaseInput = (typeof cases)[number]
const reportText = "# 案例测试报告\n\n## 摘要\n\n只读快照报告正文。"

function snapshot(input: CaseInput): DockApiCaseSnapshot {
  const entry = (id: string, agent: string, parentID?: string): DockApiCaseSnapshot["sessions"][number] => ({
    session: {
      id,
      slug: id,
      projectID: "case-test",
      directory: "case://workspace",
      title: id,
      agent,
      parentID,
      version: "v2",
      time: { created: 1000, updated: 3000 },
      tokens: { input: 10, output: 20, reasoning: 5, cache: { read: 50, write: 10 } },
    },
    status: { type: "idle" },
    messages: [
      {
        info: {
          id: `${id}-u`,
          sessionID: id,
          role: "user",
          time: { created: 1000 },
          agent,
          model: { providerID: "test", modelID: "test" },
        },
        parts: [
          {
            id: `${id}-ut`,
            messageID: `${id}-u`,
            sessionID: id,
            type: "text",
            text: parentID ? "专家任务" : "案例原始查询",
          },
        ],
      },
      {
        info: {
          id: `${id}-a`,
          sessionID: id,
          role: "assistant",
          parentID: `${id}-u`,
          time: { created: 1500, completed: 3000 },
          agent,
          modelID: "test",
          providerID: "test",
          mode: "build",
          path: { cwd: "case://workspace", root: "case://workspace" },
          cost: 0,
          tokens: { input: 10, output: 20, reasoning: 5, cache: { read: 50, write: 10 } },
        },
        parts: [
          {
            id: `${id}-at`,
            messageID: `${id}-a`,
            sessionID: id,
            type: "text",
            text: parentID ? "专家分析完成" : "案例总览结论",
          },
        ],
      },
    ],
  })
  const root = entry("case-root", input.lead)
  const child = entry("case-child", input.member, "case-root")
  const filenames =
    input.category === "deep-research"
      ? ["20-report.md", "30-report.html", "25-visual-report.json", "22-references.json"]
      : input.category === "science"
        ? ["writing/paper.md", "figures/chart.svg", "reports/view.html"]
        : ["20-report.md", "25-visual-report.json", "06-consolidated-issues.json"]
  for (const path of filenames) {
    child.messages[1].parts.push({
      id: `write-${path}`,
      messageID: "case-child-a",
      sessionID: "case-child",
      type: "tool",
      callID: path,
      tool: "write",
      state: {
        status: "completed",
        title: path,
        input: { filePath: `case://artifacts/${path}`, content: "test" },
        output: "ok",
        metadata: {},
        time: { start: 1900, end: 2500 },
      },
    })
  }
  return {
    schemaVersion: 1,
    caseCode: input.category,
    capturedAt: "2026-09-07T00:00:00Z",
    rootSessionId: "case-root",
    query: "案例原始查询",
    agentType: input.type,
    rootAgent: input.lead,
    sessions: [root, child],
    artifacts: filenames.map((path) => ({ path, size: 120, contentType: "text/plain" })),
  }
}

async function prepare(
  page: Page,
  input: CaseInput,
  options: { fileError?: boolean; inspectionHtml?: boolean; wordReport?: boolean; pdfReport?: boolean; duplicateReports?: boolean; uploads?: "legacy" | "current" } = {},
) {
  const apiRequests: string[] = []
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("request", (request) => {
    if (new URL(request.url()).port === "4096")
      apiRequests.push(request.method() + " " + new URL(request.url()).pathname)
  })
  await mockOpenCodeServer(page, { ...fixture, sessions: [], pageMessages: () => ({ items: [] }) })
  await page.addInitScript(() => {
    if (window === window.top) localStorage.setItem("dockapi.accessToken", "case-ui-test-token")
  })
  const snap = snapshot(input)
  if (options.uploads) {
    const message = snap.sessions[0].messages[0]
    for (let index = 1; index <= 7; index++) {
      const filename = `巡察 报告${index}（材料）.docx`
      const path = `attachments/上传 资料/${filename}`
      message.parts.push({
        id: `upload-${index}`,
        messageID: message.info.id,
        sessionID: message.info.sessionID,
        type: "file",
        filename,
        mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        url: `${options.uploads === "legacy" ? "file://" : ""}case://artifacts/${path.split("/").map(encodeURIComponent).join("/")}?opencode-attachment=reference`,
      })
      snap.artifacts.push({ path, size: 100, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" })
    }
  }
  const pdfBuffer = options.pdfReport ? await readFile(new URL("../startup/fixtures/preview-chinese-multipage.pdf", import.meta.url)) : undefined
  if (pdfBuffer) snap.artifacts.push({ path: "preview.pdf", size: pdfBuffer.length, contentType: "application/pdf" })
  const wordArchive = options.wordReport ? new JSZip() : undefined
  wordArchive?.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  )
  wordArchive?.file(
    "_rels/.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  )
  wordArchive?.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>案例 Word 正文</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>',
  )
  const wordBuffer = await wordArchive?.generateAsync({ type: "nodebuffer" })
  if (wordBuffer)
    snap.artifacts.push({
      path: "writing/report.docx",
      size: wordBuffer.length,
      contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    })
  if (options.inspectionHtml) {
    snap.artifacts.push({ path: "reports/inspection.html", size: 120, contentType: "text/html" })
  }
  if (options.duplicateReports) snap.artifacts.push(...snap.artifacts.map((artifact) => ({ ...artifact })))
  const metadata = {
    ...snap,
    caseName: `测试案例-${input.category}`,
    category: input.category,
    categoryLabel: "测试分类",
    caseTag: "测试标签",
    coverUrl: "",
    reportCharCount: 20,
    publishedAt: "2026-09-07",
    snapshotVersion: "test-version",
    snapshotBytes: 1000,
    artifactBytes: 120,
  }
  const fileRequests: string[] = []
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    const json = (data: unknown) =>
      route.fulfill({ json: { code: 200, message: "ok", data }, headers: { "access-control-allow-origin": "*" } })
    if (path === "/api/user/profile")
      return json({
        user: { id: 999, name: "测试用户", phone: "", enabled: true, casePublishAllowed: false },
        workspace: { id: 999, workspaceKey: "test", directoryPath: fixture.directory, status: "READY" },
      })
    if (path === "/api/dockapi/sessions") return json([])
    if (path.endsWith("/preview-ticket"))
      return json({
        baseUrl: `http://localhost:8081/api/dockapi/case-preview/${input.category}`,
        expiresAt: "2099-01-01T00:00:00Z",
      })
    if (path.endsWith("/snapshot"))
      return route.fulfill({ json: snap, headers: { "access-control-allow-origin": "*" } })
    if (path.includes("/case-preview/")) {
      fileRequests.push(path)
      if (path.endsWith("preview.pdf") && pdfBuffer)
        return route.fulfill({ contentType: "application/pdf", body: pdfBuffer, headers: { "access-control-allow-origin": "*" } })
      if (options.fileError)
        return route.fulfill({ status: 404, body: "missing", headers: { "access-control-allow-origin": "*" } })
      let body = reportText
      if (path.endsWith("22-references.json"))
        body = JSON.stringify([
          { key: "local:SRC-001", kind: "local" },
          { key: "https://example.com/source", kind: "web" },
        ])
      if (path.endsWith("30-report.html"))
        return route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: "<!doctype html><html><body>深度研究可视化正文</body></html>",
        })
      if (path.endsWith("report.docx") && wordBuffer)
        return route.fulfill({
          contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          headers: { "access-control-allow-origin": "*" },
          body: wordBuffer,
        })
      if (path.endsWith("inspection.html"))
        return route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: "<!doctype html><html><body>巡察 HTML 优先预览</body></html>",
        })
      if (path.endsWith("view.html"))
        return route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: '<!doctype html><html><body>科研可视化测试<img src="../figures/chart.svg" alt="案例图表"></body></html>',
        })
      if (path.endsWith("06-consolidated-issues.json")) body = JSON.stringify({ statistics: { total_issues: 7 } })
      if (path.endsWith("25-visual-report.json")) {
        const blocks = [
          { type: "markdown", content: "图表测试正文" },
          {
            type: "chart",
            chart: {
              id: "test-chart",
              option: {
                xAxis: { type: "category", data: ["A", "B"] },
                yAxis: {},
                series: [{ type: "bar", data: [3, 5] }],
              },
            },
          },
        ]
        body = JSON.stringify(
          input.category === "government"
            ? { report: { title: "政企图表测试", sections: [{ id: "s", title: "测试图表", blocks }] } }
            : { layout_version: 2, title: "巡察图表测试", sections: [{ id: "s", heading: "测试图表", blocks }] },
        )
      }
      if (path.endsWith(".svg"))
        return route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#4378c4"/></svg>',
        })
      return route.fulfill({ contentType: "text/plain", body, headers: { "access-control-allow-origin": "*" } })
    }
    if (path === `/api/dockapi/cases/${input.category}`) return json(metadata)
    return json([])
  })
  await page.goto(`/cases/${input.category}`)
  await expect(page.getByText(`测试案例-${input.category}`, { exact: true })).toBeVisible({ timeout: 60000 })
  return { errors, apiRequests, fileRequests }
}

for (const width of [1440, 390]) {
  test(`science snapshot keeps rounded surfaces read-only at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    const state = await prepare(page, cases.find((item) => item.category === "science")!)
    await page.setViewportSize({ width, height: 1000 })
    if (width < 760) await page.getByRole("button", { name: "隐藏左栏", exact: true }).click()
    await expect(page.locator('[data-component="workbench-response-card"]')).toHaveCSS("border-radius", width >= 768 ? "0px" : "20px")
    await expect(page.locator('[contenteditable="true"], textarea')).toHaveCount(0)
    if (width < 760) await page.getByRole("button", { name: "分析结果", exact: true }).click()
    else await page.getByRole("button", { name: "分析团队", exact: true }).click()
    if (width < 768) await expectTeamSurfaceColors(page)
    await expect(page.locator("[data-workbench-stats] > div").first()).toHaveCSS("border-radius", width >= 768 ? "6px" : "16px")
    await expect(page.locator("[data-workbench-team-panel]")).toHaveCSS("border-radius", width >= 768 ? "0px" : "20px")
    await page.screenshot({ path: info.outputPath("rounded-case.png") })
    if (width < 768) await expectTeamPanelResize(page)
    expect(state.apiRequests).toEqual([])
    expect(state.errors).toEqual([])
  })
}

test("location snapshot opens its serial DAG in the new workspace", async ({ page }, info) => {
  await page.setViewportSize({ width: 2048, height: 1035 })
  await prepare(page, {
    type: "deepgeo",
    lead: "deepgeo/deepgeo-team-lead",
    member: "deepgeo/dg-task-governor",
    category: "location",
    experts: 11,
  })
  const workspace = page.locator('[data-session-workspace="expert"]')
  await expect(workspace).toHaveAttribute("data-collapsed", "")
  await expect(page.locator("[data-workbench-conversation-content]")).toHaveCSS("width", "680px")
  await workspace.getByRole("button", { name: "分析团队", exact: true }).click()
  const dag = page.getByRole("region", { name: "位置分析 DAG" })
  await expect(dag).toBeVisible()
  await expect(dag.getByRole("button").first()).toHaveCSS("border-radius", "999px")
  await expect(dag.getByRole("button").first()).toHaveCSS("flex-direction", "column")
  await expectTeamStatIcons(page, "50px")
  await page.locator(".workbench-results").screenshot({ path: info.outputPath("location-snapshot.png") })
  await expectWorkspaceDrag(page, workspace)
  const handle = workspace.getByRole("separator", { name: "调整工作区宽度" })
  for (const [key, attr] of [["Home", "aria-valuemin"], ["End", "aria-valuemax"]] as const) {
    await handle.press(key)
    await expect(handle).toHaveAttribute("aria-valuenow", (await handle.getAttribute(attr))!)
  }
  await expect(workspace.getByText("详情信息", { exact: true })).toHaveCount(0)
  await dag.getByRole("button").last().click()
  await workspace.getByRole("button", { name: "收起工作区", exact: true }).click()
  await expect(workspace).toHaveAttribute("data-collapsed", "")
  await page.reload()
  await expect(workspace).toHaveAttribute("data-collapsed", "")
})

for (const width of [1440, 390]) {
  test(`floating replay leaves the report and team accessible at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const state = await prepare(page, cases[0], { inspectionHtml: true })
    await page.setViewportSize({ width, height: 900 })
    if (width < 768) {
      await page.getByRole("button", { name: "隐藏左栏", exact: true }).click()
      await page.getByRole("button", { name: "分析结果", exact: true }).click()
    } else await page.getByRole("button", { name: "分析团队", exact: true }).click()
    const results = page.locator(".workbench-results")
    const toolbar = results.getByRole("group", { name: "回放操作" })
    const play = toolbar.getByRole("button", { name: "看回放", exact: true })
    await expect(play.locator("img")).toHaveJSProperty("naturalWidth", 74)
    await expect(toolbar.getByRole("button")).toHaveCount(1)
    const dag = results.locator('section[aria-label$="DAG"]')
    await dag.getByRole("button").last().click({ trial: true })
    await page.route("**/case-preview/**/inspection.html*", route => route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: '<!doctype html><body style="text-align:center;margin:0"><main id="top" style="min-height:180vh">巡察 HTML 优先预览</main><a href="#top">报告末行</a></body>',
    }))
    await results.getByRole("button", { name: "可视化报告", exact: true }).click()
    const frame = results.locator("iframe")
    await expect(frame.contentFrame().getByText("巡察 HTML 优先预览")).toBeVisible()
    const lastLine = frame.contentFrame().getByRole("link", { name: "报告末行" })
    await lastLine.scrollIntoViewIfNeeded()
    const viewport = (await frame.boundingBox())!
    const dock = (await play.boundingBox())!
    expect(dock.width).toBeCloseTo(width >= 768 ? 74 : 88.8, 1)
    expect(dock.height).toBeCloseTo(width >= 768 ? 32 : 38.4, 1)
    const point = { x: dock.x + dock.width / 2, y: Math.min(viewport.y + viewport.height - 2, dock.y + dock.height / 2) }
    expect(point.y).toBeGreaterThan(dock.y)
    const hits = (selector: string) => page.evaluate(({ x, y, selector }) =>
      Boolean(document.elementFromPoint(x, y)?.closest(selector)), { ...point, selector })
    expect(await hits(".workbench-replay-toolbar")).toBe(true)
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, {
      x: viewport.x + 2, y: point.y,
    })).toBe("IFRAME")
    await page.screenshot({ path: info.outputPath("floating-report.png") })
    await play.click()
    await expect(toolbar).toHaveText("停止回放")
    await expect(results.getByText("分析流程：", { exact: true })).toHaveCount(0)
    await toolbar.getByRole("button", { name: "停止回放", exact: true }).click()
    await expect(play).toBeVisible()
    expect(state.errors).toEqual([])
  })
}

for (const uploads of ["legacy", "current"] as const) {
  test(`case attachment cards preserve seven ${uploads} uploads`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const state = await prepare(page, cases[0], { uploads })
    const cards = page.locator('[data-component="workbench-attachments"]')
    await expect(cards).toBeVisible()
    for (let index = 1; index <= 7; index++)
      await expect(cards.getByText(`巡察 报告${index}（材料）.docx`, { exact: true })).toBeVisible()
    await expect(cards.locator('[title]')).toHaveCount(7)
    await page.getByText("案例原始查询", { exact: true }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath("attachment-cards.png") })
    await page.reload()
    await expect(cards.locator('[title]')).toHaveCount(7)
    await page.getByRole("button", { name: "文件", exact: true }).click()
    await expect(page.getByRole("button", { name: /巡察 报告1（材料）.docx 未知来源/ })).toBeVisible()
    expect(state.errors).toEqual([])
    expect(state.apiRequests.some((request) => /POST .*session.*(prompt|message)/.test(request))).toBe(false)
  })
}

test("case HTML renders local Markdown and formulas while downloading original bytes", async ({ page }, info) => {
  await page.setViewportSize({ width: 1920, height: 1000 })
  const state = await prepare(page, cases[4])
  const html = (await htmlReportFixture()).replace(
    "</main>",
    '<nav aria-label="报告内导航"><a href="#verification">章节链接</a></nav></main>',
  )
  const requests: URL[] = []
  await serveReportRuntime(page)
  await page.route("**/api/dockapi/case-preview/deep-research/artifacts/30-report.html*", (route) => {
    const url = new URL(route.request().url())
    requests.push(url)
    if (url.searchParams.has("runtime")) return route.fulfill(htmlReportPreview(html, url.toString(), page.url()))
    return route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: html,
      headers: { "access-control-allow-origin": "*" },
    })
  })
  await page.getByRole("button", { name: "可视化报告", exact: true }).click()
  const report = page.frameLocator("iframe")
  await expect(report.getByRole("heading", { name: /^1\.1 / })).toBeVisible()
  await expect.poll(() => report.locator(".katex").count()).toBeGreaterThan(1)
  await expect(report.locator(".chart-canvas svg").first()).toBeVisible()
  await expect(page.locator("iframe")).toHaveAttribute("sandbox", "allow-scripts")
  const toc = report.locator(".layout > nav#toc.toc")
  await expect(toc).toHaveCount(1)
  await expect(toc).toBeHidden()
  await expect(page.locator('[data-session-workspace="expert"]')).toHaveCSS("width", "640px")
  const handle = page.getByRole("separator", { name: "调整工作区宽度", exact: true })
  const bounds = (await handle.boundingBox())!
  const x = bounds.x + bounds.width / 2
  const y = bounds.y + bounds.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 650, y, { steps: 6 })
  await page.mouse.up()
  await expect.poll(() => page.locator("iframe").evaluate((frame) => frame.getBoundingClientRect().width)).toBeGreaterThan(960)
  await expect(toc).toBeHidden()
  await expect.poll(() => report.locator(".layout").evaluate((layout) =>
    Math.abs(layout.getBoundingClientRect().width - layout.querySelector(".main")!.getBoundingClientRect().width),
  )).toBeLessThan(1)
  await expect(report.getByRole("navigation", { name: "报告内导航" })).toBeVisible()
  await expect(report.locator(".chart-canvas svg").first()).toBeVisible()
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "下载", exact: true }).click()
  expect(await readFile((await (await download).path())!, "utf8")).toBe(html)
  expect(requests.some((url) => url.searchParams.has("runtime"))).toBe(true)
  expect(requests.at(-1)?.searchParams.has("runtime")).toBe(false)
  await page.screenshot({ path: info.outputPath("case-html-math.png") })
  expect(state.errors).toEqual([])
})

test("finance retains its dedicated layout after lazy loading", async ({ page }) => {
  const state = await prepare(page, {
    type: "deeptrading",
    lead: "deeptrading/deeptrading-team-lead",
    member: "deeptrading/dt-intake",
    category: "finance",
    experts: 11,
  })
  await page.getByRole("button", { name: "分析团队", exact: true }).click()
  await expect(page.getByText("11 位", { exact: true })).toBeVisible()
  await expect(page.locator('[data-component="workbench-response"]').filter({ has: page.locator('[data-workbench-message="case-root-a"]') }).locator("time")).toHaveAttribute("datetime", new Date(1500).toISOString())
  await page.locator('button[data-status="completed"]').first().click()
  await expect(page.locator('[data-component="workbench-response"]').filter({ has: page.locator('[data-workbench-message="case-child-a"]') }).getByRole("button", { name: "复制全部回复" })).toBeVisible()
  await expect(page.locator('[data-component="expert-duration"]')).toHaveText("用时 2秒")
  await expect(page.locator('[contenteditable="true"]')).toHaveCount(0)
  await expect(page.getByRole("button", { name: "看回放", exact: true })).toBeVisible()
  expect(state.errors).toEqual([])
})

for (const input of [cases[0], cases[4], {
  type: "deeptrading",
  lead: "deeptrading/deeptrading-team-lead",
  member: "deeptrading/dt-intake",
  category: "finance",
  experts: 11,
}]) {
  test(`${input.category}: case report selectors deduplicate paths and separate formats`, async ({ page }, info) => {
    const state = await prepare(page, input, { pdfReport: true, wordReport: true, inspectionHtml: true, duplicateReports: true })
    await page.getByRole("button", { name: "文字报告", exact: true }).click()
    await expect(page.getByRole("button", { name: "20-report.md", exact: true })).toHaveCount(1)
    await expect(page.getByRole("button", { name: "report.docx", exact: true })).toHaveCount(1)
    await expect(page.getByRole("button", { name: "preview.pdf", exact: true })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "inspection.html", exact: true })).toHaveCount(0)
    await page.getByRole("button", { name: "report.docx", exact: true }).click()
    await expect(page.locator('[data-cmcc-office-preview="docx"]')).toContainText("案例 Word 正文")
    await page.getByRole("button", { name: "可视化报告", exact: true }).click()
    await expect(page.getByRole("button", { name: "20-report.md", exact: true })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "report.docx", exact: true })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "preview.pdf", exact: true })).toHaveCount(1)
    await expect(page.getByRole("button", { name: "inspection.html", exact: true })).toHaveCount(1)
    await page.getByRole("button", { name: "inspection.html", exact: true }).click()
    await expect(page.frameLocator("iframe").getByText("巡察 HTML 优先预览")).toBeVisible()
    await page.getByRole("button", { name: "preview.pdf", exact: true }).click()
    await expect(page.locator("[data-cmcc-pdf-preview]")).toHaveAttribute("data-ready", "true")
    await expect(page.locator("iframe")).toHaveCount(0)
    const download = page.waitForEvent("download")
    await page.getByRole("button", { name: "下载", exact: true }).click()
    expect(await readFile((await (await download).path())!)).toEqual(await readFile(new URL("../startup/fixtures/preview-chinese-multipage.pdf", import.meta.url)))
    await page.screenshot({ path: info.outputPath("case-visual-report.png") })
    expect(state.errors).toEqual([])
  })
}

for (const category of ["deep-research", "finance"] as const) {
  test(`${category}: PDF case files show only document pages at desktop and narrow widths`, async ({ page }, info) => {
    const input = category === "finance"
      ? { type: "deeptrading", lead: "deeptrading/deeptrading-team-lead", member: "deeptrading/dt-intake", category, experts: 11 }
      : cases[4]
    const state = await prepare(page, input, { pdfReport: true })
    await page.getByRole("button", { name: "文件", exact: true }).click()
    const row = page.locator(".workbench-results article").filter({ has: page.getByText("preview.pdf", { exact: true }) })
    await expect(row.locator('[data-artifact-file-icon="pdf"]')).toBeVisible()
    await row.getByRole("button", { name: /^preview.pdf/ }).click()
    const pdf = page.locator('[data-cmcc-pdf-preview]')
    await expect(pdf).toHaveAttribute("data-ready", "true")
    await expect(pdf.locator(".page")).toHaveCount(2)
    await expect(pdf.locator(".textLayer").first()).toContainText("中文预览测试")
    await expect(page.locator("iframe")).toHaveCount(0)
    await page.screenshot({ path: info.outputPath("pdf-case-desktop.png") })
    await page.getByRole("button", { name: "隐藏左栏", exact: true }).click()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole("button", { name: "分析结果", exact: true }).click()
    await page.getByRole("button", { name: "文件", exact: true }).click()
    await page.getByRole("button", { name: /^preview.pdf/ }).click()
    await expect(pdf).toHaveAttribute("data-ready", "true")
    await expect.poll(() => pdf.locator(".page").first().evaluate((node) => node.getBoundingClientRect().width <= node.closest(".cmcc-pdf-pages")!.clientWidth + 1)).toBe(true)
    await expect(pdf.locator("canvas").first()).toBeVisible()
    await page.screenshot({ path: info.outputPath("pdf-case-narrow.png") })
    const download = page.waitForEvent("download")
    await page.getByRole("button", { name: "下载", exact: true }).click()
    expect(await readFile((await (await download).path())!)).toEqual(await readFile(new URL("../startup/fixtures/preview-chinese-multipage.pdf", import.meta.url)))
    await page.getByRole("button", { name: "返回", exact: true }).click()
    await expect(pdf).toHaveCount(0)
    expect(state.errors).toEqual([])
  })
}

test("ordinary case PDF files share the clean preview on desktop and narrow screens", async ({ page }, info) => {
  const state = await prepare(page, { ...cases[4], lead: "build", member: "build" }, { pdfReport: true })
  const header = page.locator("[data-case-brand-header]")
  await expect(header.getByRole("img", { name: "移动智能 MobileAI" })).toBeVisible()
  await expect(header.getByText("案例快照", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "文件", exact: true }).click()
  const panel = page.getByRole("complementary", { name: "案例文件" })
  await panel.getByRole("button", { name: /^preview.pdf/ }).click()
  const pdf = panel.locator('[data-cmcc-pdf-preview]')
  await expect(pdf).toHaveAttribute("data-ready", "true")
  await expect(pdf.locator(".page")).toHaveCount(2)
  await expect(pdf.locator(".textLayer").first()).toContainText("中文预览测试")
  await expect(panel.locator("iframe")).toHaveCount(0)
  await page.screenshot({ path: info.outputPath("ordinary-pdf-desktop.png") })
  await page.getByRole("button", { name: "隐藏左栏", exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(header).toHaveCount(0)
  await expect.poll(() => pdf.locator(".page").first().evaluate((node) => node.getBoundingClientRect().width <= node.closest(".cmcc-pdf-pages")!.clientWidth + 1)).toBe(true)
  await page.screenshot({ path: info.outputPath("ordinary-pdf-narrow.png") })
  const download = page.waitForEvent("download")
  await panel.getByRole("button", { name: "下载文件", exact: true }).click()
  expect(await readFile((await (await download).path())!)).toEqual(await readFile(new URL("../startup/fixtures/preview-chinese-multipage.pdf", import.meta.url)))
  await panel.getByRole("button", { name: "返回文件列表", exact: true }).click()
  await expect(pdf).toHaveCount(0)
  expect(state.errors).toEqual([])
})

for (const input of cases) {
  test(`${input.category}: dedicated snapshot, files and replay are read-only`, async ({ page }) => {
    test.setTimeout(120000)
    await page.setViewportSize({ width: 1440, height: 900 })
    const state = await prepare(page, input)
    await expect(page.locator('[data-session-workspace="expert"]')).toHaveAttribute("data-collapsed", "")
    await page.getByRole("button", { name: "分析团队", exact: true }).click()
    if (input.category === "deep-research") {
      await expect(page.getByText("信息源", { exact: true }).locator("..").locator("strong")).toHaveText("2 篇")
    } else {
      await expect(page.getByText(`${input.experts} 位`, { exact: true })).toBeVisible()
    }
    const response = page.locator('[data-component="workbench-response"]').filter({ has: page.locator('[data-workbench-message="case-root-a"]') })
    await expect(response.locator("time")).toHaveAttribute(
      "datetime",
      new Date(1500).toISOString(),
    )
    await expect(
      response.getByRole("button", { name: "复制全部回复" }),
    ).toBeVisible()
    await page.locator('button[data-status="completed"]').first().click()
    await expect(page.locator('[data-workbench-message="case-child-a"]')).toContainText("专家分析完成")
    await expect(page.locator('[data-component="expert-duration"]')).toHaveText("用时 2秒")
    if (["government", "inspection"].includes(input.category)) {
      await expect(page.getByText("报告篇幅", { exact: true }).locator("..").locator("strong")).toHaveText("17字")
      await expect(
        page.getByText(input.category === "government" ? "公开来源" : "问题线索", { exact: true }),
      ).toHaveCount(0)
      expect(state.fileRequests.filter((path) => path.endsWith("20-report.md"))).toHaveLength(1)
    }
    if (input.category === "recommendation") {
      const dag = page.locator('section[aria-label="推荐分析 DAG"]')
      await expect(dag.locator("button")).toHaveCount(5)
      const price = dag.getByRole("button", { name: /价格分析师/ })
      const discovery = dag.getByRole("button", { name: /商品发现师/ })
      const reputation = dag.getByRole("button", { name: /口碑分析员/ })
      await expect(price).toHaveAttribute("data-status", "waiting")
      const top = (element: Element) => element.getBoundingClientRect().top
      expect(Math.abs((await price.evaluate(top)) - (await discovery.evaluate(top)))).toBeLessThan(1)
      const left = (element: Element) => element.getBoundingClientRect().left
      expect(await price.evaluate(left)).toBeGreaterThan(await discovery.evaluate(left))
      expect(await price.evaluate(top)).toBeLessThan(await reputation.evaluate(top))
      await price.click()
      await expect(page.getByRole("heading", { name: "阿比", exact: true })).toBeVisible()
    }
    if (["government", "recommendation"].includes(input.category)) {
      await expectRightFold(page, input.experts)
      if (input.category === "government") {
        const nodes = page.locator(".serial-dag-node")
        await expect.poll(() => nodes.evaluateAll(items => items.every(node => {
          const text = node.querySelector(".serial-dag-label")?.getBoundingClientRect()
          const box = node.getBoundingClientRect()
          return !!text && text.top >= box.top && text.bottom <= box.bottom
        }))).toBe(true)
      }
      await page.locator("[data-serial-dag]").screenshot({ path: `e2e/test-results/case-${input.category}-dag.png` })
    }
    await expect(page.locator('[contenteditable="true"], textarea')).toHaveCount(0)
    await page.screenshot({ path: `e2e/test-results/case-${input.category}-desktop.png`, fullPage: true })
    await page.getByRole("button", { name: "文字报告", exact: true }).click()
    await expect(page.getByText("只读快照报告正文。", { exact: true })).toBeVisible()
    await page.getByRole("button", { name: "可视化报告", exact: true }).click()
    if (["government", "inspection"].includes(input.category)) {
      await expect(page.getByText("图表测试正文", { exact: true })).toBeVisible()
      await expect(page.locator("canvas")).toBeVisible()
      await expect
        .poll(() =>
          page.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
            const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data
            return data?.some((value, index) => index % 4 === 3 && value > 0) ?? false
          }),
        )
        .toBe(true)
      await page.screenshot({ path: `e2e/test-results/case-${input.category}-visual.png`, fullPage: true })
    } else if (input.category === "deep-research") {
      await expect(page.frameLocator('iframe[title="30-report.html"]').getByText("深度研究可视化正文")).toBeVisible()
    } else if (input.category === "science") {
      const report = page.frameLocator('iframe[title="view.html"]')
      await expect(report.getByText("科研可视化测试", { exact: true })).toBeVisible()
      await expect
        .poll(() => report.getByRole("img", { name: "案例图表" }).evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0)
    } else
      await expect(
        page.getByText(input.category === "science" ? "可视化报告尚未生成" : "可视化报告格式暂未适配", { exact: true }),
      ).toBeVisible()
    await page.getByRole("button", { name: "文件", exact: true }).click()
    if (input.category === "science") {
      await page.getByRole("button", { name: /^writing/ }).click()
      await page.getByRole("button", { name: "paper.md", exact: true }).click()
    } else await page.getByRole("button", { name: "预览", exact: true }).first().click()
    await expect(page.getByRole("button", { name: "返回", exact: true })).toBeVisible()
    const download = page.waitForEvent("download")
    await page.getByRole("button", { name: "下载", exact: true }).click()
    expect((await download).suggestedFilename()).toBeTruthy()
    await page.getByRole("button", { name: "看回放", exact: true }).click()
    await expect(page.getByRole("button", { name: "停止回放", exact: true })).toBeVisible()
    await expect(page.getByText("分析流程：", { exact: true })).toHaveCount(0)
    if (["government", "inspection"].includes(input.category)) {
      await expect(page.getByText("报告篇幅", { exact: true }).locator("..").locator("strong")).toHaveText("0字")
    }
    await expect(page.getByRole("button", { name: "做同款", exact: true })).toHaveCount(0)
    await page.getByRole("button", { name: "停止回放", exact: true }).click()
    await expect(page.getByRole("button", { name: "看回放", exact: true })).toBeVisible()
    if (["government", "inspection"].includes(input.category)) {
      await expect(page.getByText("报告篇幅", { exact: true }).locator("..").locator("strong")).toHaveText("17字")
    }
    await page.getByRole("button", { name: "隐藏左栏", exact: true }).click()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole("button", { name: "分析结果", exact: true }).click()
    await expect(page.getByRole("button", { name: "分析团队", exact: true })).toBeVisible()
    const dag = page.locator('section[aria-label$="DAG"]')
    const overlapping = await dag.evaluate((section) => {
      const rects = [...section.querySelectorAll("button")].map((button) => button.getBoundingClientRect())
      return rects.some((a, index) =>
        rects
          .slice(index + 1)
          .some(
            (b) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1,
          ),
      )
    })
    expect(overlapping).toBe(false)
    if (["government", "recommendation"].includes(input.category)) {
      // The legacy narrow government viewer is outside the desktop migration.
      await expectRightFold(page, input.experts, input.category !== "government")
    }
    await page.screenshot({ path: `e2e/test-results/case-${input.category}-mobile.png`, fullPage: true })
    expect(state.apiRequests.filter((value) => /\/session\/case-|\/file\//.test(value))).toEqual([])
    expect(state.errors).toEqual([])
  })
}

test("old ordinary conversations in deep-research keep the generic read-only page", async ({ page }) => {
  await prepare(page, { ...cases[4], lead: "build", member: "build" })
  const panel = page.getByRole("complementary", { name: "案例工作区", exact: true })
  await expect(panel).toHaveAttribute("data-collapsed", "")
  await expect(panel.locator("[data-workspace-tab]")).toHaveText(["文件"])
  await expect(page.getByRole("button", { name: "分析团队", exact: true })).toHaveCount(0)
  await expect(page.locator('[contenteditable="true"]')).toHaveCount(0)
  await expect(page.getByText("案例总览结论", { exact: true })).toBeVisible()
  const toolbar = page.getByRole("group", { name: "回放操作" })
  const play = toolbar.getByRole("button", { name: "看回放", exact: true })
  await expect(play.locator("img")).toHaveJSProperty("naturalWidth", 74)
  await play.click()
  await expect(toolbar).toHaveText("停止回放")
  await toolbar.getByRole("button", { name: "停止回放", exact: true }).click()
  await expect(play).toBeVisible()
  await expect(page.getByText("案例总览结论", { exact: true })).toBeVisible()
})

test("deep research case previews its Word report without creating a session", async ({ page }) => {
  const input = cases[4]
  const state = await prepare(page, input, { wordReport: true })
  await page.getByRole("button", { name: "文字报告", exact: true }).click()
  await page.getByRole("button", { name: "report.docx", exact: true }).click()
  await expect(page.getByText("案例 Word 正文", { exact: true })).toBeVisible()
  await expect(page.getByRole("group", { name: "回放操作" }).getByRole("button")).toHaveCount(1)
  expect(state.apiRequests.filter((value) => value.startsWith("POST /session"))).toEqual([])
})

async function expectRightFold(page: Page, count: number, checkTextFits = true) {
  const dag = page.locator("[data-serial-dag]")
  await expect(dag.locator("button")).toHaveCount(count)
  await expect(dag.locator("path[data-edge]")).toHaveCount(count - 1)
  await expect
    .poll(() =>
      dag.evaluate((element) => {
        const points = [...element.querySelectorAll("button")].map((node) => node.getBoundingClientRect())
        const split = Math.ceil(points.length / 2)
        const upper = points.slice(0, split)
        const lower = points.slice(split)
        return {
          upperRight: upper.every((point, index) => index === 0 || point.left > upper[index - 1].left),
          lowerLeft: lower.every((point, index) => index === 0 || point.left < lower[index - 1].left),
          twoRows:
            upper.every((point) => Math.abs(point.top - upper[0].top) < 1) &&
            lower.every((point) => Math.abs(point.top - lower[0].top) < 1 && point.top > upper[0].bottom),
          rightTurn: Math.abs(upper[upper.length - 1].right - lower[0].right) < 1,
          textFits: [...element.querySelectorAll("button")].every(
            (button) => button.scrollHeight <= button.clientHeight + 1 && button.scrollWidth <= button.clientWidth + 1,
          ),
        }
      }),
    )
    .toMatchObject({
      upperRight: true,
      lowerLeft: true,
      twoRows: true,
      rightTurn: true,
      ...(checkTextFits ? { textFits: true } : {}),
    })
}

test("snapshot report failure shows an error without repeated fetches", async ({ page }) => {
  const state = await prepare(page, cases[1], { fileError: true })
  await page.getByRole("button", { name: "文字报告", exact: true }).click()
  await expect(page.getByText("文字报告读取失败", { exact: true })).toBeVisible()
  const reads = state.fileRequests.filter((path) => path.endsWith("20-report.md")).length
  expect(reads).toBeGreaterThanOrEqual(1)
  expect(reads).toBeLessThanOrEqual(2) // Metric prefetch and an explicit report-tab open may each attempt a read.
  await page.waitForTimeout(1000)
  expect(state.fileRequests.filter((path) => path.endsWith("20-report.md"))).toHaveLength(reads)
  await page.getByRole("button", { name: "分析团队", exact: true }).click()
  await expect(page.getByText("报告篇幅", { exact: true }).locator("..").locator("strong")).toHaveText("--")
  expect(state.errors).toEqual([])
})

test("science case switches between Markdown and a real DOCX snapshot", async ({ page }) => {
  const state = await prepare(page, cases[3], { wordReport: true })
  await page.getByRole("button", { name: "文件", exact: true }).click()
  const writing = page.getByRole("button", { name: /^writing/ })
  await expect(writing).toHaveAttribute("aria-expanded", "false")
  await expect(writing.locator("[data-artifact-file-icon]")).toHaveCount(0)
  await writing.click()
  await expect(page.getByRole("button", { name: "report.docx", exact: true }).locator('[data-artifact-file-icon="word"]')).toBeVisible()
  await expect(page.getByRole("button", { name: "paper.md", exact: true }).locator('[data-artifact-file-icon="markdown"]')).toBeVisible()
  await page.getByRole("button", { name: "文字报告", exact: true }).click()
  await page.getByRole("button", { name: "report.docx", exact: true }).click()
  await expect(page.getByText("案例 Word 正文", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "paper.md", exact: true }).click()
  await expect(page.getByText("只读快照报告正文。", { exact: true })).toBeVisible()
  expect(state.fileRequests.filter((path) => path.endsWith("report.docx"))).toHaveLength(1)
  expect(state.apiRequests.filter((value) => /\/session\/case-|\/file\//.test(value))).toEqual([])
  expect(state.errors).toEqual([])
})

test("inspection HTML takes priority over JSON and uses the case preview ticket", async ({ page }) => {
  const state = await prepare(page, cases[0], { inspectionHtml: true })
  await page.getByRole("button", { name: "可视化报告", exact: true }).click()
  await expect(page.frameLocator('iframe[title="inspection.html"]').getByText("巡察 HTML 优先预览")).toBeVisible()
  await expect(page.locator('iframe[title="inspection.html"]')).toHaveAttribute(
    "src",
    /\/api\/dockapi\/case-preview\/inspection\/artifacts\/reports\/inspection.html/,
  )
  expect(state.fileRequests.some((path) => path.endsWith("25-visual-report.json"))).toBe(false)
  expect(state.apiRequests.filter((value) => /\/session\/case-|\/file\//.test(value))).toEqual([])
  expect(state.errors).toEqual([])
})

test("replay catches up, respects manual tabs and restores the completed snapshot", async ({ page }) => {
  const state = await prepare(page, cases[1])
  await page.getByRole("button", { name: "分析团队", exact: true }).click()
  await page.clock.install()
  await page.getByRole("button", { name: "看回放", exact: true }).click()
  await expect(page.getByText("报告篇幅", { exact: true }).locator("..").locator("strong")).toHaveText("0字")
  await expect(page.getByRole("button", { name: "做同款", exact: true })).toHaveCount(0)
  await expect(page.getByRole("group", { name: "回放操作" })).toHaveText("停止回放")
  await page.getByRole("button", { name: "文件", exact: true }).click()
  await page.clock.fastForward(57000)
  await expect(page.getByRole("button", { name: "文件", exact: true })).toHaveAttribute("data-selected", "")
  await expect(page.getByRole("button", { name: "停止回放", exact: true })).toBeVisible()
  await page.getByRole("button", { name: "分析团队", exact: true }).click()
  await expect(page.getByText("报告篇幅", { exact: true }).locator("..").locator("strong")).toHaveText("17字")
  await page.clock.fastForward(4000)
  await expect(page.getByRole("button", { name: "看回放", exact: true })).toBeVisible()
  await expect(page.getByRole("group", { name: "回放操作" }).getByRole("button")).toHaveCount(1)
  await page.getByRole("button", { name: "文字报告", exact: true }).click()
  await expect(page.getByText("只读快照报告正文。", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "看回放", exact: true }).click()
  await expect(page.getByRole("button", { name: "分析团队", exact: true })).toHaveAttribute("data-selected", "")
  await page.getByRole("button", { name: "返回案例库", exact: true }).click()
  await page.clock.fastForward(65000)
  expect(state.apiRequests.filter((value) => /\/session\/case-|\/file\//.test(value))).toEqual([])
  expect(state.errors).toEqual([])
})

test("science alias opens its case with replay only", async ({ page }) => {
  const input = { ...cases[3], type: "ai-scientist" }
  const state = await prepare(page, input)
  await page.getByRole("button", { name: "分析团队", exact: true }).click()
  const toolbar = page.getByRole("group", { name: "回放操作" })
  await expect(toolbar.getByRole("button")).toHaveCount(1)
  await toolbar.getByRole("button", { name: "看回放", exact: true }).click()
  await toolbar.getByRole("button", { name: "停止回放", exact: true }).click()
  await expect(toolbar.getByRole("button", { name: "看回放", exact: true })).toBeVisible()
  expect(state.apiRequests.filter((value) => value.startsWith("POST /session"))).toEqual([])
})
