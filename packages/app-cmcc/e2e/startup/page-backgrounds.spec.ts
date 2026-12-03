import { expect, test } from "@playwright/test"
import { setupGeneralChat } from "./general-chat.fixture"
import { homeTeam, setupHomePage } from "./home-fixture"

const white = "rgb(255, 255, 255)"

test("desktop pages and history sidebar share a pure-white base", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await setupHomePage(page, { models: true, teams: true, history: true })
  await page.route("**/api/dockapi/cases/overview?*", (route) =>
    route.fulfill({ json: { code: 200, data: { groups: [] } } }),
  )

  await page.goto("/app")
  await expect(homeTeam(page)).toBeVisible()
  await expect(page.locator('.cmcc-home[data-home-mode="research"]')).toHaveCSS("background-color", white)

  const sidebar = page.locator("#cmcc-business-sidebar")
  const nav = sidebar.getByRole("navigation")
  await expect(sidebar).toHaveCSS("background-color", white)
  await nav.getByRole("button", { name: "新对话", exact: true }).click()
  await expect(homeTeam(page)).toHaveAccessibleName("切换专家团，当前：灵犀")
  await expect(page.locator(".cmcc-home")).toHaveCSS("background-color", white)

  for (const [name, selector] of [
    ["产业洞察", ".cmcc-expert-center"],
    ["AI Wiki", ".cmcc-overview-page"],
    ["DeepLens 拍照即懂", '[data-testid="cmcc-deeplens-showcase"]'],
    ["案例库", '[data-page="cmcc-cases"]'],
  ] as const) {
    await nav.getByRole("button", { name, exact: true }).click()
    const canvas = page.locator(selector)
    await expect(canvas).toBeVisible()
    await expect(canvas).toHaveCSS("background-color", white)
    await expect(canvas).toHaveCSS("background-image", "none")
  }
  await expect(page.getByText("暂无符合条件的案例")).toBeVisible()
  await page.screenshot({ path: info.outputPath("desktop-page-background.png"), animations: "disabled" })
})

test("historical chats keep the input surround and conversation white", async ({ page }) => {
  const chat = await setupGeneralChat(page, { turns: 1 })
  await page.goto("/app")
  await page.locator("#cmcc-business-sidebar").getByRole("button", { name: new RegExp(chat.session.title) }).click()

  const conversation = page.locator('[data-cmcc-general-chat="true"]')
  const dock = conversation.locator('[data-component="session-prompt-dock"]')
  await expect(conversation).toHaveCSS("background-color", white)
  await expect(dock.locator("..")).toHaveCSS("background-color", white)
  await expect(dock).toHaveCSS("background-color", white)
})

test("mobile workspace uses a pure-white base without a gradient", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setupHomePage(page, { models: true, teams: true })

  await page.goto("/mobile")
  const canvas = page.locator(".di-mobile")
  await expect(canvas).toBeVisible()
  await expect(canvas).toHaveCSS("background-color", white)
  await expect(canvas).toHaveCSS("background-image", "none")
  await page.screenshot({ path: info.outputPath("mobile-page-background.png"), animations: "disabled" })
})
