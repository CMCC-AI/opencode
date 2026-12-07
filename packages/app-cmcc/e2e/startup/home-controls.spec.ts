import { expect, test, type Page } from "@playwright/test"
import { base64Encode } from "@opencode-ai/core/util/encode"
import { homeSession, homeTeam, selectHomeTeam, setupHomePage } from "./home-fixture"

test.use({ locale: "zh-CN" })
const composer = '[data-component="session-new-composer"]'
const menu = '[data-component="cmcc-prompt-action-menu"]'
const modelTrigger = '[data-action="prompt-model"]'

async function openHome(page: Page, width = 1440) {
  await page.setViewportSize({ width, height: 900 })
  await setupHomePage(page, { models: true, teams: true })
  await page.goto("/app")
  await expect(page.locator(composer)).toBeVisible()
  if (width < 760) {
    await page.getByRole("button", { name: "隐藏左栏" }).click()
    await expect(page.locator('aside[aria-label="CMCC conversations"]')).toHaveCSS("width", "0px")
  }
  await selectHomeTeam(page, "灵犀")
  await expect(page.locator(modelTrigger)).not.toBeDisabled()
  await page.evaluate(() => document.fonts.ready)
  await page.locator(".cmcc-page-content").evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => undefined))),
  )
}

for (const width of [1440, 390, 320]) {
  test(`floating actions preserve the composer position at ${width}`, async ({ page }, info) => {
    await openHome(page, width)
    const before = await page.locator(composer).boundingBox()
    const title = await page.locator(".cmcc-home-brand").boundingBox()
    const trigger = page.getByRole("button", { name: "打开更多操作" })
    await trigger.click()
    await expect(page.locator(menu)).toBeVisible()
    await page.locator(".home-actions-popover").evaluate((element) =>
      Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => undefined))),
    )
    expect(await page.locator(composer).boundingBox()).toEqual(before)
    expect(await page.locator(".cmcc-home-brand").boundingBox()).toEqual(title)
    const box = await page.locator(menu).boundingBox()
    expect(box!.width).toBe(216)
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(width)
    const anchor = await trigger.boundingBox()
    expect(box!.y + box!.height).toBeLessThanOrEqual(anchor!.y)
    if (width === 1440) expect(Math.abs(box!.x + box!.width / 2 - anchor!.x - anchor!.width / 2)).toBeLessThan(1)
    await page.screenshot({ path: info.outputPath("actions.png") })
    const entry = page.getByRole("button", { name: "专业数据库", exact: true })
    await page.mouse.move(0, 0)
    await expect(entry).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
    await entry.click()
    const database = page.getByRole("dialog", { name: "专业数据库", exact: true })
    await expect(database).toBeVisible()
    expect(await database.evaluate((el) => el.matches(":modal"))).toBe(true)
    const choices = database.getByRole("group", { name: "数据库列表" })
    await expect(choices.getByRole("button")).toHaveCount(5)
    await expect(choices.getByRole("button", { name: /同花顺/ })).toHaveAttribute("aria-pressed", "true")
    await choices.getByRole("button", { name: /学术数据库/ }).click()
    await expect(database.getByRole("region", { name: "示例" })).toContainText("高被引论文")
    if (width === 1440) expect(await database.boundingBox()).toEqual({ x: 320, y: 148, width: 800, height: 600 })
    expect(await database.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.mouse.move(0, 0)
    await page.screenshot({ path: info.outputPath("professional-databases.png") })
    expect(await page.locator(composer).boundingBox()).toEqual(before)
    await page.keyboard.press("Escape")
    await expect(database).toBeHidden()
    await expect(page.locator(menu)).toHaveCount(0)
    await trigger.click()
    await page.getByRole("button", { name: "知识库", exact: true }).click()
    await expect(page.getByRole("dialog", { name: "选择知识库" })).toBeVisible()
    expect(await page.locator(composer).boundingBox()).toEqual(before)
    await page.getByRole("button", { name: "关闭选择知识库" }).click()
    await trigger.click()
    // The floating menu can cover the heading on compact viewports.
    await page.mouse.click(width - 16, 80)
    await expect(page.locator(menu)).toHaveCount(0)
    await trigger.focus()
    await page.keyboard.press("ArrowUp")
    await expect(page.getByRole("button", { name: "添加文件和图片" })).toBeFocused()
    const chooser = page.waitForEvent("filechooser")
    await page.getByRole("button", { name: "添加文件和图片" }).click()
    await chooser
    await expect(page.locator(menu)).toHaveCount(0)
  })
}

