import { expect, test, type Page } from "@playwright/test"
import type { LangGraphHistoryItem } from "../../src/pages/general-deepinsight/model"
import { homeDirectory, homeSession, setupHomePage } from "./home-fixture"

test.use({ locale: "zh-CN" })

async function setup(page: Page, olderPairs = 0) {
  await setupHomePage(page, { models: true })
  const now = Date.now()
  const sessions = [
    { ...homeSession, id: "ses_deep_history", title: "深度研究历史测试", agent: "deepinsight/deepinsight-team-lead" },
    { ...homeSession, id: "ses_general_history", title: "普通对话历史测试" },
    { ...homeSession, id: "ses_finance_history", title: "财经历史测试", agent: "deeptrading/deeptrading-team-lead" },
  ].map((session, index) => ({ ...session, time: { created: now - 600_000, updated: now - (index + 1) * 120_000 } }))
  let items: LangGraphHistoryItem[] = (
    ["running", "completed", "interrupted", "failed", "stopped", "pending"] as const
  ).map((status, index) => ({
    id: `quick-${status}`,
    sourceId: `quick-${status}`,
    source: "langgraph",
    productType: "general-deepinsight",
    title: `快速研究 ${status}`,
    query: "历史任务展示测试",
    status,
    createdAt: new Date(now - 600_000).toISOString(),
    updatedAt: new Date(now - (index + 1) * 60_000).toISOString(),
    elapsedSeconds: 0,
    tokenCount: null,
    sourcesCount: null,
    reportLength: null,
    capabilities: { open: true, rename: true, delete: true },
  }))
  for (let i = 0; i < olderPairs; i++) {
    const updated = now - (100 + i) * 86_400_000
    const at = new Date(updated - 60_000).toISOString()
    sessions.push({ ...homeSession, id: `ses_old_${i}`, title: `旧对话 #${i}`, time: { created: updated, updated } })
    items.push({ ...items[1]!, id: `quick-old-${i}`, sourceId: `quick-old-${i}`, title: `旧研究 #${i}`, createdAt: at, updatedAt: at })
  }
  const calls: { method: string; path: string }[] = []
  await page.route("**/api/user/profile", (route) =>
    route.fulfill({
      json: {
        code: 200,
        data: {
          user: { id: 1, name: "历史样式测试", enabled: true, casePublishAllowed: true },
          workspace: { id: 1, workspaceKey: "home-sizing-test", directoryPath: homeDirectory, status: "READY" },
        },
      },
    }),
  )
  await page.route("**/api/dockapi/sessions", (route) =>
    route.fulfill({
      json: {
        code: 200,
        data: sessions.map((session, index) => ({
          id: `business-${session.id}`,
          agentType: session.id === "ses_general_history" ? "lingxi" : index === 2 ? "deeptrading" : "deepinsight",
          title: session.title,
          query: session.title,
          directoryPath: homeDirectory,
          openCodeSessionId: session.id,
          openCodeSession: index < 3 ? session : null,
          openCodeStatus: { type: index === 0 ? "busy" : "idle" },
          createdAt: new Date(session.time.created).toISOString(),
          updatedAt: new Date(session.time.updated).toISOString(),
        })),
      },
    }),
  )
  await page.route(/\/session(\?|$)/, (route) => {
    const limit = new URL(route.request().url()).searchParams.get("limit")
    return route.fulfill({ json: sessions.slice(0, limit === null ? sessions.length : Number(limit)) })
  })
  await page.route("**/session/status*", (route) => route.fulfill({ json: { ses_deep_history: { type: "busy" } } }))
  await page.route(/\/session\/(?:ses_\w+_history|ses_old_\d+)(\?|$)/, (route) =>
    route.fulfill({
      json: sessions.find((session) => new URL(route.request().url()).pathname.endsWith(session.id)),
    }),
  )
  await page.route("**/api/dockapi/history?*", (route) => route.fulfill({ json: { code: 200, data: items } }))
  await page.route("**/api/dockapi/general-deepinsight/sessions/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    calls.push({ method: request.method(), path })
    const id = path.split("/").at(-1)
    if (request.method() === "PATCH")
      items = items.map((item) => (item.id === id ? { ...item, title: request.postDataJSON().title } : item))
    if (request.method() === "DELETE") items = items.filter((item) => item.id !== id)
    return route.fulfill({
      json: {
        code: 200,
        data: {
          session: items.find((item) => item.id === id),
          conversationData: { steps: [] },
          reportContent: "# 测试报告",
          dataVersion: "test",
        },
      },
    })
  })
  return {
    calls,
    sessions,
    complete: () => {
      items = items.map((item) => (item.status === "running" ? { ...item, status: "completed" } : item))
    },
  }
}

