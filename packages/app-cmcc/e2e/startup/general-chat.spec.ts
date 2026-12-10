import { expect, test } from "@playwright/test"
import { setupGeneralChat } from "./general-chat.fixture"
import { homeDirectory, homeTeam } from "./home-fixture"
import { checkBurst, observeReplyPaints, replyBurst } from "./reply-pacing.fixture"
import { expectWorkspaceDrag } from "../utils/workspace-resize"

test.use({ locale: "zh-CN" })
const baseline = process.env.CMCC_CHAT_BASELINE === "1"
const titlePrefix = "整理研究材料与分析步骤吧"

for (const width of [1440, 390]) {
  test(`general chat presentation at ${width}`, async ({ page, baseURL }, info) => {
    await page.setViewportSize({ width, height: 900 })
    const data = await setupGeneralChat(page, { turns: 1 })
    data.session.title = `${titlePrefix}，并核对引用来源`
    await page.goto(data.href(baseURL!))
    await expect(page.locator('[data-component="session-composer"]')).toBeVisible()
    if (width < 760) {
      await page.getByRole("button", { name: "隐藏左栏" }).click()
      await expect
        .poll(() =>
          page.locator('aside[aria-label="CMCC conversations"]').evaluate((el) => el.getBoundingClientRect().width),
        )
        .toBeLessThanOrEqual(1)
    }
    await expect(page.locator('[data-timeline-part-id="answer-0-text"] table')).toBeVisible()
    if (width >= 760) {
      const messageWidths = await page.locator('.cmcc-chat-message[data-speaker="user"]').first().evaluate((element) => {
        const message = element.getBoundingClientRect()
        const sessionTurn = element.parentElement?.getBoundingClientRect()
        return { message: message.width, sessionTurn: sessionTurn?.width ?? 0 }
      })
      expect(messageWidths.message).toBeCloseTo(messageWidths.sessionTurn, 0)
    }
    const scroll = page
      .locator(".scroll-view__viewport")
      .filter({ has: page.locator('[data-timeline-part-id="answer-0-text"]') })
    await scroll.evaluate((node) => {
      node.scrollTop = 0
    })
    const metrics = await page.evaluate(() => ({
      readyMs: performance.getEntriesByName("general-chat-ready")[0]?.startTime,
      nodes: document.querySelectorAll("*").length,
      rows: document.querySelectorAll("[data-timeline-key]").length,
    }))
    console.log(JSON.stringify({ baseline, width, ...metrics }))
    await info.attach("general-chat-metrics", { body: JSON.stringify(metrics), contentType: "application/json" })
    await page.screenshot({ path: info.outputPath(baseline ? "before.png" : "after.png") })
    if (baseline) return
    await expect(page.locator('[data-cmcc-general-chat="true"]')).toHaveCount(1)
    const header = page.locator("[data-session-title]")
    const logo = header.getByAltText("移动智能 MobileAI", { exact: true })
    const title = header.locator('[data-slot="session-title-child"]')
    const desktop = width >= 768
    const workspace = page.locator('[data-session-workspace="classic"]')
    const more = (desktop ? workspace : header).getByRole("button", { name: "更多选项" })
    if (desktop) {
      await expect(page.locator("[data-workspace-title-host]")).toHaveCSS("height", "56px")
      await expect(header.getByRole("button", { name: "更多选项" })).toHaveCount(0)
      const row = page.locator("[data-workspace-conversation-row]").first()
      await expect(row).toHaveCSS("width", "800px")
      await expect(page.locator('[data-component="session-prompt-dock"]')).toHaveCSS("width", "800px")
      const body = (await row.boundingBox())!
      expect(body.x + body.width).toBeLessThan((await workspace.boundingBox())!.x)
    } else {
      await expect(header).toHaveCSS("height", "48px")
      await expect(more).toHaveCSS("background-color", "rgb(237, 244, 255)")
      await expect(more).toHaveCSS("color", "rgb(53, 102, 163)")
    }
    await expect.poll(() => logo.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
    await expect(title).toHaveText(`${titlePrefix}...`)
    await expect(title).toHaveAttribute("title", data.session.title)
    await expect(title).toHaveCSS("font-weight", "600")
    const bounds = await header.evaluate((el) => {
      const logo = el.querySelector("img")!.getBoundingClientRect()
      const title = el.querySelector('[data-slot="session-title-child"]')!.getBoundingClientRect()
      return { logo: logo.right, titleLeft: title.left, titleRight: title.right }
    })
    expect(bounds.logo).toBeLessThan(bounds.titleLeft)
    if (!desktop) expect(bounds.titleRight).toBeLessThan((await more.boundingBox())!.x)
    await more.click()
    await expect(page.getByRole("menuitem", { name: "重命名", exact: true })).toBeVisible()
    await page.keyboard.press("Escape")
    await title.click()
    await expect(title).toHaveValue(data.session.title)
    await title.press("Escape")
    await expect(page.getByAltText("灵犀", { exact: true })).toHaveCount(1)
    await expect(page.getByAltText("用户", { exact: true })).toHaveCount(1)
    await expect(page.locator('[data-action="prompt-model-variant"]')).toHaveCount(0)
    await expect(page.getByRole("button", { name: "查看上下文用量" })).toHaveCount(0)
    await expect(page.locator('[data-action="prompt-submit"]')).toHaveCSS("border-radius", "50%")
    expect(data.errors).toEqual([])
  })
}

test("retains native controls outside general chat", async ({ page, baseURL }) => {
  const data = await setupGeneralChat(page, { agentType: "deepcampaign", turns: 1 })
  await page.goto(data.href(baseURL!))
  await expect(page.locator('[data-component="session-composer"]')).toBeVisible()
  await expect(page.locator('[data-cmcc-general-chat="true"]')).toHaveCount(0)
  await expect(page.locator("[data-session-title]")).toHaveCSS("height", "64px")
  await expect(page.locator("[data-session-title] img[src='/brand/mobileai-horizontal.svg']")).toHaveCount(0)
  await expect(page.getByAltText("灵犀", { exact: true })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "查看上下文用量" })).toBeVisible()
  await expect(page.locator('[data-action="prompt-model-variant"]')).toBeVisible()
  await expect(page.locator('[data-action="prompt-submit"]')).toHaveCSS("width", "36px")
})