test("network search fills the composer without sending a message", async ({ page }) => {
  await openHome(page)
  const editor = page.locator(`${composer} [data-component="prompt-input"]`)
  await editor.fill("保留草稿")
  const trigger = page.getByRole("button", { name: "打开更多操作" })
  const entry = page.getByRole("button", { name: "专业数据库", exact: true })
  const modal = page.getByRole("dialog", { name: "专业数据库" })
  const sent: string[] = []
  page.on("request", (request) => {
    if (request.method() === "POST" && /\/prompt_async(?:\?|$)|\/api\/dockapi\/sessions(?:\?|$)/.test(request.url())) sent.push(request.url())
  })
  await trigger.click()
  await entry.click()
  await page.mouse.click(10, 10)
  await expect(modal).toBeHidden()
  await expect(editor).toHaveText("保留草稿")
  await trigger.click()
  await entry.click()
  await modal.getByRole("button", { name: /网络搜索/ }).click()
  await expect(modal.getByRole("button", { name: /博查|搜狗|字节/ })).toHaveCount(0)
  await modal.getByRole("button", { name: "去试试" }).click()
  await expect(modal).toBeHidden()
  await expect(editor).toHaveText("帮我用网络搜索汇总今天人工智能领域的重要新闻，并标注信息来源")
  await expect(editor).toBeFocused()
  expect(sent).toEqual([])
})

