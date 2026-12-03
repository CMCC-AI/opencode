import { expect, test, type Page } from "@playwright/test"
import { homeDirectory, homeSession, setupHomePage } from "./home-fixture"
import { QUICK_PRESETS_BY_TEAM } from "../../src/utils/quick-presets"
import { checkBurst, observeReplyPaints, replyBurst } from "./reply-pacing.fixture"

test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, locale: "zh-CN" })

const finance = "deeptrading/deeptrading-quick"
const quickQA = "deeptrading/deeptrading-lite-quick"
const research = "deepinsight/deepinsight-team-lead"
const quickResearch = "deepinsight/deepinsight-quick"
const lens = "deeplens/deeplens-quick"
const deepHistory = [
  ["deeptrading", "deeptrading/deeptrading-team-lead", "财经专家团", "DeepTrading 报告页签"],
  ["shoppers-pro", "shoppers-pro/shoppers-pro-team-lead", "推荐专家团", "推荐报告页签"],
  ["deepinspect", "deepinspect/deepinspect-team-lead", "巡察专家团", "DeepInspect 报告页签"],
  ["zhengqi-visit-intel", "zhengqi-visit-intel/zhengqi-visit-intel-team-lead", "政企专家团", "政企报告页签"],
  ["deepgeo", "deepgeo/deepgeo-team-lead", "位置专家团", "位置分析报告页签"],
  ["ai-for-science-team", "ai-for-science-team/ai-for-science-team-team-lead", "科研专家团", "AI for Science 结果页签"],
  ["mstock", "build", "多股对比", "多股对比报告页签"],
] as const