for (const width of [1440, 1024, 390]) {
  test(`detail composer focuses without changing its controls at ${width}`, async ({ page, baseURL }, info) => {
    await page.setViewportSize({ width, height: 900 })
    const data = await setupGeneralChat(page, { turns: 1, agentType: width === 1024 ? "deepcampaign" : undefined })
    await page.goto(data.href(baseURL!))
    const composer = page.locator('[data-component="session-composer"]')
    const editor = composer.getByRole("textbox")
    const more = composer.getByRole("button", { name: "打开更多操作" })
    const send = composer.locator('[data-action="prompt-submit"]')
    const model = composer.locator('[data-action="prompt-model"]')
    await expect(model).toBeVisible()
    const layout = await composer.evaluate((form) => {
      const frame = form.getBoundingClientRect()
      const available = form.closest('[data-component="prompt-attachment-drop"]')!.parentElement!.getBoundingClientRect()
      return {
        ratio: frame.width / available.width,
        offset: frame.x + frame.width / 2 - available.x - available.width / 2,
      }
    })
    expect(layout.ratio).toBeCloseTo(1, 2)
    expect(layout.offset).toBeCloseTo(0, 0)
    if (width < 768) {
      await page.getByRole("button", { name: "隐藏左栏" }).click()
      const before = (await composer.boundingBox())!
      await editor.click()
      await expect(editor).toBeFocused()
      expect((await composer.boundingBox())!.height).toBe(before.height)
      return
    }

    const border = "rgb(215, 221, 231)"
    await expect(composer).toHaveCSS("border-color", border)
    await expect(more.locator('[data-slot="icon-svg"]')).toHaveCSS("color", "rgb(37, 99, 235)")
    await expect(composer).toHaveCSS("height", "50px")
    await editor.hover()
    await expect(composer).not.toHaveAttribute("data-expanded", "")
    await expect(send).toBeDisabled()
    const leading = (await more.boundingBox())!
    const field = (await editor.boundingBox())!
    const modelBox = (await model.boundingBox())!
    expect(leading.x + leading.width).toBeLessThan(field.x)
    expect(field.x + field.width).toBeLessThan(modelBox.x)
    expect(Math.abs(leading.y + leading.height / 2 - field.y - field.height / 2)).toBeLessThanOrEqual(1)
    await composer.screenshot({ path: info.outputPath("detail-compact.png") })
    if (width === 1440) await page.screenshot({ path: info.outputPath("classic-composer-compact.png") })

    await more.click()
    await expect(more).toHaveAttribute("aria-expanded", "true")
    await expect(composer).not.toHaveAttribute("data-expanded", "")
    await more.click()
    if (width === 1440) {
      await editor.focus()
      await expect(editor).toBeFocused()
      await expect(composer).not.toHaveAttribute("data-expanded", "")
      await expect(composer).toHaveCSS("height", "50px")
    }
    await editor.click()
    await expect(editor).toBeFocused()
    await expect(composer).toHaveAttribute("data-expanded", "")
    await expect(composer).toHaveCSS("height", "118px")
    await expect(composer).toHaveCSS("border-color", border)
    await expect(composer).toHaveCSS("box-shadow", "none")
    const expandedField = (await editor.boundingBox())!
    expect(expandedField.y + expandedField.height).toBeLessThan((await more.boundingBox())!.y)
    await composer.screenshot({ path: info.outputPath("detail-expanded.png") })
    if (width === 1440) await page.screenshot({ path: info.outputPath("classic-composer-expanded.png") })
    await editor.fill("保留这段追问草稿")
    await expect(send).toBeEnabled()
    await page.locator("[data-session-title]").click()
    await expect(composer).toHaveCSS("height", "50px")
    await expect(editor).toHaveText("保留这段追问草稿")
    await expect(model).toBeVisible()
    if (width === 1440) {
      await editor.focus()
      await expect(composer).not.toHaveAttribute("data-expanded", "")
      await page.keyboard.insertText("继续")
      await expect(composer).toHaveAttribute("data-expanded", "")
      await expect(editor).toContainText("继续")
    }
    expect(data.errors).toEqual([])
  })
}

test("detail composer animates its height while keeping the actions anchored", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const data = await setupGeneralChat(page, { turns: 1 })
  await page.goto(data.href(baseURL!))
  const composer = page.locator('[data-component="session-composer"]')
  await expect(composer).toHaveCSS("height", "50px")

  const change = (expanded: boolean) =>
    composer.evaluate(async (form, open) => {
      const editor = form.querySelector<HTMLElement>('[data-component="prompt-input"]')!
      const submit = form.querySelector('[data-action="prompt-submit"]')!
      const read = () => ({
        height: form.getBoundingClientRect().height,
        actionsBottom: submit.getBoundingClientRect().bottom,
      })
      const before = read()
      if (open) {
        editor.focus({ preventScroll: true })
        editor.click()
      } else editor.blur()
      await Promise.resolve()
      const animation = form.getAnimations().find((item) =>
        item.effect instanceof KeyframeEffect && item.effect.getKeyframes().some((keyframe) => "height" in keyframe),
      )
      if (!animation) return { before, after: read() }
      animation.pause()
      animation.currentTime = 80
      const midway = read()
      animation.finish()
      return { before, midway, after: read() }
    }, expanded)

  await page.emulateMedia({ reducedMotion: "no-preference" })
  for (const expanded of [true, false]) {
    const { before, midway, after } = await change(expanded)
    expect(after.height).toBe(expanded ? 118 : 50)
    expect(midway?.height ?? 0).toBeGreaterThan(50)
    expect(midway?.height ?? 0).toBeLessThan(118)
    expect(midway!.actionsBottom).toBeCloseTo(before.actionsBottom, 0)
    expect(after.actionsBottom).toBeCloseTo(before.actionsBottom, 0)
  }
  await page.emulateMedia({ reducedMotion: "reduce" })
  for (const expanded of [true, false]) {
    const { midway, after } = await change(expanded)
    expect(midway).toBeUndefined()
    expect(after.height).toBe(expanded ? 118 : 50)
  }
  expect(data.errors).toEqual([])
})

test("general chat keeps its task plan dock", async ({ page, baseURL }) => {
  const data = await setupGeneralChat(page, { running: true, turns: 1 })
  await page.route("**/session/*/todo*", (route) => route.fulfill({ json: [
    { content: "通用对话任务计划", status: "in_progress", priority: "high" },
  ] }))
  await page.goto(data.href(baseURL!))
  data.events.push({ type: "todo.updated", properties: { sessionID: data.session.id, todos: [
    { content: "通用对话任务计划", status: "in_progress", priority: "high" },
  ] } })
  await expect(page.locator('[data-component="session-todo-dock"]')).toBeVisible()
  await expect(page.getByText("通用对话任务计划", { exact: true }).first()).toBeVisible()
  expect(data.errors).toEqual([])
})