test("model family menus select models, search, preserve drafts and switch real modes", async ({ page }, info) => {
  await openHome(page)
  const editor = page.locator(`${composer} [data-component="prompt-input"]`)
  await editor.fill("这段草稿不能丢失")
  const before = await page.locator(composer).boundingBox()
  await page.locator(modelTrigger).click()
  await expect(page.getByRole("menu", { name: "选择模型", exact: true })).toBeVisible()
  for (const name of ["Qwen", "DeepSeek", "Kimi", "GLM", "其他"])
    await expect(page.getByRole("menuitem", { name, exact: true })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "公司网关", exact: true })).toHaveCount(0)
  await expect(page.getByRole("menuitem", { name: "管理模型", exact: true })).toHaveCount(0)
  await expect(page.getByRole("menuitem", { name: "连接提供商", exact: true })).toHaveCount(0)
  const deepseek = page.getByRole("menuitem", { name: "DeepSeek", exact: true })
  await expect(deepseek.locator('[data-component="provider-icon"]')).toBeVisible()
  await deepseek.hover()
  await expect(page.getByRole("menuitemradio", { name: "DeepSeek 测试模型" })).toBeVisible()
  await expect(page.locator(".home-model-submenu")).toHaveCSS("opacity", "1")
  await page.screenshot({ path: info.outputPath("models.png") })
  await page.getByRole("menuitemradio", { name: "DeepSeek 测试模型" }).click()
  await expect(page.locator(modelTrigger)).toContainText("DeepSeek 测试模型")
  await expect(editor).toHaveText("这段草稿不能丢失")
  await expect(editor).toBeFocused()
  expect(await page.locator(composer).boundingBox()).toEqual(before)
  await page.getByRole("button", { name: "计划", exact: true }).click()
  await expect(page.getByRole("button", { name: "计划", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByRole("button", { name: "执行", exact: true })).toHaveAttribute("aria-pressed", "false")
  await page.getByRole("button", { name: "执行", exact: true }).click()
  await expect(page.getByRole("button", { name: "执行", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(editor).toHaveText("这段草稿不能丢失")
  await expect(editor).toBeFocused()
  await page.locator(modelTrigger).click()
  await page.getByRole("searchbox", { name: "搜索模型" }).fill("网关测试")
  await expect(page.getByRole("menuitem", { name: "其他", exact: true })).toBeVisible()
  await expect(deepseek).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menu", { name: "选择模型", exact: true })).toHaveCount(0)
})

test("Jiutian models show their own group and logo on the home and conversation selectors", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await setupHomePage(page, { models: true, teams: true, history: true, jiutian: true })
  await page.goto("/app")
  await selectHomeTeam(page, "灵犀")
  const trigger = page.locator(modelTrigger)
  await trigger.click()
  const jiutian = page.getByRole("menuitem", { name: "九天", exact: true })
  const logo = 'img[src$="/product-intro/assets/jiutian-logo.png"]'
  await expect(jiutian.locator(logo)).toBeVisible()
  await expect.poll(() => jiutian.locator(logo).evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await jiutian.hover()
  await page.getByRole("menuitemradio", { name: "Jiutian-236B", exact: true }).click()
  await expect(trigger).toContainText("Jiutian-236B")
  await expect(trigger.locator(logo)).toBeVisible()

  await page.goto(`/server/${base64Encode(baseURL!)}/session/${homeSession.id}`)
  await expect(page.locator('[data-component="session-composer"]')).toBeVisible()
  await trigger.click()
  const dialog = page.getByRole("dialog", { name: "选择模型" })
  await expect(dialog.getByText("九天", { exact: true }).locator("..").locator(logo)).toBeVisible()
  await dialog.getByRole("button", { name: "Jiutian-236B", exact: true }).click()
  await expect(trigger.locator(logo)).toBeVisible()
  await trigger.click()
  await dialog.getByRole("button", { name: "Kimi 测试模型", exact: true }).click()
  await expect(trigger).toContainText("Kimi 测试模型")
  await expect(trigger.locator("svg use[href$='#moonshotai']")).toHaveCount(1)
  await expect(trigger.locator(logo)).toHaveCount(0)
})

test("Free models remain hidden even when they are the only available models", async ({ page }) => {
  await setupHomePage(page, { models: true, free: true })
  await page.goto("/app")
  await page.locator(modelTrigger).click()
  await expect(page.getByRole("menuitem", { name: "Free", exact: true })).toHaveCount(0)
  await expect(page.getByRole("menuitemradio", { name: "测试免费模型" })).toHaveCount(0)
  await expect(page.getByText("暂无可选模型", { exact: true })).toBeVisible()
  await page.getByRole("searchbox", { name: "搜索模型" }).fill("免费")
  await expect(page.getByText("暂无可选模型", { exact: true })).toBeVisible()
})

test("new drafts prefer Bailian Flash and retain manual model choices", async ({ page }, info) => {
  await setupHomePage(page, { models: true, bailian: true })
  await page.route(/\/(?:global\/)?config(?:\?|$)/, (route) =>
    route.fulfill({ json: { model: "alibaba-cn/glm-5.2" } }),
  )
  await page.goto("/app")
  await selectHomeTeam(page, "灵犀")
  await expect(page.locator(modelTrigger)).toContainText("Qwen3.7 Flash")
  await page.locator(modelTrigger).click()
  await expect(page.getByRole("menuitem", { name: "Free", exact: true })).toHaveCount(0)
  await page.getByRole("menuitem", { name: "Qwen", exact: true }).hover()
  const bailian = page.getByRole("menuitemradio", { name: "Qwen3.7 Flash 阿里云百炼", exact: true })
  const alibaba = page.getByRole("menuitemradio", { name: "Qwen3.7 Flash Alibaba", exact: true })
  await expect(bailian).toHaveAttribute("aria-checked", "true")
  await expect(alibaba).toHaveAttribute("aria-checked", "false")
  await expect(page.locator(".home-model-submenu")).toHaveCSS("opacity", "1")
  await page.screenshot({ path: info.outputPath("bailian-default.png") })
  await alibaba.click()
  await page.getByRole("button", { name: "计划", exact: true }).click()
  await page.getByRole("button", { name: "执行", exact: true }).click()
  await page.locator(modelTrigger).click()
  await page.getByRole("menuitem", { name: "Qwen", exact: true }).hover()
  await expect(alibaba).toHaveAttribute("aria-checked", "true")
  await expect(bailian).toHaveAttribute("aria-checked", "false")
  await page.getByRole("searchbox", { name: "搜索模型" }).fill("免费")
  await expect(page.getByText("暂无可选模型", { exact: true })).toBeVisible()
})

test("empty model lists hide the model setup entries", async ({ page }) => {
  await setupHomePage(page)
  await page.goto("/app")
  await page.locator(modelTrigger).click()
  await expect(page.getByText("暂无可选模型", { exact: true })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "管理模型", exact: true })).toHaveCount(0)
  await expect(page.getByRole("menuitem", { name: "连接提供商", exact: true })).toHaveCount(0)
})

test("same-ID models in one family retain their actual provider selection", async ({ page }, info) => {
  await setupHomePage(page, { models: true, duplicateModels: true })
  await page.goto("/app")
  await page.locator(modelTrigger).click()
  await page.getByRole("menuitem", { name: "Qwen", exact: true }).hover()
  const direct = page.getByRole("menuitemradio", { name: "Qwen 测试模型 Qwen", exact: true })
  const gateway = page.getByRole("menuitemradio", { name: "Qwen 测试模型 公司网关", exact: true })
  await expect(direct).toBeVisible()
  await expect(gateway).toBeVisible()
  await expect(page.locator(".home-model-submenu")).toHaveCSS("opacity", "1")
  await page.screenshot({ path: info.outputPath("duplicate-models.png") })
  await gateway.click()
  await page.locator(modelTrigger).click()
  await page.getByRole("menuitem", { name: "Qwen", exact: true }).hover()
  await expect(gateway).toHaveAttribute("aria-checked", "true")
  await expect(direct).toHaveAttribute("aria-checked", "false")
  await direct.click()
  await page.locator(modelTrigger).click()
  await page.getByRole("menuitem", { name: "Qwen", exact: true }).hover()
  await expect(direct).toHaveAttribute("aria-checked", "true")
  await expect(gateway).toHaveAttribute("aria-checked", "false")
})

test("touch-sized model menus stay inside the viewport", async ({ page }, info) => {
  await openHome(page, 390)
  await page.locator(modelTrigger).click()
  await page.getByRole("menuitem", { name: "DeepSeek", exact: true }).click()
  const option = page.getByRole("menuitemradio", { name: "DeepSeek 测试模型" })
  await expect(option).toBeVisible()
  await expect(page.locator(".home-model-submenu")).toHaveCSS("opacity", "1")
  const box = await option.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(390)
  await page.screenshot({ path: info.outputPath("mobile-models.png") })
  await option.click()
  await expect(page.locator(modelTrigger)).toContainText("DeepSeek 测试模型")
})

for (const free of [false, true]) {
  test(`history model menus show family groups without setup actions (free=${free})`, async ({
    page,
    baseURL,
  }, info) => {
    await setupHomePage(page, { models: true, history: true, free })
    await page.goto(`/server/${base64Encode(baseURL!)}/session/${homeSession.id}`)
    await expect(page.locator('[data-component="session-composer"]')).toBeVisible()
    await page.locator(modelTrigger).click()
    await expect(page.getByText("Free", { exact: true })).toHaveCount(0)
    if (!free) await expect(page.getByText("Kimi", { exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "管理模型", exact: true })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "连接提供商", exact: true })).toHaveCount(0)
    await expect(page.getByText("公司网关", { exact: true })).toHaveCount(0)
    await page.screenshot({ path: info.outputPath("history-models.png") })
    if (free) {
      await expect(page.getByRole("button", { name: "测试免费模型 免费", exact: true })).toHaveCount(0)
      await expect(page.getByText("未找到模型", { exact: true })).toBeVisible()
      return
    }
    await page.getByRole("button", { name: "Kimi 测试模型", exact: true }).click()
    await expect(page.locator(modelTrigger)).toContainText("Kimi 测试模型")
  })
}