const row = (page: Page, title: string) =>
  page.locator('[data-component="cmcc-history-row"]').filter({
    has: page.getByText(title, { exact: true }),
  })

test("PC sidebar appends merged history in batches of 64 without moving the scroll position", async ({ page }) => {
  const fixture = await setup(page, 70)
  fixture.complete()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/app")
  const list = page.locator(".cmcc-sidebar-history")
  const rows = list.locator('[data-component="cmcc-history-row"]')
  const older = rows.getByText(/^旧(对话|研究) #/)
  const expected = Array.from({ length: 70 }, (_, i) => [`旧对话 #${i}`, `旧研究 #${i}`]).flat()
  await expect(rows).toHaveCount(64)
  await expect(older).toHaveText(expected.slice(0, 55))

  const requests: string[] = []
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname
    if (/\/api\/dockapi\/(sessions|history)$|\/session\/[^/]+\/message$/.test(path)) requests.push(path)
  })
  for (const count of [128, 149]) {
    const offset = await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight - el.clientHeight - 24
      return el.scrollTop
    })
    await expect(rows).toHaveCount(count)
    expect(await list.evaluate((el) => el.scrollTop)).toBe(offset)
    await expect(older).toHaveText(expected.slice(0, count - 9))
  }
  await list.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await expect(rows.last()).toContainText("旧研究 #69")
  await expect(rows).toHaveCount(149)
  expect(requests).toEqual([])

  const bottom = await list.evaluate((el) => el.scrollTop)
  const oldest = row(page, "旧对话 #69")
  const oldestSession = fixture.sessions.at(-1)!
  const detailPath = /\/session\/ses_old_69(\?|$)/
  await page.route(detailPath, (route) => route.fulfill({
    json: { ...oldestSession, time: { ...oldestSession.time, updated: Date.now() } },
  }))
  await expect(oldest.getByText("深度研究", { exact: true })).toBeVisible()
  const detail = page.waitForResponse((response) => detailPath.test(response.url()))
  await oldest.getByRole("button").first().click()
  await detail
  await expect(page).toHaveURL(/\/session\/ses_old_69$/)
  await expect(page.getByRole("heading", { name: "旧对话 #69" })).toBeVisible()
  await expect(oldest.getByText("深度研究", { exact: true })).toBeVisible()
  await expect(rows).toHaveCount(149)
  await expect(older).toHaveText(expected)
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeCloseTo(bottom, 0)
  // A profile refresh replaces the user/workspace objects, not their identity.
  const profile = page.waitForResponse((res) => new URL(res.url()).pathname === "/api/user/profile")
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await profile
  await expect(rows).toHaveCount(149)
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeCloseTo(bottom, 0)
  await row(page, "旧研究 #69").getByRole("button").first().click()
  await expect(page).toHaveURL(/\/general-deepinsight\/session\/quick-old-69$/)
  await expect(rows).toHaveCount(149)
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeCloseTo(bottom, 0)
})