test("code copy and wide table scrolling keep the conversation within its panel", async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  const data = await setupGeneralChat(page, { turns: 1 })
  const part = data.messages.at(-1)!.parts.find((item) => item.type === "text")!
  if (!("text" in part) || typeof part.text !== "string") throw new Error("Missing test text")
  part.text +=
    "\n\n| " +
    Array.from({ length: 12 }, (_, i) => `完整指标名称${i}`).join(" | ") +
    " |\n| " +
    Array(12).fill("---").join(" | ") +
    " |\n| " +
    Array(12).fill("需要核对的原始结果").join(" | ") +
    " |"
  await page.goto(data.href(baseURL!))
  const report = page.locator('[data-timeline-part-id="answer-0-text"]')
  await expect(report.locator("table")).toHaveCount(2)
  const table = report.locator("[data-markdown-table]").last()
  await table.scrollIntoViewIfNeeded()
  const sizes = await table.evaluate((el) => ({ client: el.clientWidth, scroll: el.scrollWidth }))
  expect(sizes.scroll).toBeGreaterThan(sizes.client)
  await table.evaluate((el) => {
    el.scrollLeft = 100
  })
  expect(await table.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  const code = report.locator('[data-component="markdown-code"]')
  await code.scrollIntoViewIfNeeded()
  await code.hover()
  await code.locator('[data-slot="markdown-copy-button"]').click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("print(sum(rows))")
  const scroll = page.locator(".scroll-view__viewport").filter({ has: report })
  expect(await scroll.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  expect(data.errors).toEqual([])
})

for (const reduced of [false, true]) {
  test(`PC paces live reply bursts, reduced motion: ${reduced}`, async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" })
    const data = await setupGeneralChat(page, { turns: 1, running: true })
    const answer = data.messages.at(-1)!
    const part = answer.parts.find((p) => p.type === "text")
    if (!part || !("text" in part)) throw new Error("Missing answer text")
    answer.parts.splice(0, answer.parts.length, part)
    part.text = ""
    const completed = { ...answer.info.time }
    Object.assign(answer.info.time, { completed: undefined })
    await observeReplyPaints(page, '[data-timeline-part-id="answer-0-text"] [data-component="markdown"]')
    await page.goto(data.href(baseURL!))
    await expect(page.locator('[data-component="session-composer"]')).toBeVisible()
    const delta = { type: "message.part.delta", properties: {
      sessionID: data.session.id, messageID: answer.info.id, partID: part.id, field: "text", delta: replyBurst,
    } }
    data.events.push(
      { type: "message.updated", properties: { info: { ...answer.info, finish: undefined, time: { created: 1001 } } } },
      { type: "message.part.updated", properties: { part: { ...part } } },
      delta,
    )
    await checkBurst(page, 448, !reduced)
    Object.assign(answer.info.time, completed)
    data.events.push(delta, { type: "message.updated", properties: { info: answer.info } })
    await checkBurst(page, 896, !reduced)

    part.text = replyBurst + replyBurst
    await page.reload()
    await checkBurst(page, 896, "history")
  })
}

test("streaming preserves manual scroll position and the stop button still aborts", async ({ page, baseURL }) => {
  const data = await setupGeneralChat(page, { turns: 3, running: true })
  const part = data.messages.at(-1)!.parts.find((item) => item.type === "text")!
  if (!("text" in part) || typeof part.text !== "string") throw new Error("Missing test text")
  // Parts are ordered by ID: this is the streaming answer after the last tool.
  part.id = "answer-2-z-final"
  await page.goto(data.href(baseURL!))
  const stop = page.locator('[data-action="prompt-submit"]')
  await expect(stop).toHaveAttribute("data-send-mode", "stop")
  const region = page
    .locator(".scroll-view__viewport")
    .filter({ has: page.locator('[data-timeline-row="AssistantPart"]') })
  await region.hover({ position: { x: 8, y: 100 } })
  await page.mouse.wheel(0, -5000)
  await expect.poll(() => region.evaluate((el) => el.scrollTop)).toBeLessThan(80)
  const before = await region.evaluate((el) => el.scrollHeight)
  part.text += "\n\n" + Array(20).fill("这是后续流式追加的内容。\n\n").join("")
  data.events.push({ type: "message.part.updated", properties: { part } })
  await expect.poll(() => region.evaluate((el) => el.scrollHeight)).toBeGreaterThan(before)
  expect(await region.evaluate((el) => el.scrollTop)).toBeLessThan(80)
  await stop.click()
  await expect.poll(data.aborts).toBe(1)
  await expect(stop).toHaveAttribute("data-send-mode", "send")
  await expect(stop).toBeDisabled()
  expect(data.errors).toEqual([])
})

test("sending preserves the configured reasoning variant even when its selector is hidden", async ({
  page,
  baseURL,
}) => {
  const data = await setupGeneralChat(page, { turns: 1 })
  let submitted: Record<string, unknown> | undefined
  await page.route(`**/session/${data.session.id}/prompt_async*`, async (route) => {
    submitted = route.request().postDataJSON()
    await route.fulfill({ status: 204 })
  })
  await page.goto(data.href(baseURL!))
  await expect(page.locator('[data-action="prompt-model-variant"]')).toHaveCount(0)
  const send = page.locator('[data-action="prompt-submit"]')
  await expect(send).toBeDisabled()
  await page.locator('[data-component="prompt-input"]').fill("保留已有推理配置")
  await expect(send).toBeEnabled()
  await send.click()
  await expect.poll(() => submitted?.variant).toBe("high")
  expect(submitted?.agent).toBe("build")
  expect(JSON.stringify(submitted?.parts)).toContain("保留已有推理配置")
})

test("large histories remain virtualized", async ({ page, baseURL }, info) => {
  const data = await setupGeneralChat(page, { turns: 100 })
  await page.goto(data.href(baseURL!))
  await expect(page.locator('[data-timeline-part-id="answer-99-text"]')).toBeVisible()
  const metrics = await page.evaluate(() => ({
    nodes: document.querySelectorAll("*").length,
    rows: document.querySelectorAll("[data-timeline-key]").length,
  }))
  expect(metrics.rows).toBeLessThan(50)
  await info.attach("large-history-metrics", { body: JSON.stringify(metrics), contentType: "application/json" })
  expect(data.errors).toEqual([])
})

test("a linked message lands below the compact header and a 12-character title stays intact", async ({ page, baseURL }) => {
  const data = await setupGeneralChat(page, { turns: 5 })
  data.session.title = titlePrefix
  const target = "message-msg_chat_1_user"
  await page.goto(`${data.href(baseURL!)}#${target}`)
  const header = page.locator("[data-session-title]")
  await expect(header.getByRole("heading")).toHaveText(titlePrefix)
  await expect.poll(() => header.evaluate((el, id) => {
    const message = document.getElementById(id)?.getBoundingClientRect()
    const viewport = (el.closest(".scroll-view__viewport") ?? document.getElementById(id)?.closest(".scroll-view__viewport"))?.getBoundingClientRect()
    return !!message && !!viewport && message.top >= el.getBoundingClientRect().bottom && message.bottom <= viewport.bottom
  }, target)).toBe(true)
})