test("history restores its model rather than applying the new draft default", async ({ page, baseURL }) => {
  await setupHomePage(page, { models: true, history: true, bailian: true })
  await page.route(`**/session/${homeSession.id}/message*`, (route) =>
    route.fulfill({
      json: [
        {
          info: {
            id: "msg_existing_model",
            sessionID: homeSession.id,
            role: "user",
            time: { created: 1 },
            agent: "build",
            model: { providerID: "alibaba-cn", modelID: "kimi-k2.6" },
          },
          parts: [
            {
              id: "part_existing_model",
              messageID: "msg_existing_model",
              sessionID: homeSession.id,
              type: "text",
              text: "保留历史模型",
            },
          ],
        },
      ],
    }),
  )
  await page.goto(`/server/${base64Encode(baseURL!)}/session/${homeSession.id}`)
  await expect(page.locator(modelTrigger)).toContainText("Kimi 测试模型")
  await page.reload()
  await expect(page.locator(modelTrigger)).toContainText("Kimi 测试模型")
})

for (const width of [1440, 390]) {
  for (const name of [
    "深度研究专家团",
    "财经分析专家团",
    "购买决策专家团",
    "巡察分析专家团",
    "谈参高拜专家团",
    "位置决策专家团",
    "科研专家团",
  ]) {
    test(`${name} draft hides execution modes and restores ordinary controls at ${width}`, async ({ page }, info) => {
      await openHome(page, width)
      const editor = page.locator(`${composer} [data-component="prompt-input"]`)
      const modes = page.getByRole("group", { name: "执行模式", exact: true })
      await editor.fill("保留研究草稿")
      await modes.getByRole("button", { name: "计划", exact: true }).click()
      await page.getByRole("button", { name: "打开更多操作" }).click()
      await page.getByRole("button", { name: "专家团", exact: true }).click()
      await page.getByRole("menuitem", { name, exact: true }).click()
      await expect(homeTeam(page)).toBeEnabled()
      const expert = page.locator('[data-action="prompt-selected-expert"]')
      await expect(expert).toContainText(name)
      await expect(modes).toHaveCount(0)
      await expect(page.locator('[data-action="prompt-agent"]')).toHaveCount(0)
      await expect(page.locator(modelTrigger)).toBeVisible()
      await expect(editor).toHaveText("保留研究草稿")
      await page.screenshot({ path: info.outputPath("expert-draft.png") })
      await selectHomeTeam(page, "灵犀")
      await expect(modes).toBeVisible()
      await expect(modes.getByRole("button", { name: "计划", exact: true })).toHaveAttribute("aria-pressed", "true")
      await modes.getByRole("button", { name: "执行", exact: true }).click()
      await expect(modes.getByRole("button", { name: "执行", exact: true })).toHaveAttribute("aria-pressed", "true")
      await expect(editor).toHaveText("保留研究草稿")
      await page.getByRole("button", { name: "打开更多操作" }).click()
      await page.getByRole("button", { name: "专家团", exact: true }).click()
      await page.getByRole("menuitem", { name, exact: true }).click()
      await expect(homeTeam(page)).toBeEnabled()
      await page.reload()
      await expect(expert).toContainText(name)
      await expect(modes).toHaveCount(0)
      await selectHomeTeam(page, "灵犀")
      await expect(modes).toBeVisible()
      await expect(editor).toHaveText("保留研究草稿")
    })
  }

  test(`history sessions retain their existing model and agent controls at ${width}`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 900 })
    await setupHomePage(page, { models: true, history: true })
    await page.goto(`/server/${base64Encode(baseURL!)}/session/${homeSession.id}`)
    await expect(page.locator('[data-component="session-composer"]')).toBeVisible()
    if (width < 760) await page.getByRole("button", { name: "隐藏左栏" }).click()
    await expect(page.locator(".home-agent-control")).toHaveCount(0)
    const agent = page.locator('[data-action="prompt-agent"]')
    await expect(agent).toContainText("构建")
    await agent.click()
    await page.getByRole("option", { name: "计划", exact: true }).click()
    await expect(agent).toContainText("计划")
    await agent.click()
    await page.getByRole("option", { name: "构建", exact: true }).click()
    await expect(agent).toContainText("构建")
    await expect(page.locator(modelTrigger)).toBeVisible()
    await page.getByRole("button", { name: "打开更多操作" }).click()
    await expect(page.locator(menu).getByRole("button", { name: "添加文件和图片" })).toBeVisible()
    await page.locator(menu).getByRole("button", { name: "专业数据库" }).click()
    const database = page.getByRole("dialog", { name: "专业数据库" })
    await expect(database.getByRole("button", { name: /网络搜索/ })).toBeVisible()
    await database.getByRole("button", { name: "关闭专业数据库" }).click()
    await expect(database).toBeHidden()
  })
}