async function setup(page: Page, options: { skills?: boolean; vision?: boolean; incrementalReply?: true | string[]; completedResearch?: boolean } = {}) {
  await setupHomePage(page, { models: true, teams: true, vision: options.vision })
  const now = Date.now()
  const sessions: (typeof homeSession & { metadata?: Record<string, string> })[] = [
    { ...homeSession, id: "ses_mobile_chat", title: "手机通用历史", agent: "build" },
    { ...homeSession, id: "ses_mobile_finance", title: "财经快速历史", agent: finance },
    ...deepHistory.map(([id, agent, title]) => ({
      ...homeSession, id: `ses_mobile_${id}`, title, agent,
      ...(id === "mstock" ? { metadata: { cmccArtifactDirectory: `${homeDirectory}/runs/multi-stock` } } : {}),
    })),
    { ...homeSession, id: "ses_mobile_research", title: "OpenCode 深度研究", agent: research },
  ].map((session, i) => ({ ...session, time: { created: now - 60_000, updated: now - i * 1000 } }))
  const graph = {
    id: "ses_mobile_research", sourceId: "ses_mobile_research", source: "langgraph", productType: "general-deepinsight",
    title: "LangGraph 深度研究", query: "只读历史", status: options.completedResearch ? "completed" : "interrupted",
    createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
    elapsedSeconds: 15, tokenCount: null, sourcesCount: null, reportLength: null,
    capabilities: { open: true, rename: false, delete: true },
  }
  const removed = new Set<string>()
  const events: object[] = []
  const messages = new Map<string, { info: object; parts: object[] }[]>()
  const captured = {
    events, messages,
    agents: [] as string[], researchWrites: [] as string[], strangers: [] as string[], uploads: [] as string[],
    promptRequests: [] as Array<{ system?: string; model: { modelID: string }; parts: Array<{ type: string; mime?: string; url?: string }> }>,
    queries: [] as Array<{ agentType: string; query: string }>,
    replySteps: [] as Array<() => void>,
    failDelete: false,
  }
  await page.route("**/event?*", (route) => route.fulfill({
    contentType: "text/event-stream",
    body: `retry: 100\n\n${events.splice(0).map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")}`,
  }))
  await page.route("**/file/directory*", (route) => route.fulfill({ json: {} }))
  await page.route("**/file/upload*", (route) => {
    const { path } = route.request().postDataJSON()
    captured.uploads.push(path)
    return route.fulfill({ json: { path } })
  })
  await page.route("**/file?*", (route) => {
    const path = new URL(route.request().url()).searchParams.get("path")
    const files = path === "runs/multi-stock" ? ["20-comparison-report.md"]
      : captured.agents.at(-1) === quickResearch ? ["10-requirements.md", "50-report.md"] : ["finance-report.md"]
    return route.fulfill({ json: path?.startsWith("runs/") ? files.map((name) => ({
      path: `${path}/${name}`, name, type: "file", ignored: false,
    })) : [] })
  })
  await page.route("**/file/download?*", (route) => route.fulfill({
    contentType: "application/octet-stream", body: Buffer.from("# 财经测试报告"),
  }))
  const binding = (session: typeof sessions[number], includeInfo = false) => ({
    id: `business-${session.id}`, directoryPath: homeDirectory,
    agentType: session.id === "ses_mobile_mstock" ? "mstock" : session.agent.split("/")[1] ? session.agent.split("/")[0] : "deepinsight",
    query: session.title, title: session.title, openCodeSessionId: session.id,
    openCodeSession: includeInfo ? session : null, openCodeStatus: null,
    createdAt: new Date(session.time.created).toISOString(), updatedAt: new Date(session.time.updated).toISOString(),
  })
  await page.route(/\/session(\?|$)/, (route) => route.fulfill({ json: sessions.filter((session) => !removed.has(session.id)) }))
  await page.route("**/agent?*", (route) => route.fulfill({
    json: ["build", "plan", finance, quickQA, research, "shoppers-pro/shoppers-pro-quick", ...(options.skills ? [quickResearch, lens] : [])]
      .map((name) => ({ name, mode: "primary" })),
  }))
  await page.route("**/api/dockapi/sessions", async (route) => {
    if (route.request().method() !== "POST")
      return route.fulfill({ json: { code: 200, data: sessions.filter((session) => !removed.has(session.id)).map((session) => binding(session)) } })
    const body = route.request().postDataJSON()
    captured.queries.push(body)
    const session = {
      ...homeSession, id: "ses_mobile_created", agent: "", title: body.query, time: { created: now, updated: now },
      metadata: { cmccArtifactDirectory: body.artifactDirectory },
    }
    sessions.push(session)
    const row = { ...binding(session, true), agentType: body.agentType }
    return route.fulfill({ json: { code: 200, data: row } })
  })
  await page.route("**/api/dockapi/sessions/*", (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!.replace(/^business-/, "")
    if (route.request().method() === "DELETE") {
      if (captured.failDelete) return route.fulfill({ status: 500, json: { code: 500, message: "test error" } })
      removed.add(id)
    }
    return route.fulfill({ json: { code: 200, data: null } })
  })
  await page.route(/\/session\/ses_[^/?]+(?:\?|$)/, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!
    const session = sessions.find((item) => item.id === id)
    if (!session) {
      captured.strangers.push(id)
      return route.fulfill({ status: 404, json: {} })
    }
    return route.fulfill({ json: session })
  })
  await page.route(/\/session\/ses_[^/]+\/message(?:\?|$)/, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-2)!
    return route.fulfill({ json: messages.get(id) ?? [] })
  })
  await page.route(/\/session\/ses_[^/]+\/prompt_async(?:\?|$)/, async (route) => {
    const body = route.request().postDataJSON()
    captured.agents.push(body.agent)
    captured.promptRequests.push(body)
    const id = new URL(route.request().url()).pathname.split("/").at(-2)!
    const session = sessions.find((item) => item.id === id)
    if (session) session.agent = body.agent
    await route.fulfill({ status: 204 })
    const user = {
      id: body.messageID, role: "user", sessionID: id, time: { created: Date.now() }, agent: body.agent, model: body.model,
    }
    const assistant = {
      id: `${user.id}_answer`, role: "assistant", parentID: user.id, sessionID: id,
      time: { created: Date.now(), completed: options.incrementalReply ? undefined : Date.now() }, agent: body.agent,
      modelID: body.model.modelID, providerID: body.model.providerID, finish: options.incrementalReply ? undefined : "stop",
    }
    const part = {
      id: `${assistant.id}_text`, type: "text", messageID: assistant.id, sessionID: id,
      text: options.incrementalReply ? "" : "这是手机端流式回复测试。",
    }
    const progress = options.incrementalReply ? ["整理问题", "归纳重点"].map((text, index) => {
      const info = { ...assistant, id: `${user.id}_${index}`, finish: "tool-calls", time: { created: now, completed: now } }
      return { info, parts: [{ id: `${info.id}_reasoning`, type: "reasoning", messageID: info.id, sessionID: id, text }] }
    }) : []
    messages.set(id, [
      ...(messages.get(id) ?? []),
      { info: user, parts: body.parts.map((item: object) => ({ ...item, messageID: user.id, sessionID: id })) },
      ...progress,
      { info: assistant, parts: [part] },
    ])
    for (const entry of progress) {
      events.push({ type: "message.updated", properties: { info: entry.info } })
      for (const part of entry.parts) events.push({ type: "message.part.updated", properties: { part } })
    }
    events.push(
      { type: "message.updated", properties: { info: assistant } },
      { type: "message.part.updated", properties: { part: { ...part } } },
      { type: "session.status", properties: { sessionID: id, status: { type: options.incrementalReply ? "busy" : "idle" } } },
    )
    if (options.incrementalReply) {
      for (const delta of Array.isArray(options.incrementalReply) ? options.incrementalReply : ["这是手机端", "流式回复测试。"]) {
        captured.replySteps.push(() => {
          part.text += delta
          events.push({ type: "message.part.delta", properties: {
            sessionID: id, messageID: assistant.id, partID: part.id, field: "text", delta,
          } })
        })
      }
      captured.replySteps.push(() => {
        assistant.time.completed = Date.now()
        assistant.finish = "stop"
        events.push(
          { type: "message.updated", properties: { info: assistant } },
          { type: "session.status", properties: { sessionID: id, status: { type: "idle" } } },
        )
      })
    }
  })
  await page.route("**/api/dockapi/history?*", (route) => route.fulfill({ json: { code: 200, data: [graph] } }))
  await page.route("**/api/dockapi/general-deepinsight/**", (route) => {
    const method = route.request().method()
    if (method !== "GET") captured.researchWrites.push(new URL(route.request().url()).pathname)
    return route.fulfill({ json: { code: 200, data: {
      session: graph, conversationData: { steps: [], pendingInterrupt: { type: "plan_confirmation" } },
      reportContent: "# 已有研究材料", dataVersion: "test",
    } } })
  })
  return captured
}