for (const width of [1440, 390]) {
  test(`research history shares badges, spinners and layout at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 })
    await setup(page)
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))
    await page.goto("/app")
    const sidebar = page.getByRole("complementary", { name: "CMCC conversations" })
    const deep = row(page, "深度研究历史测试")
    const quick = row(page, "快速研究 running")
    await expect(sidebar.locator('[data-component="cmcc-history-row"]')).toHaveCount(9)
    await expect(sidebar.locator('[data-slot="session-product-label"]').filter({ hasText: /^深度研究$/ })).toHaveCount(
      7,
    )
    await expect(row(page, "普通对话历史测试").getByText("通用对话", { exact: true })).toBeVisible()
    await expect(row(page, "财经历史测试").getByText("AI+财经", { exact: true })).toBeVisible()
    await expect(sidebar.getByText("通用深度洞察", { exact: true })).toHaveCount(0)
    const labelStyle = (target: typeof deep) =>
      target.locator('[data-slot="session-product-label"]').evaluate((element) => {
        const style = getComputedStyle(element)
        return [style.color, style.backgroundColor, style.borderColor, style.fontSize, style.lineHeight, style.height]
      })
    await expect(async () => {
      expect(await labelStyle(quick)).toEqual(await labelStyle(deep))
    }).toPass()
    await expect(deep.locator('[data-slot="session-running-spinner"]')).toHaveCount(1)
    await expect(quick.locator('[data-slot="session-running-spinner"]')).toHaveCount(1)
    await expect(async () => {
      expect(
        await quick.locator('[data-slot="session-running-spinner"]').evaluate((element) => element.outerHTML),
      ).toBe(await deep.locator('[data-slot="session-running-spinner"]').evaluate((element) => element.outerHTML))
    }).toPass()
    await expect(sidebar.locator('[data-slot="session-running-spinner"]')).toHaveCount(2)
    await expect(deep.locator('[data-slot="session-time"]')).toHaveText("2 分")
    await expect(quick.locator('[data-slot="session-time"]')).toHaveText("1 分")
    const bounds = await sidebar.locator('[data-component="cmcc-history-row"]').evaluateAll((rows) =>
      rows.map((element) => {
        const badge = element.querySelector('[data-slot="session-product-label"]')!.getBoundingClientRect()
        const bounds = element.getBoundingClientRect()
        return {
          height: bounds.height,
          fits: element.scrollWidth <= element.clientWidth && badge.right <= bounds.right - 30,
        }
      }),
    )
    expect(bounds.every((item) => item.fits && item.height === bounds[0].height)).toBe(true)
    await quick.hover()
    await expect(quick.locator('[data-slot="session-running-indicator"]')).toHaveCSS("opacity", "0")
    await quick.getByRole("button", { name: "研究任务操作" }).click()
    await expect(page.getByRole("menuitem", { name: "重命名" })).toBeVisible()
    await expect(page.getByRole("menuitem", { name: "删除", exact: true })).toBeVisible()
    await expect(page.getByRole("menuitem", { name: "添加至案例库" })).toHaveCount(0)
    await page.keyboard.press("Escape")
    await expect(page.getByRole("menu")).not.toBeVisible()
    await page.getByRole("button", { name: "新对话", exact: true }).first().focus()
    await page.mouse.move(width - 1, 0)
    await expect(quick.locator('[data-slot="session-running-indicator"]')).toHaveCSS("opacity", "1")
    await page.screenshot({ path: info.outputPath(`research-history-${width}.png`) })
    await row(page, "快速研究 completed")
      .getByRole("button", { name: /^快速研究 completed/ })
      .click()
    await expect(page).toHaveURL(/\/general-deepinsight\/session\/quick-completed$/)
    await expect(row(page, "快速研究 completed")).toHaveAttribute("data-selected", "")
    if (width === 390) await page.getByRole("button", { name: "展开左栏", exact: true }).click()
    await deep.getByRole("button", { name: /^深度研究历史测试/ }).click()
    await expect(page).toHaveURL(/\/session\/ses_deep_history$/)
    await expect(deep).toHaveAttribute("data-selected", "")
    expect(errors).toEqual([])
  })
}

for (const width of [1440, 390]) {
  test(`sidebar keeps history controls fixed and restores the list at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 680 })
    await setup(page)
    await page.goto("/app")
    const sidebar = page.locator("#cmcc-business-sidebar")
    const history = sidebar.locator(".cmcc-sidebar-history")
    const heading = sidebar.getByText("历史任务", { exact: true })
    const create = sidebar.locator(".cmcc-sidebar-section").getByRole("button", { name: "新对话" })
    const account = sidebar.locator(".cmcc-account-trigger")
    const nav = sidebar.getByRole("navigation")
    await expect(history.locator('[data-component="cmcc-history-row"]')).toHaveCount(9)
    await expect(page.getByRole("button", { name: /^(后退|前进|新建会话)$/ })).toHaveCount(0)
    const controls = async () => [
      await nav.boundingBox(),
      await heading.boundingBox(),
      await create.boundingBox(),
      await account.boundingBox(),
    ]
    await page.evaluate(() => document.fonts.ready)
    await sidebar.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)))
    const before = await controls()
    const offset = await history.evaluate((el) => (el.scrollTop = Math.min(80, el.scrollHeight - el.clientHeight)))
    expect(offset).toBeGreaterThan(0)
    expect(await controls()).toEqual(before)
    await sidebar.screenshot({ path: info.outputPath("expanded.png") })
    await sidebar.getByRole("button", { name: "隐藏左栏" }).click()
    const opener = page.getByRole("button", { name: "展开左栏" })
    await expect(opener.locator("svg")).toBeVisible()
    await expect(opener.locator("img")).toHaveCount(0)
    if (width === 1440) {
      await expect(sidebar).toHaveCSS("width", "64px")
      await expect(nav.locator("button > span").first()).toBeHidden()
      await expect(heading).toBeHidden()
      await expect(history).toBeHidden()
      await nav.getByRole("button", { name: "产业洞察" }).click()
      await expect(page).toHaveURL(/\/expert$/)
      await account.click()
      await expect(page.getByRole("menuitem", { name: "Token 额度" })).toBeVisible()
      await page.keyboard.press("Escape")
      await expect(page.locator(".cmcc-account-menu")).toBeHidden()
      await sidebar.screenshot({ path: info.outputPath("collapsed.png") })
    } else {
      await expect.poll(() => sidebar.evaluate((el) => el.getBoundingClientRect().width)).toBeLessThanOrEqual(1)
      await expect(sidebar).toHaveAttribute("inert", "")
    }
    await opener.click()
    await expect(heading).toBeVisible()
    await expect.poll(() => history.evaluate((el) => el.scrollTop)).toBe(offset)
    await create.click()
    await expect(page).toHaveURL(/\/new-session\?.*draftId=/)
  })
}