test("classic workspace stays under the title and keeps the existing menu in both states", async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const data = await setupGeneralChat(page, { agentType: "lingxi", turns: 1 })
  await page.goto(data.href(baseURL!))
  const title = page.locator("[data-workspace-title-host]")
  const panel = page.locator('[data-session-workspace="classic"]')
  const more = panel.locator("[data-workspace-actions]").getByRole("button", { name: "更多选项" })
  const editor = page.locator('[data-component="prompt-input"]')
  const plan = panel.locator('[data-workspace-tab="plan"]')
  const selected = panel.locator("[data-workspace-tab][data-selected]")
  await expect(panel).toHaveAttribute("data-collapsed", "")
  await expect(selected).toHaveCount(0)
  await expect(plan).toHaveAttribute("aria-pressed", "false")
  await expect(panel.getByRole("separator", { name: "调整工作区宽度" })).toHaveCount(0)
  await expect(more).toBeVisible()
  const original = await more.elementHandle()
  await editor.fill("保留未发送的内容")
  const belowTitle = async () => {
    const header = await title.boundingBox()
    const workspace = await panel.boundingBox()
    return !!(header && workspace && workspace.y >= header.y + header.height && header.x + header.width > workspace.x)
  }
  await expect.poll(belowTitle).toBe(true)
  await more.click()
  await page.getByRole("menuitem", { name: "重命名", exact: true }).click()
  const titleEditor = title.locator("input")
  await expect(titleEditor).toBeFocused()
  await titleEditor.press("Escape")
  await page.screenshot({ path: info.outputPath("classic-title-collapsed.png") })
  await plan.click()
  await expect(selected).toHaveAttribute("data-workspace-tab", "plan")
  await expect(plan).toHaveAttribute("aria-pressed", "true")
  await expect.poll(belowTitle).toBe(true)
  expect(await original!.evaluate((element) => element.isConnected)).toBe(true)
  await more.click()
  await page.getByRole("menuitem", { name: /^分享/ }).click()
  await expect(page.getByText("发布到网页", { exact: true })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByText("发布到网页", { exact: true })).not.toBeVisible()
  const resized = await expectWorkspaceDrag(page, panel)
  await panel.getByRole("button", { name: "收起工作区" }).click()
  await expect(panel).toHaveAttribute("data-collapsed", "")
  await expect(selected).toHaveCount(0)
  await expect(plan).toBeFocused()
  await plan.click()
  await expect.poll(() => panel.evaluate((element) => Math.round(element.getBoundingClientRect().width))).toBe(resized)
  await expect(editor).toHaveText("保留未发送的内容")
  await page.screenshot({ path: info.outputPath("classic-title-expanded.png") })
  expect(data.errors).toEqual([])
})

test("switching classic history never duplicates the title or workspace menu", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1634, height: 987 })
  const data = await setupGeneralChat(page, { agentType: "lingxi", turns: 1 })
  const second = { ...data.session, id: "ses_other_classic_chat", title: "另一条灵犀对话" }
  await page.route("**/api/dockapi/sessions", (route) =>
    route.fulfill({
      json: {
        code: 200,
        data: [data.session, second].map((session) => ({
          id: session.id,
          agentType: "lingxi",
          title: session.title,
          query: session.title,
          directoryPath: session.directory,
          openCodeSessionId: session.id,
          openCodeSession: session,
          openCodeStatus: { type: "idle" },
          createdAt: "2026-09-22T00:00:00Z",
          updatedAt: "2026-09-22T00:00:00Z",
        })),
      },
    }),
  )
  await page.route(`**/session/${second.id}`, (route) => route.fulfill({ json: second }))
  await page.route(`**/session/${second.id}/message*`, (route) => route.fulfill({ json: [] }))
  await page.addInitScript(() => {
    new MutationObserver(() => {
      const titles = document.querySelectorAll("[data-session-title]").length
      const menus = document.querySelectorAll("[data-workspace-actions] button").length
      if (titles > 1 || menus > 1) document.documentElement.dataset.duplicateWorkspace = `${titles} titles, ${menus} menus`
    }).observe(document, { childList: true, subtree: true })
  })
  const firstURL = data.href(baseURL!)
  const title = page.locator("[data-workspace-title-host] [data-session-title]")
  await page.goto(firstURL)
  await expect(title).toHaveCount(1)
  for (let i = 0; i < 8; i++) {
    for (const href of [firstURL.replace(data.session.id, second.id), firstURL]) {
      await page.evaluate((path) => {
        const a = document.createElement("a")
        a.href = path
        document.body.append(a)
        a.click()
        a.remove()
      }, href)
      await page.waitForURL(`**${href}`)
      await title.first().waitFor()
    }
  }
  await expect(title).toHaveCount(1)
  await expect(page.locator("[data-workspace-actions] button")).toHaveCount(1)
  expect(await page.locator("html").getAttribute("data-duplicate-workspace")).toBeNull()
  expect(data.errors).toEqual([])
})

test("first opening classic history after research keeps one header and its conversation layout", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1634, height: 987 })
  const data = await setupGeneralChat(page, { agentType: "deepinsight", turns: 2 })
  const research = {
    ...data.session,
    id: "ses_research_before_classic_history",
    agent: "deepinsight/deepinsight-team-lead",
    title: "深度研究历史布局对照",
  }
  await page.route("**/api/dockapi/sessions", (route) => route.fulfill({
    json: {
      code: 200,
      data: [research, data.session].map((session) => ({
        id: session.id,
        agentType: "deepinsight",
        title: session.title,
        query: session.title,
        directoryPath: session.directory,
        openCodeSessionId: session.id,
        openCodeSession: session,
        openCodeStatus: { type: "idle" },
        createdAt: "2026-09-22T00:00:00Z",
        updatedAt: "2026-09-22T00:00:00Z",
      })),
    },
  }))
  await page.route(`**/session/${research.id}*`, (route) => {
    if (route.request().isNavigationRequest() || new URL(route.request().url()).pathname !== `/session/${research.id}`)
      return route.fallback()
    return route.fulfill({ json: research })
  })
  await page.route(`**/session/${research.id}/message*`, (route) => route.fulfill({ json: [] }))
  await page.goto(data.href(baseURL!).replace(data.session.id, research.id))
  const root = page.locator("[data-session-conversation-page]")
  await expect(root.locator(".cmcc-page-brandbar")).toBeVisible()
  const sidebar = page.locator('aside[aria-label="CMCC conversations"]')
  await sidebar.getByText(data.session.title, { exact: true }).first().click()
  await expect(root.locator('[data-session-workspace="classic"]')).toHaveAttribute("data-collapsed", "")
  await expect(root.getByAltText("移动智能 MobileAI", { exact: true })).toHaveCount(1)
  await sidebar.getByRole("button", { name: "隐藏左栏", exact: true }).click()
  const row = root.locator('[data-timeline-row="UserMessage"]').first()
  const bubble = row.locator('[data-slot="user-message-text"]')
  await expect(row).toBeVisible()

  // Recreate the stale page markers observed while the classic panel and messages are already mounted.
  await root.evaluate((element) => {
    element.classList.remove("cmcc-general-chat")
    element.removeAttribute("data-cmcc-general-chat")
    const frame = element.querySelector("[data-classic-workspace-frame]")
    frame?.removeAttribute("data-classic-workspace-frame")
    frame?.querySelector("[data-classic-workspace-conversation]")?.removeAttribute("data-classic-workspace-conversation")
  })
  await expect(row).toHaveCSS("width", "800px")
  await expect(root.locator('[data-component="session-prompt-dock"]')).toHaveCSS("width", "800px")
  await expect(bubble).toHaveCSS("background-color", "rgb(68, 117, 207)")
  expect(data.errors).toEqual([])
})