const menu = (page: Page) => page.getByRole("button", { name: "打开导航" })

async function expectCompactTeam(page: Page) {
  const panel = page.locator("[data-workbench-team-panel]")
  await expect(panel.getByText("分析流程：", { exact: true })).toBeVisible()
  await expect(panel.getByText("详情信息", { exact: true })).toHaveCount(0)
  await expect(panel.locator('[role="separator"]')).toHaveCount(0)
  await expect(page.locator(".workbench-replay-anchor")).toHaveCount(0)
  expect(await panel.evaluate((el) => {
    const bottom = el.lastElementChild!.getBoundingClientRect().bottom
    return Math.abs(el.getBoundingClientRect().bottom - bottom)
  })).toBeLessThanOrEqual(2)
}

test("mobile paces live reply bursts including the final batch", async ({ page }) => {
  const calls = await setup(page, { incrementalReply: [replyBurst, replyBurst] })
  await observeReplyPaints(page, '.di-mobile-turn[data-speaker="assistant"] [data-component="markdown"]')
  await page.goto("/mobile")
  await page.getByRole("textbox", { name: "请输入您想知道的内容" }).fill("分批回复")
  await page.getByRole("button", { name: "发送", exact: true }).click()
  await expect(page.locator(".di-mobile-process summary")).toHaveCount(2)
  await expect(page.getByText("正在回复…", { exact: true })).toBeVisible()
  calls.replySteps.shift()!()
  await checkBurst(page, 448, true)
  calls.replySteps.shift()!()
  calls.replySteps.shift()!()
  await checkBurst(page, 896, true)
  await page.reload()
  await checkBurst(page, 896, "history")
})