test("research history updates running status and preserves research menu actions", async ({ page }) => {
  const fixture = await setup(page)
  await page.goto("/app")
  const quick = row(page, "快速研究 running")
  await expect(quick.locator('[data-slot="session-running-spinner"]')).toHaveCount(1)
  fixture.complete()
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("general-deepinsight-updated")))
  await expect(quick.locator('[data-slot="session-running-spinner"]')).toHaveCount(0)
  await quick.hover()
  await quick.getByRole("button", { name: "研究任务操作" }).click()
  await expect(page.getByRole("menuitem", { name: "添加至案例库" })).toBeVisible()
  page.once("dialog", (dialog) => dialog.accept("重命名研究测试"))
  await page.getByRole("menuitem", { name: "重命名" }).click()
  const renamed = row(page, "重命名研究测试")
  await expect(renamed).toBeVisible()
  await renamed.hover()
  await renamed.getByRole("button", { name: "研究任务操作" }).click()
  await page.getByRole("menuitem", { name: "删除", exact: true }).click()
  await page.getByRole("dialog", { name: "删除历史任务" }).getByRole("button", { name: "确认删除" }).click()
  await expect(renamed).toHaveCount(0)
  expect(fixture.calls.filter((call) => call.method !== "GET")).toEqual([
    { method: "PATCH", path: "/api/dockapi/general-deepinsight/sessions/quick-running" },
    { method: "DELETE", path: "/api/dockapi/general-deepinsight/sessions/quick-running" },
  ])
  await expect(row(page, "深度研究历史测试")).toBeVisible()
  const deep = row(page, "深度研究历史测试")
  await deep.hover()
  await deep.getByRole("button", { name: "更多", exact: true }).click()
  await expect(page.getByRole("menuitem", { name: "添加至案例库" })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "删除", exact: true })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "重命名" })).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menu")).not.toBeVisible()
  await deep.click({ button: "right" })
  await expect(page.getByRole("menuitem", { name: "删除", exact: true })).toBeVisible()
})