for (const [agentType, width] of [["lingxi", 1634], ["lingxi", 1440], ["lingxi", 1024], ["deepinsight", 1634]] as const) {
  test(`general history geometry is stable while classifying and reopening ${agentType} at ${width}`, async ({
    page, baseURL,
  }) => {
    await page.setViewportSize({ width, height: 987 })
    const data = await setupGeneralChat(page, { agentType, turns: 1 })
    const classification = Promise.withResolvers<void>()
    await page.route("**/api/dockapi/sessions", async (route) => {
      await classification.promise
      await route.fallback()
    })
    const userRow = '[data-timeline-row="UserMessage"]'
    const dock = '[data-component="session-prompt-dock"]'
    const composer = '[data-component="session-composer"]'
    const geometry = () => page.evaluate((selectors) => selectors.map((selector) => {
      const candidate = document.querySelector(selector)
      if (!candidate) return null
      const { x, width } = candidate.getBoundingClientRect()
      return { x: Math.round(x), width: Math.round(width) }
    }), [userRow, dock, composer])
    const panel = page.locator('[data-session-workspace="classic"]')
    const url = data.href(baseURL!)
    let pending: Awaited<ReturnType<typeof geometry>>
    try {
      await page.goto(url)
      await expect(page.locator(composer)).toBeVisible()
      await expect(page.locator(userRow)).toBeVisible()
      await expect(panel).toHaveCount(0)
      pending = await geometry()
    } finally {
      classification.resolve()
    }
    await expect(panel).toHaveAttribute("data-collapsed", "")
    await expect.poll(geometry).toEqual(pending)
    if (width >= 1440) await expect(page.locator(dock)).toHaveCSS("width", "800px")
    expect(pending[0]).toEqual(pending[1])

    const sidebar = page.locator('aside[aria-label="CMCC conversations"]')
    await sidebar.locator("nav").getByRole("button", { name: "新对话", exact: true }).click()
    await page.waitForURL(/\/new-session/)
    await sidebar.getByText(data.session.title, { exact: true }).first().click()
    await page.waitForURL(`**${url}`)
    await expect(panel).toHaveAttribute("data-collapsed", "")
    await expect.poll(geometry).toEqual(pending)
    expect(data.errors).toEqual([])
  })
}

test("an unbound desktop session does not keep the provisional classic layout", async ({ page, baseURL }) => {
  const data = await setupGeneralChat(page, { turns: 1 })
  await page.route("**/api/dockapi/sessions", (route) => route.fulfill({ json: { code: 200, data: [] } }))
  await page.goto(data.href(baseURL!))
  await expect(page.getByRole("button", { name: "展开右栏", exact: true })).toBeVisible()
  await expect(page.locator("[data-workspace-pending], [data-classic-workspace-frame]")).toHaveCount(0)
  expect(data.errors).toEqual([])
})

test("tool records retain details and the right panel stays usable", async ({ page, baseURL }, info) => {
  const data = await setupGeneralChat(page, { turns: 1 })
  await page.goto(data.href(baseURL!))
  const tool = page.locator('[data-timeline-part-id="answer-0-tool"]')
  await page.getByRole("button", { name: "已完成思考" }).click()
  await tool.scrollIntoViewIfNeeded()
  const trigger = tool.locator('[data-slot="collapsible-trigger"]')
  if (await trigger.getAttribute("aria-expanded") !== "true") await trigger.click()
  await expect(tool.locator('[data-slot="bash-pre"]')).toContainText("检查完成")
  await expect(tool.locator('.tool-collapsible')).toHaveCSS("border-radius", "8px")
  const workspace = page.locator('[data-session-workspace="classic"]')
  await expect(workspace).toHaveAttribute("data-collapsed", "")
  await workspace.getByRole("button", { name: "计划", exact: true }).click()
  await expect(workspace.getByRole("button", { name: "收起工作区" })).toBeVisible()
  await page.screenshot({ path: info.outputPath("tools-and-panels.png") })
  expect(data.errors).toEqual([])
})

test("answered questions keep the process palette, aligned rows and folding", async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const data = await setupGeneralChat(page, { agentType: "shoppers-pro", agent: "shoppers-pro/shoppers-pro-quick", turns: 1 })
  const tool = data.messages.at(-1)!.parts.find((part) => part.type === "tool")
  if (!tool || !("state" in tool) || !tool.state) throw new Error("Missing fixture tool")
  const questions = ["这台相机主要在什么场景下使用？", "预算大概在哪个区间？", "你偏好的机身形态？"]
  const answers = [["自己日常记录"], ["6000–12000"], ["越轻越好", "希望旅行时便于随身携带。".repeat(12)]]
  Object.assign(tool, {
    tool: "question",
    state: { ...tool.state, input: { questions: questions.map((question) => ({ question, header: question, options: [] })) }, metadata: { answers } },
  })
  await page.goto(data.href(baseURL!))
  const card = page.locator("[data-answered-question] .tool-collapsible")
  const trigger = card.getByRole("button")
  const title = trigger.locator('[data-slot="basic-tool-tool-title"]')
  const body = card.locator('[data-component="question-answers"]')
  const prompts = body.locator('[data-slot="question-text"]')
  const values = body.locator('[data-slot="answer-text"]')
  await expect(trigger).toHaveAttribute("aria-expanded", "true")
  await expect(prompts).toHaveText(questions)
  await expect(values).toHaveText(answers.map((value) => value.join(", ")))
  await expect(card).toHaveCSS("background-color", "rgb(245, 245, 246)")
  await expect(prompts.first()).toHaveCSS("color", "rgb(102, 104, 110)")
  await expect(values.first()).toHaveCSS("color", "rgb(56, 58, 64)")
  await expect(prompts.first()).toHaveCSS("font-size", "13px")
  await expect(values.first()).toHaveCSS("font-size", "14px")
  await expect(values.first()).toHaveCSS("font-weight", "500")
  expect((await title.boundingBox())!.x).toBeCloseTo((await prompts.first().boundingBox())!.x, 0)
  expect((await values.first().boundingBox())!.x).toBeCloseTo((await card.boundingBox())!.x + 17, 0)
  expect(await body.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await card.screenshot({ path: info.outputPath("answered-questions.png") })
  await trigger.click()
  await expect(body).toBeHidden()
  await expect(card).toHaveCSS("background-color", "rgb(245, 245, 246)")
  await trigger.press("Enter")
  await expect(values.last()).toBeVisible()
  data.events.push({ type: "question.asked", properties: {
    id: "pending-camera", sessionID: data.session.id,
    questions: [{ header: "镜头", question: "需要可换镜头吗？", options: [{ label: "需要", description: "可换镜头" }] }],
  } })
  const pending = page.locator('[data-component="dock-prompt"][data-kind="question"]')
  await expect(pending.getByRole("radio", { name: /需要/ })).toBeVisible()
  await expect(pending.locator("[data-answered-question]")).toHaveCount(0)
  expect(data.errors).toEqual([])
})