test("mobile shows one assistant avatar per question and renders text before the reply completes", async ({ page }) => {
  const calls = await setup(page, { incrementalReply: true })
  await page.goto("/mobile")
  const input = page.getByRole("textbox", { name: "请输入您想知道的内容" })
  const send = page.getByRole("button", { name: "发送", exact: true })
  const progress = page.locator(".di-mobile-process summary")
  const answer = page.getByText("这是手机端流式回复测试。", { exact: true })
  for (const round of [1, 2]) {
    await input.fill(`第 ${round} 问`)
    await send.click()
    await expect(progress).toHaveCount(round * 2)
    await expect(page.getByText("正在回复…", { exact: true })).toBeVisible()
    calls.replySteps.shift()!()
    await expect(page.getByText("这是手机端", { exact: true })).toBeVisible()
    await expect(answer).toHaveCount(round - 1)
    calls.replySteps.shift()!()
    await expect(answer).toHaveCount(round)
    calls.replySteps.shift()!()
    await expect(page.getByText("正在回复…", { exact: true })).toHaveCount(0)
  }

  await expect(page.locator('.di-mobile-turn[data-speaker="user"]')).toHaveCount(2)
  const replies = page.locator('.di-mobile-turn[data-speaker="assistant"]')
  await expect(replies).toHaveCount(2)
  await expect(replies.locator("header img")).toHaveCount(2)
  for (const reply of await replies.all()) {
    await expect(reply.locator("summary")).toHaveCount(2)
    await expect(reply.getByText("这是手机端流式回复测试。", { exact: true })).toBeVisible()
  }
})

test("mobile streams thinking into three lines, folds on real transitions and keeps history readable", async ({ page }) => {
  const { events, messages } = await setup(page)
  const sessionID = "ses_mobile_chat"
  const user = { id: "msg_1", sessionID, role: "user", agent: "build", time: { created: 1 },
    model: { providerID: "alibaba-cn", modelID: "glm-5.2" } }
  const assistant = { id: "msg_2", sessionID, role: "assistant", parentID: user.id, time: { created: 2 }, agent: "build", ...user.model }
  const reason = { id: "prt_1", sessionID, messageID: assistant.id, type: "reasoning", text: "第一行", time: { start: 2 } }
  const partEvent = (part: object) => ({ type: "message.part.updated", properties: { part } })
  const status = (type: "idle" | "busy") => ({ type: "session.status", properties: { sessionID, status: { type } } })
  messages.set(sessionID, [
    { info: user, parts: [{ id: "prt_q", sessionID, messageID: user.id, type: "text", text: "分段研究" }] },
    { info: assistant, parts: [reason] },
  ])
  await page.goto(`/mobile/history/opencode/${sessionID}`)
  const sections = page.locator(".di-mobile-process")
  const footer = page.locator('.di-mobile-turn[data-speaker="assistant"] footer')
  const first = sections.first()
  const viewport = first.locator(".di-mobile-process-viewport")
  await expect(first.locator("summary")).toHaveText("思考过程")
  events.push(status("busy"))
  await expect(first.locator("summary")).toHaveText("正在思考")
  await expect(footer).toHaveCount(0)
  await expect(viewport).toBeVisible()
  const height = await viewport.evaluate((el) => el.getBoundingClientRect().height)
  expect(height).toBeCloseTo(3 * await viewport.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight)), 0)
  const delta = "\n第二行\n第三行\n第四行\n第五行\n第六行"
  events.push({ type: "message.part.delta", properties: { sessionID, messageID: assistant.id, partID: reason.id, field: "text", delta } })
  await expect(viewport).toContainText("第六行")
  await expect.poll(() => viewport.evaluate((el) => el.scrollTop > 0 && el.scrollHeight - el.scrollTop - el.clientHeight <= 1)).toBe(true)
  expect((await viewport.boundingBox())!.height).toBe(height)

  const finished = { ...reason, text: reason.text + delta, time: { start: 2, end: 3 } }
  events.push(partEvent(finished))
  await expect(first.locator("summary")).toHaveText("思考过程")
  await expect(viewport).toBeHidden()
  await first.locator("summary").click()
  expect((await viewport.boundingBox())!.height).toBeGreaterThan(height)
  await first.locator("summary").click()

  const next = { ...assistant, id: "msg_3", time: { created: 17_001 } }
  const tool = { id: "prt_2", messageID: next.id, sessionID, type: "tool", tool: "skill", callID: "call_1",
    state: { status: "running", input: {}, time: { start: next.time.created } } }
  events.push({ type: "message.updated", properties: { info: next } }, partEvent(tool))
  const second = sections.nth(1)
  await expect(second.locator("summary")).toHaveText("正在思考")
  await expect(page.locator(".di-mobile-process[open]")).toHaveCount(1)
  await expect(viewport).toBeHidden()
  events.push(status("idle"))
  await expect(second.locator("summary")).toHaveText("思考过程")
  await expect(second.locator("p")).toBeHidden()
  await second.locator("summary").click()
  await expect(second.locator("p")).toHaveText("skill")

  await expect(footer).toHaveCount(0)
  const final = { ...next, time: { ...next.time, completed: 94_001 }, finish: "stop" }
  const text = { id: "prt_3", sessionID, messageID: next.id, type: "text", text: "正式回答" }
  events.push({ type: "message.updated", properties: { info: final } }, partEvent(text))
  await expect(footer).toHaveText("Build · GLM 测试模型 · 1分 34秒")
  messages.get(sessionID)![1] = { info: assistant, parts: [finished] }
  messages.get(sessionID)!.push({ info: final, parts: [tool, text] })
  await page.reload()
  await expect(page.getByText("正式回答", { exact: true })).toBeVisible()
  await expect(footer).toBeVisible()
  await expect(footer).toHaveText("Build · GLM 测试模型 · 1分 34秒")
  await expect(sections.locator("summary")).toHaveText(["思考过程", "思考过程"])
  await expect(page.locator(".di-mobile-process[open]")).toHaveCount(0)
})