test("desktop classic conversations fold the process, not the final answer", async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const data = await setupGeneralChat(page, { turns: 1 })
  const parts = data.messages.at(-1)!.parts
  const tool = parts[0]!
  const answer = parts[1]!
  parts.splice(
    0, parts.length,
    { ...answer, id: "part-01", text: "先检查输入材料。" },
    { ...tool, id: "part-02" },
    { ...answer, id: "part-03", text: "工作目录已建好，开始核对。" },
    { ...tool, id: "part-04", callID: "call-next" },
    { ...answer, id: "part-05", text: "## 研究结论\n\n这是保留在思考区之外的正式回答。" },
  )
  await page.goto(data.href(baseURL!))
  const thinking = page.getByRole("button", { name: "已完成思考" })
  const body = page.locator(".cmcc-chat-progress-body")
  const finalAnswer = page.locator('[data-timeline-part-id="part-05"]')
  await expect(thinking).toHaveAttribute("aria-expanded", "false")
  await expect(finalAnswer.getByText("研究结论")).toBeVisible()
  await thinking.click()
  await expect(thinking).toHaveAttribute("aria-expanded", "true")
  await expect(body.getByText("工作目录已建好，开始核对。")).toBeVisible()
  await expect(body.locator(".tool-collapsible").first()).toHaveCSS("background-color", "rgb(245, 245, 246)")
  await expect(body.locator('[data-timeline-part-id="part-05"]')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath("classic-progress.png") })
  await thinking.click()
  await expect(thinking).toHaveAttribute("aria-expanded", "false")
  await expect(body).toHaveCount(0)
  await expect(finalAnswer.getByText("研究结论")).toBeVisible()
  await thinking.click()
  await expect(body.getByText("先检查输入材料。")).toBeVisible()
  expect(data.errors).toEqual([])
})

for (const turns of [1, 8]) {
  test(`completed classic progress keeps its position ${turns === 1 ? "without overflow" : "near the bottom"}`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const data = await setupGeneralChat(page, {
      agentType: "deepinsight",
      agent: "deepinsight/deepinsight-quick",
      turns,
    })
    const parts = data.messages.at(-1)!.parts
    const [tool, answer] = parts.splice(0)
    parts.push(
      ...Array.from({ length: turns === 1 ? 30 : 18 }, (_, index) => ({
        ...tool!,
        id: `part-tool-${index}`,
        callID: `call-tool-${index}`,
      })),
      { ...answer!, id: "part-z-answer", text: "这是正式回复。".repeat(turns === 1 ? 2 : 40) },
    )
    await page.goto(data.href(baseURL!))
    const thinking = page.getByRole("button", { name: "已完成思考", exact: true }).last()
    await expect(thinking).toHaveAttribute("aria-expanded", "false")
    const viewport = page.locator(".scroll-view__viewport").filter({ has: thinking })
    const position = () =>
      thinking.evaluate((button) => {
        const root = button.closest<HTMLElement>(".scroll-view__viewport")!
        return {
          top: root.scrollTop,
          height: root.scrollHeight,
          clientHeight: root.clientHeight,
          remaining: root.scrollHeight - root.clientHeight - root.scrollTop,
          buttonTop: button.getBoundingClientRect().top - root.getBoundingClientRect().top,
        }
      })
    await expect.poll(async () => (await position()).remaining).toBeLessThanOrEqual(2)
    if (turns === 1) {
      const collapsed = await position()
      expect(collapsed.height).toBe(collapsed.clientHeight)
    } else {
      await viewport.hover({ position: { x: 8, y: 100 } })
      await page.mouse.wheel(0, -40)
      await expect.poll(async () => Math.abs((await position()).remaining - 40)).toBeLessThanOrEqual(2)
    }
    await expect(thinking).toBeInViewport({ ratio: 1 })
    const before = await position()

    await thinking.click()
    await expect(thinking).toHaveAttribute("aria-expanded", "true")
    await expect.poll(async () => (await position()).height - before.height).toBeGreaterThan(600)
    expect((await position()).top).toBeCloseTo(before.top, 0)
    expect((await position()).buttonTop).toBeCloseTo(before.buttonTop, 0)

    await thinking.press("Space")
    await expect(thinking).toHaveAttribute("aria-expanded", "false")
    await expect.poll(async () => (await position()).height).toBe(before.height)
    expect((await position()).top).toBeCloseTo(before.top, 0)
    expect((await position()).buttonTop).toBeCloseTo(before.buttonTop, 0)
    expect(data.errors).toEqual([])
  })
}

test("live classic progress follows within twelve lines and folds when the answer starts", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const data = await setupGeneralChat(page, { turns: 1, running: true })
  const reply = data.messages.at(-1)!
  const [tool, answer] = reply.parts.splice(0)
  reply.parts.push({ ...answer!, id: "answer-0-before", text: "先核对数据。" }, tool!)
  Object.assign(reply.info, { finish: undefined, time: { created: 1001 } })
  await page.goto(data.href(baseURL!))
  const toggle = page.getByRole("button", { name: "正在思考", exact: true })
  const viewport = page.locator(".cmcc-chat-progress-viewport")
  const metrics = () => viewport.evaluate((el) => ({
    lines: el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
    top: el.scrollTop,
    remaining: el.scrollHeight - el.clientHeight - el.scrollTop,
    total: el.scrollHeight,
  }))
  await expect(toggle).toHaveAttribute("aria-expanded", "true")
  await expect(viewport.getByText("先核对数据。", { exact: true })).toHaveCSS("line-height", "24px")
  expect((await metrics()).lines).toBeLessThan(12)
  const appendTools = (start: number, count: number) => {
    for (let i = start; i < start + count; i++) {
      data.events.push({ type: "message.part.updated", properties: {
        part: { ...tool, id: `part-live-${i}`, callID: `call-live-${i}` },
      } })
    }
  }
  appendTools(10, 18)
  await expect.poll(async () => (await metrics()).lines).toBe(12)
  await expect.poll(async () => (await metrics()).remaining).toBeLessThanOrEqual(2)
  await viewport.hover()
  await page.mouse.wheel(0, -200)
  await expect.poll(async () => (await metrics()).remaining).toBeGreaterThan(100)
  const before = await metrics()
  appendTools(28, 2)
  await expect.poll(async () => (await metrics()).total).toBeGreaterThan(before.total)
  expect((await metrics()).top).toBeCloseTo(before.top, 0)
  await page.mouse.wheel(0, 2000)
  await expect.poll(async () => (await metrics()).remaining).toBeLessThanOrEqual(2)
  const pinned = await metrics()
  appendTools(30, 2)
  await expect.poll(async () => (await metrics()).total).toBeGreaterThan(pinned.total)
  await expect.poll(async () => (await metrics()).remaining).toBeLessThanOrEqual(2)
  data.events.push({ type: "message.part.updated", properties: { part: { ...answer, id: "part-result", text: "正式回复" } } })
  const finished = page.getByRole("button", { name: "已完成思考" })
  await expect(finished).toHaveAttribute("aria-expanded", "false")
  await expect(viewport).toHaveCount(0)
  await expect(page.getByText("正式回复", { exact: true })).toBeVisible()
  await finished.click()
  await expect(viewport).toHaveCSS("max-height", "none")
  expect(data.errors).toEqual([])
})

test("stopping a live classic turn folds its progress without waiting for an answer", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const data = await setupGeneralChat(page, { turns: 1, running: true })
  data.messages.at(-1)!.parts.pop()
  await page.goto(data.href(baseURL!))
  const live = page.getByRole("button", { name: "正在思考", exact: true })
  await expect(live).toHaveAttribute("aria-expanded", "true")
  await live.click()
  await live.click()
  await expect(live).toHaveAttribute("aria-expanded", "true")
  await page.locator('[data-action="prompt-submit"][data-send-mode="stop"]').click()
  await expect.poll(data.aborts).toBe(1)
  await expect(page.locator(".cmcc-chat-progress-toggle")).toHaveAttribute("aria-expanded", "false")
  expect(data.errors).toEqual([])
})

for (const [agentType, agent, name] of [
  ["deepinsight", "deepinsight/deepinsight-quick", "深度研究专家团"],
  ["deeptrading", "deeptrading/deeptrading-lite-quick", "DeepTrading 财经分析专家团"],
  ["deeptrading", "deeptrading/deeptrading-quick", "DeepTrading 财经分析专家团"],
  ["shoppers-pro", "shoppers-pro/shoppers-pro-quick", "Shoppers Pro 购买决策专家团"],
  ["deepinspect", "deepinspect/deepinspect-quick", "DeepInspect 巡察分析专家团"],
  ["zhengqi-visit-intel", "zhengqi-visit-intel/zhengqi-visit-intel-quick", "DeepEngage 谈参高拜专家团"],
  ["deepgeo", "deepgeo/deepgeo-quick", "DeepGeo 位置决策专家团"],
  ["ai-for-science-team", "ai-for-science-team/ai-for-science-team-quick", "AI for Science 科研专家团"],
] as const) {
  test(`desktop quick workbench keeps ${agent} for follow-up`, async ({ page, baseURL }) => {
    const data = await setupGeneralChat(page, { agentType, agent, turns: 1 })
    let expectedAvatar: string | RegExp = new RegExp(`/${agentType}(?:-[\\w-]+)?\\.png$`)
    if (agentType !== "ai-for-science-team") {
      await page.goto("/app")
      await homeTeam(page).click()
      const option = page.getByRole("menu", { name: "切换专家团" }).getByRole("menuitem", { name, exact: true })
      expectedAvatar = await option.locator("img").evaluate((el) => el.getAttribute("src")!)
    }
    let submitted: string | undefined
    await page.route(`**/session/${data.session.id}/prompt_async*`, async (route) => {
      submitted = route.request().postDataJSON().agent
      await route.fulfill({ status: 204 })
    })
    await page.goto(data.href(baseURL!))
    await expect(page.locator('[data-cmcc-general-chat="true"]')).toHaveCount(1)
    const workspace = page.locator('[data-session-workspace="expert"]')
    await expect(workspace).toHaveAttribute("data-collapsed", "")
    await expect(page.locator("[data-workbench-agent-strip]")).toHaveCount(0)
    const composer = page.locator('[data-component="session-composer"]')
    const editor = composer.getByRole("textbox")
    await expect(composer).not.toHaveAttribute("data-expanded", "")
    await expect(composer).toHaveCSS("height", "50px")
    await expect(composer.locator('[data-action="prompt-model"]')).toBeVisible()
    await workspace.getByRole("button", { name: "分析团队", exact: true }).click()
    const quickDag = workspace.locator("[data-quick-expert-dag]")
    const layeredSizes: Partial<Record<string, string>> = {
      deepinsight: "146px",
      deeptrading: "140px",
      deepinspect: "146px",
      "ai-for-science-team": "154px",
    }
    const layeredSize = layeredSizes[agentType]
    if (layeredSize) {
      const dag = quickDag.locator("[data-layered-agent-dag]")
      const first = dag.locator("[data-dag-node]").first()
      await expect(first).toHaveCSS("max-width", layeredSize)
      await expect(first).toHaveCSS("flex-direction", "row")
      await expect(first).toHaveClass(/\brounded-full\b/)
      const activePaths = dag.locator('g[stroke="#4f7df3"] path')
      await expect(activePaths.first()).toHaveAttribute("d", /^M /)
      await expect(dag.locator('g[stroke="#c5ccd8"] path')).toHaveCount(await activePaths.count())
    } else {
      const dag = quickDag.locator("[data-serial-dag]")
      await expect(dag).toHaveAttribute("data-static", "")
      await expect(dag.locator("[data-agent-id]").first()).toBeVisible()
      await expect(dag.locator("path[data-edge]").first()).toHaveAttribute("stroke", "#4f7df3")
    }
    await expect(quickDag.locator("button, [data-status]")).toHaveCount(0)
    await expect(workspace.getByRole("button", { name: "看回放" })).toHaveCount(0)
    const avatar = page.getByAltText(name, { exact: true })
    await expect.poll(() => avatar.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
    await expect(avatar).toHaveAttribute("src", expectedAvatar)
    await expect(page.getByAltText("灵犀", { exact: true })).toHaveCount(0)
    await editor.click()
    await expect(composer).toHaveAttribute("data-expanded", "")
    await expect(composer).toHaveCSS("height", "118px")
    await editor.fill("继续分析")
    await composer.locator('[data-action="prompt-submit"]').click()
    await expect.poll(() => submitted).toBe(agent)
    expect(data.errors).toEqual([])
  })
}

test("quick expert conversation uses the same message styles as classic chat", async ({ page, context, baseURL }, info) => {
  const viewport = { width: 1440, height: 900 }
  const readStyles = (target: typeof page) =>
    target.locator('[data-cmcc-general-chat="true"]').evaluate((root) => {
      const read = (selector: string, properties: string[]) => {
        const element = root.querySelector(selector)
        if (!element) return null
        const style = getComputedStyle(element)
        return properties.map((property) => style.getPropertyValue(property))
      }
      return {
        bubble: read('[data-slot="user-message-text"]', ["background-color", "color", "font-size", "border-radius", "padding"]),
        userAvatar: read('[data-speaker="user"] .cmcc-chat-avatar', ["display", "position", "grid-column-start"]),
        assistantAvatar: read('[data-speaker="assistant"] .cmcc-chat-avatar', ["display", "position", "width"]),
        assistantBody: read('[data-speaker="assistant"] .cmcc-chat-message-body', ["grid-column-start", "grid-column-end"]),
        speaker: read(".cmcc-chat-speaker", ["color", "font-size", "font-weight", "border-bottom-width", "padding"]),
      }
    })

  const classic = await context.newPage()
  await classic.setViewportSize(viewport)
  const reference = await setupGeneralChat(classic, { agentType: "lingxi", turns: 1 })
  await classic.goto(reference.href(baseURL!))
  await expect(classic.getByAltText("用户", { exact: true })).toBeVisible()
  await expect(classic.getByAltText("灵犀", { exact: true })).toBeVisible()
  const expected = await readStyles(classic)
  await classic.close()

  await page.setViewportSize(viewport)
  const data = await setupGeneralChat(page, { agentType: "deeptrading", agent: "deeptrading/deeptrading-quick", turns: 1 })
  await page.goto(data.href(baseURL!))
  const workspace = page.locator('[data-session-workspace="expert"]')
  await expect(workspace).toHaveAttribute("data-collapsed", "")
  await expect.poll(() => readStyles(page)).toEqual(expected)
  await expect(page.getByAltText("DeepTrading 财经分析专家团", { exact: true })).toBeVisible()
  await workspace.getByRole("button", { name: "分析团队", exact: true }).click()
  await expect(workspace.locator("[data-quick-expert-dag]")).toBeVisible()
  await expect.poll(() => readStyles(page)).toEqual(expected)
  await page.locator('.cmcc-chat-message[data-speaker="user"]').first().scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath("quick-classic-chat-styles.png") })
  expect(data.errors).toEqual([])
})