test("mobile conversation keeps readable text and message gutters on narrow screens", async ({ page }, info) => {
  const question = "请比较几种不同情况，并分别说明判断依据。"
  const answer = "先分别列出已知条件，再比较不同情况下的判断依据。".repeat(4)
  const calls = await setup(page, { incrementalReply: [answer] })
  await page.goto("/mobile")
  await page.getByRole("textbox", { name: "请输入您想知道的内容" }).fill(question)
  await page.getByRole("button", { name: "发送", exact: true }).click()
  const messages = page.locator(".di-mobile-messages")
  await expect(messages.getByRole("status")).toHaveCSS("font-size", "14px")
  const process = messages.locator("details").first()
  await process.locator("summary").click()
  await expect(process.locator("p")).toHaveCSS("font-size", "14px")
  await expect(messages.locator("header")).toHaveCSS("font-size", "14px")
  calls.replySteps.shift()!()
  calls.replySteps.shift()!()
  await expect(messages.getByText(question, { exact: true })).toHaveCSS("font-size", "16px")
  await expect(messages.getByText(answer, { exact: true })).toHaveCSS("font-size", "16px")
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 812 })
    await expect(messages).toHaveCSS("padding", "18px 18px 24px")
    expect(await messages.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`conversation-spacing-${width}.png`) })
  }
})