test("DeepLens stays on the classic workspace with the original four tabs", async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const data = await setupGeneralChat(page, { agentType: "deeplens", agent: "deeplens/deeplens-quick", turns: 1 })
  await page.goto(data.href(baseURL!))
  const header = page.locator("[data-workspace-title-host]")
  const logo = header.getByRole("img", { name: "移动智能 MobileAI" })
  await expect(logo).toHaveAttribute("src", "/brand/mobileai-horizontal.svg")
  await expect.poll(() => logo.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0)
  await expect(header.getByRole("heading", { name: data.session.title })).toBeVisible()
  const workspace = page.locator('[data-session-workspace="classic"]')
  await expect(workspace).toHaveAttribute("data-collapsed", "")
  await expect(workspace.locator("[data-workspace-tab]")).toHaveText(["计划", "产出", "浏览器", "审查"])
  await workspace.getByRole("button", { name: "浏览器", exact: true }).click()
  await expect(workspace.getByRole("textbox", { name: "URL" })).toBeVisible()
  await workspace.getByRole("button", { name: "收起工作区" }).click()
  await expect(workspace).toHaveAttribute("data-collapsed", "")
  await page.reload()
  await expect(workspace).toHaveAttribute("data-collapsed", "")
  await page.screenshot({ path: info.outputPath("deeplens-collapsed.png") })
  await page.setViewportSize({ width: 390, height: 844 })
  const narrowHeader = page.locator("[data-session-title]")
  await expect(narrowHeader).toBeVisible()
  await expect(narrowHeader.getByRole("img", { name: "移动智能 MobileAI" })).toHaveCount(0)
  expect(data.errors).toEqual([])
})

test("medium research links open real generated artifacts without loading expert child sessions", async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const data = await setupGeneralChat(page, {
    agentType: "deepinsight",
    agent: "deepinsight/deepinsight-quick",
    turns: 1,
    artifactDirectory: `${homeDirectory}/runs/medium-study`,
  })
  const path = "runs/medium-study/research_report.md"
  let childReads = 0
  await page.route(`**/session/${data.session.id}/children*`, (route) => {
    childReads++
    return route.fulfill({ json: [] })
  })
  await page.route("**/file?*", (route) => {
    const url = new URL(route.request().url())
    if (!url.searchParams.get("path")?.includes("medium-study")) return route.fallback()
    return route.fulfill({
      json: [{ name: "research_report.md", path, absolute: `${homeDirectory}/${path}`, type: "file" }],
    })
  })
  await page.route("**/file/content?*", (route) => route.fulfill({ json: { type: "text", content: "# 实际生成的报告" } }))
  await page.goto(data.href(baseURL!))
  const panel = page.locator('[data-session-workspace="expert"]')
  await expect(panel).toHaveAttribute("data-collapsed", "")
  await expect(page.locator("[data-workbench-agent-strip]")).toHaveCount(0)
  await page.screenshot({ path: info.outputPath("medium-collapsed.png") })
  await panel.getByRole("button", { name: "分析团队", exact: true }).click()
  const dag = panel.locator("[data-quick-expert-dag] [data-layered-agent-dag]")
  await expect(dag).toBeVisible()
  await expect.poll(() => dag.locator("img").evaluateAll((images: HTMLImageElement[]) =>
    images.length > 0 && images.every((image) => image.naturalWidth > 0),
  )).toBe(true)
  await page.screenshot({ path: info.outputPath("medium-expanded.png") })
  await panel.getByRole("button", { name: "收起工作区" }).click()
  await page.getByText("research_report.md", { exact: true }).click()
  await expect(panel.locator('[data-workspace-tab="files"]')).toHaveAttribute("aria-pressed", "true")
  await expect(panel.getByRole("heading", { name: "实际生成的报告" })).toBeVisible()
  await panel.getByRole("button", { name: "文字报告", exact: true }).click()
  await expect(panel.getByRole("heading", { name: "实际生成的报告" })).toBeVisible()
  expect(childReads).toBe(0)
  expect(data.errors).toEqual([])
})