test("mobile design, supported assistants and mutually exclusive finance selections", async ({ page }, info) => {
  const calls = await setup(page)
  await page.goto("/mobile")
  const input = page.getByRole("textbox", { name: "请输入您想知道的内容" })
  await expect(input).toBeVisible()
  const model = page.getByRole("button", { name: "选择模型" })
  await expect(model).toBeEnabled()
  await model.click()
  await expect(page.getByRole("searchbox", { name: "搜索模型" })).toBeVisible()
  await page.getByRole("heading", { level: 1 }).click()
  await expect(page.getByRole("searchbox", { name: "搜索模型" })).toBeHidden()
  await expect(page.getByRole("button", { name: "执行", exact: true })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "计划", exact: true })).toHaveCount(0)
  await page.screenshot({ path: info.outputPath("mobile-new.png") })

  await page.getByRole("button", { name: "选择助手" }).click()
  await expect(page.getByRole("menuitem", { name: /深度洞察/ })).toHaveAttribute("aria-disabled", "true")
  await page.getByRole("menuitem", { name: "财经专家" }).click()
  const quick = page.getByRole("button", { name: "快速问答" })
  await expect(quick).toHaveAttribute("aria-pressed", "true")
  await expect(quick).toHaveCSS("width", "88px")
  await expect(quick).toHaveCSS("height", "24px")
  const categoryPill = page.locator(".di-mobile-finance-modes label")
  await expect(categoryPill).toHaveCSS("width", "104px")
  await expect(categoryPill).toHaveCSS("height", "24px")
  await page.locator(".di-mobile-finance").screenshot({ path: info.outputPath("finance-quick.png") })
  const category = page.getByRole("combobox", { name: "财经分析分类" })
  await category.tap()
  await category.selectOption("market")
  await expect(categoryPill.locator("span")).toHaveText("大势研判")
  await expect(categoryPill).toHaveCSS("outline-style", "none")
  await expect(categoryPill.locator("span")).toHaveCSS("text-decoration-line", "none")
  await page.keyboard.press("Escape")
  await quick.focus()
  await page.keyboard.press("Tab")
  await expect(category).toBeFocused()
  await expect(categoryPill.locator("span")).toHaveCSS("text-decoration-line", "underline")
  await expect(categoryPill).toHaveCSS("outline-style", "none")
  await category.selectOption(QUICK_PRESETS_BY_TEAM.deeptrading.groups.find((entry) => entry.label === "行业分析")!.id)
  await expect(quick).toHaveAttribute("aria-pressed", "false")
  await page.getByRole("button", { name: "行业趋势", exact: true }).click()
  await page.getByRole("button", { name: "板块分析", exact: true }).click()
  await expect(page.getByRole("group", { name: "财经分析小类" }).locator('[aria-pressed="true"]')).toHaveText("板块分析")
  await expect(input).toContainText("未来6个月")
  expect(calls.agents).toEqual([])
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport()
  await page.screenshot({ path: info.outputPath("mobile-finance.png") })
  await page.setViewportSize({ width: 320, height: 568 })
  expect(await page.locator(".di-mobile").evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(320)
  const items = page.getByRole("group", { name: "财经分析小类" })
  expect(await items.getByRole("button").evaluateAll((buttons) =>
    new Set(buttons.map((button) => button.getBoundingClientRect().top)).size)).toBe(1)
  const row = (await items.boundingBox())!
  expect((await model.boundingBox())!.y).toBeGreaterThanOrEqual(row.y + row.height)
  await category.selectOption("stock")
  await expect(categoryPill).toContainText("股票诊断")
  await expect(items.getByRole("button", { name: "诊股报告" })).toBeVisible()
  await quick.click()
  await expect(items).toHaveCount(0)
  await expect(quick).toHaveAttribute("aria-pressed", "true")
  await category.selectOption("industry")
  await page.setViewportSize({ width: 375, height: 812 })
  await input.fill("分析一次")
  await page.locator('input[type="file"][accept]').setInputFiles({
    name: "测试材料.txt", mimeType: "text/plain", buffer: Buffer.from("手机端附件"),
  })
  await expect.poll(() => calls.uploads.length).toBe(1)
  await page.getByRole("button", { name: "发送", exact: true }).click()
  await expect.poll(() => calls.agents).toEqual([finance])
  await expect(page).toHaveURL(/\/mobile\/history\/opencode\/ses_mobile_created$/)
  await expect(page.getByRole("button", { name: "选择助手" })).toHaveCount(0)
  await expect(page.getByText("这是手机端流式回复测试。")).toBeVisible()
  const downloadEvent = page.waitForEvent("download")
  await page.getByRole("button", { name: "finance-report.md" }).click()
  expect((await downloadEvent).suggestedFilename()).toBe("finance-report.md")
  await page.screenshot({ path: info.outputPath("mobile-conversation.png") })
  await expect(page.getByRole("textbox", { name: "请输入您想知道的内容" })).toBeVisible()
  await page.getByRole("textbox", { name: "请输入您想知道的内容" }).fill("继续分析")
  await page.getByRole("button", { name: "发送", exact: true }).click()
  await expect.poll(() => calls.agents).toEqual([finance, finance])
  await page.reload()
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("分析一次")
})

test("mobile history shares ownership and deletion, and opens both research sources read-only", async ({ page }, info) => {
  const calls = await setup(page)
  await page.goto("/mobile")
  await menu(page).click()
  const nav = page.getByRole("dialog", { name: "导航" })
  await expect(nav.getByText(/DeepLens|拍照即懂/)).toHaveCount(0)
  await expect(nav.getByText("财经快速历史")).toBeVisible()
  await expect(nav.getByText("财经专家团", { exact: true })).toBeVisible()
  await expect(nav.getByText("OpenCode 深度研究")).toBeVisible()
  await page.screenshot({ path: info.outputPath("mobile-navigation.png") })
  const close = nav.getByRole("button", { name: "关闭导航" })
  await expect(close.locator("svg")).toHaveCSS("width", "16px")
  await close.click()
  await expect(nav).toBeHidden()
  await menu(page).click()
  await nav.getByText("OpenCode 深度研究").click()
  await expect(page.getByRole("button", { name: "研究结果" })).toBeVisible()
  await page.getByRole("button", { name: "研究结果" }).click()
  await expectCompactTeam(page)
  await expect(page.getByRole("button", { name: "做同款" })).toHaveCount(0)
  await expect(page.getByRole("textbox")).toHaveCount(0)
  await menu(page).click()
  await nav.getByText("LangGraph 深度研究").click()
  await expect(page.getByRole("button", { name: "研究结果" })).toBeVisible()
  await expect(page.getByRole("button", { name: "停止执行" })).toHaveCount(0)
  expect(calls.researchWrites).toEqual([])
  await menu(page).click()
  await nav.getByRole("button", { name: "删除 手机通用历史" }).click()
  await expect(page.getByText("删除后，该会话也会从 PC 版历史中移除。")).toBeVisible()
  calls.failDelete = true
  await page.getByRole("button", { name: "确认删除" }).click()
  await expect(page.getByRole("alert")).toContainText("历史记录没有删除")
  calls.failDelete = false
  await page.getByRole("button", { name: "确认删除" }).click()
  await expect(page.getByText("删除后，该会话也会从 PC 版历史中移除。")).toHaveCount(0)
  await menu(page).click()
  await expect(nav.getByText("手机通用历史")).toHaveCount(0)
  await page.goto("/mobile/history/opencode/ses_unknown_owner")
  await expect(page.getByText("该历史记录不可用")).toBeVisible()
  expect(calls.strangers).toEqual([])
})

test("completed mobile LangGraph reports remain readable without the replay toolbar", async ({ page }) => {
  await setup(page, { completedResearch: true })
  await page.goto("/mobile/history/langgraph/ses_mobile_research")
  await page.getByRole("button", { name: "研究结果" }).click()
  await expect(page.getByRole("button", { name: "查看思考过程" })).toBeVisible()
  await expect(page.locator(".workbench-replay-anchor")).toHaveCount(0)
})

test("mobile opens each deep expert and multi-stock history in its own read-only view", async ({ page }) => {
  const calls = await setup(page)
  await page.goto("/mobile")
  for (const [id, , title, panel] of deepHistory) {
    await menu(page).click()
    await page.getByRole("dialog", { name: "导航" }).getByText(title, { exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/mobile/history/opencode/ses_mobile_${id}$`))
    await expect(page.getByRole("button", { name: "研究内容" })).toHaveAttribute("aria-pressed", "true")
    await page.getByRole("button", { name: "研究结果" }).click()
    const results = page.getByRole("navigation", { name: panel, exact: true })
    await expect(results).toBeVisible()
    await expectCompactTeam(page)
    await results.getByRole("button", { name: "文件", exact: true }).click()
    if (id === "mstock") {
      await expect(page.getByText("20-comparison-report.md", { exact: true }).first()).toBeVisible()
      const downloading = page.waitForEvent("download")
      await page.getByRole("button", { name: "下载", exact: true }).first().click()
      expect((await downloading).suggestedFilename()).toBe("20-comparison-report.md")
    }
    await expect(page.getByRole("button", { name: "做同款" })).toHaveCount(0)
    await expect(page.getByRole("textbox")).toHaveCount(0)
  }
  expect(calls.agents).toEqual([])
  expect(calls.queries).toEqual([])
  expect(calls.researchWrites).toEqual([])
})

for (const [name, agent] of [["灵犀", "build"], ["AI+推荐", "shoppers-pro/shoppers-pro-quick"]]) {
  test(`mobile sends with the existing ${name} agent`, async ({ page }) => {
    const calls = await setup(page)
    await page.goto("/mobile")
    const input = page.getByRole("textbox", { name: "请输入您想知道的内容" })
    await expect(input).toBeVisible()
    if (name !== "灵犀") {
      await page.getByRole("button", { name: "选择助手" }).click()
      await page.getByRole("menuitem", { name, exact: true }).click()
    }
    await input.fill("检查手机助手路由")
    await page.getByRole("button", { name: "发送", exact: true }).click()
    await expect.poll(() => calls.agents).toEqual([agent])
  })
}

test("DeepLens shares the mobile model picker, accepts an image-only first message and keeps its agent for follow-ups", async ({ page }) => {
  const calls = await setup(page, { skills: true, vision: true })
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto("/mobile")
  const model = page.getByRole("button", { name: "选择模型" })
  await model.click()
  await page.getByRole("menuitem", { name: "Kimi", exact: true }).hover()
  await page.getByRole("menuitemradio", { name: "Kimi 测试模型" }).click()
  await page.getByRole("button", { name: "选择助手" }).click()
  const lensOption = page.getByRole("menuitem", { name: "拍照即懂", exact: true })
  const portrait = lensOption.locator("img")
  await expect(portrait).toHaveAttribute("src", /deeplens[^/]*\.svg$/)
  const portraitURL = await portrait.evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    return img.getAttribute("src")!
  })
  await lensOption.click()
  await expect(page.getByRole("button", { name: "选择助手" })).toHaveText("拍照即懂")
  const greeting = page.locator(".di-mobile-greeting")
  await expect(greeting.locator("img")).toHaveAttribute("src", portraitURL)
  await expect(greeting.getByText("您好，我是")).toHaveCSS("font-size", "14px")
  await expect(greeting.getByRole("heading")).toHaveCSS("font-size", "28px")
  await expect(greeting.locator("p")).toHaveCSS("font-size", "14px")
  expect(await greeting.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  const input = page.getByRole("textbox", { name: "上传图片开始解读" })
  await input.fill("先检查空图片状态")
  await expect(page.getByText("请先添加图片")).toBeVisible()
  const send = page.getByRole("button", { name: "发送", exact: true })
  await expect(send).toBeDisabled()
  await expect(model).toContainText("Kimi 测试模型")
  await model.click()
  await page.getByRole("menuitem", { name: "GLM", exact: true }).hover()
  await page.getByRole("menuitemradio", { name: "GLM 测试模型" }).click()
  await expect(model).toContainText("GLM 测试模型")
  const file = page.locator('input[type="file"][accept]')
  await file.setInputFiles({ name: "not-an-image.pdf", mimeType: "application/pdf", buffer: Buffer.from("test") })
  await expect(page.getByText("not-an-image.pdf")).toHaveCount(0)
  await input.fill("")
  await file.setInputFiles({
    name: "photo.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPVkAAAAASUVORK5CYII=", "base64"),
  })
  await expect(send).toBeEnabled()
  await send.click()
  await expect.poll(() => calls.agents).toEqual([lens])
  expect(calls.queries[0]).toMatchObject({ agentType: "deeplens", query: "请解读上传的图片" })
  expect(calls.uploads).toHaveLength(1)
  expect(calls.promptRequests[0].model).toMatchObject({ providerID: "alibaba-cn", modelID: "glm-5.2" })
  expect(calls.promptRequests[0].system).toContain("deeplens-brief 安装目录只读")
  expect(calls.promptRequests[0].parts).toContainEqual(expect.objectContaining({ type: "file", mime: "image/png" }))
  await expect(page.getByText("这是手机端流式回复测试。")).toBeVisible()
  await expect(page.locator('.di-mobile-turn[data-speaker="assistant"] header img')).toHaveAttribute("src", portraitURL)
  await expect(page.locator(".di-mobile-download")).toHaveCount(0)
  await page.getByRole("textbox", { name: "请输入您想知道的内容" }).fill("把表格单独列一下")
  await send.click()
  await expect.poll(() => calls.agents).toEqual([lens, lens])
})

test("mobile quick research uses OpenCode and only shows its deliverable reports", async ({ page }) => {
  const calls = await setup(page, { skills: true })
  await page.goto("/mobile")
  await page.getByRole("button", { name: "选择助手" }).click()
  await page.getByRole("menuitem", { name: "深度洞察", exact: true }).click()
  await page.getByRole("textbox", { name: "请输入您想知道的内容" }).fill("研究移动通信行业")
  await page.getByRole("button", { name: "发送", exact: true }).click()
  await expect.poll(() => calls.agents).toEqual([quickResearch])
  expect(calls.promptRequests[0].system).toContain("deepinsight-brief 安装目录只读")
  await expect(page.getByRole("button", { name: "50-report.md" })).toBeVisible()
  await expect(page.getByRole("button", { name: "10-requirements.md" })).toHaveCount(0)
  expect(calls.researchWrites).toEqual([])
})
