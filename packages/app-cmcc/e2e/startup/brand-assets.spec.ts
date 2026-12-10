import { expect, test, type Locator } from "@playwright/test"
import { selectHomeTeam, setupHomePage } from "./home-fixture"
import { expectPageBrandBar } from "../utils/expect-page-brand-bar"

test.use({ locale: "zh-CN", reducedMotion: "reduce" })
const baseline = process.env.MARKDOWN_PHASE?.startsWith("logo-before")

async function ready(image: Locator, source: string | RegExp) {
  await expect(image).toBeVisible()
  if (!baseline) await expect(image).toHaveAttribute("src", source)
  await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true)
  if (!baseline) {
    await expect(image).toHaveCSS("object-fit", "contain")
    const painted = await image.evaluate((node: HTMLImageElement) => {
      const canvas = document.createElement("canvas")
      canvas.width = 160
      canvas.height = Math.ceil((160 * node.naturalHeight) / node.naturalWidth)
      const context = canvas.getContext("2d")!
      context.drawImage(node, 0, 0, canvas.width, canvas.height)
      return context
        .getImageData(0, 0, canvas.width, canvas.height)
        .data.filter((value, index) => index % 4 === 3 && value > 16).length
    })
    expect(painted).toBeGreaterThan(100)
  }
}

for (const width of [1440, 390]) {
  for (const mode of ["chat", "research"])
    test(`brand in ${mode} homepage and sidebar at ${width}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 })
      await setupHomePage(page, { models: true })
      const started = Date.now()
      await page.goto("/app")
      if (mode === "research") await page.getByRole("button", { name: "深度研究", exact: true }).click()
      const sidebar = page.locator('aside[aria-label="CMCC conversations"]')
      const brand = sidebar.locator(".cmcc-sidebar-brand")
      const title = brand.getByText("深度洞察", { exact: true })
      await expect(brand.locator("img")).toHaveCount(0)
      await expect(title).toHaveCSS("font-size", "20px")
      await expect(title).toHaveCSS("font-weight", "700")
      await expect(title).toHaveCSS("color", "rgb(23, 28, 38)")
      await brand.screenshot({ path: info.outputPath("sidebar-title.png") })
      await sidebar.getByRole("button", { name: "隐藏左栏", exact: true }).click()
      const opener = page.getByRole("button", { name: "展开左栏", exact: true })
      await expect(opener.locator("svg")).toBeVisible()
      await expect(opener.locator("img")).toHaveCount(0)
      if (width < 760) {
        await expect.poll(() => sidebar.evaluate((node) => node.getBoundingClientRect().width)).toBeLessThanOrEqual(1)
      } else {
        await expect(sidebar).toHaveCSS("width", "64px")
        await expect(title).toHaveCount(0)
        await opener.click()
        await expect(title).toBeVisible()
      }
      await ready(page.locator(".cmcc-page-brandbar img"), "/brand/mobileai-horizontal.svg")
      if (mode === "chat" && !baseline) await selectHomeTeam(page, "灵犀")
      const greeting = page.locator(".cmcc-home-greeting")
      const avatar = greeting.locator("img")
      await ready(avatar, mode === "research" ? /\/deepinsight[-.]/ : /draft-lingxi/)
      await expect(greeting).toHaveText(mode === "research" ? "您好，我是您的 深度研究专家团" : "您好，我是 灵犀")
      await expect(page.locator(".cmcc-home-brand img")).toHaveCount(0)
      await expect(page.locator(".cmcc-home-brand h1")).toHaveText("DeepInsight深度洞察")
      await expect(page.locator('[data-component="session-new-composer"]')).toBeVisible()
      if (!baseline) await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/brand/logo.svg")
      const geometry = await page.locator(".cmcc-home").evaluate((node) => {
        const image = node.querySelector(".cmcc-home-greeting img")!.getBoundingClientRect()
        const title = node.querySelector(".cmcc-home-brand h1")!.getBoundingClientRect()
        const composer = node.querySelector('[data-component="session-new-composer"]')!.getBoundingClientRect()
        return {
          image: { x: image.x, y: image.y, width: image.width, height: image.height },
          title: { x: title.x, y: title.y, width: title.width, height: title.height },
          composer: { x: composer.x, y: composer.y, width: composer.width, height: composer.height },
        }
      })
      expect(geometry.image.x).toBeCloseTo(geometry.title.x, 1)
      expect(geometry.title.x).toBeCloseTo(geometry.composer.x, 1)
      expect(geometry.image.y + geometry.image.height).toBeLessThanOrEqual(geometry.title.y)
      expect(geometry.image.width).toBeCloseTo(width >= 1440 ? 57.024 : 36, 1)
      console.log(JSON.stringify({ benchmark: "brand-home-ready", mode, width, ms: Date.now() - started, geometry }))
      await page.screenshot({ path: info.outputPath("homepage.png") })
    })

  test(`DeepLens uses the shared page brand bar at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 })
    await setupHomePage(page)
    await page.goto("/deeplens")
    if (width < 760) await page.getByRole("button", { name: "隐藏左栏", exact: true }).click()
    await page.getByRole("img", { name: "移动智能 MobileAI", exact: true }).hover({ trial: true })
    await expectPageBrandBar(page, page.locator(".product-name"))
    await expect(page.locator(".product-name")).toHaveText("DeepLens拍照即懂")
    const showcase = page.getByTestId("cmcc-deeplens-showcase")
    const canvas = showcase.locator(".deeplens-canvas")
    await expect(canvas).toHaveAttribute("data-scene-index", "0")
    const qr = showcase.getByAltText("DeepLens 手机体验二维码")
    await expect(showcase.locator(".phone-caption")).toHaveText("01 / 08")
    await expect(showcase.locator(".phone-caption")).toHaveCSS("justify-content", "flex-end")
    await expect.poll(() => qr.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    await expect(showcase.locator(".scene-dot")).toHaveCount(8)
    const qa = showcase.getByRole("button", { name: "查看围绕内容多轮问答" })
    await qa.click()
    await expect(qa).toHaveAttribute("aria-pressed", "true")
    await expect(showcase.locator(".stage-intro h2")).toHaveText("围绕内容多轮问答")
    await expect(showcase.getByAltText("DeepLens 智能问答", { exact: true })).toHaveCSS("opacity", "1")
    await expect(showcase.getByAltText("DeepLens 拍照和上传首页", { exact: true })).toHaveCSS("opacity", "0")
    const geometry = await canvas.evaluate((el) => {
      const box = (selector: string) => el.querySelector(selector)!.getBoundingClientRect()
      const rect = el.getBoundingClientRect()
      const stage = box(".demo-stage")
      const phone = box(".phone")
      return {
        ratio: rect.width / rect.height,
        scale: rect.width / 1360,
        titleX: box(".product-name").left, columnX: box(".scan-column").left,
        stageRatio: stage.width / stage.height,
        phoneX: (phone.left + phone.width / 2 - stage.left) / stage.width,
        separated: box(".capability-qa").right < phone.left && box(".capability-questions").left > phone.right,
        dotsClear: box(".scene-progress").bottom <= box(".workflow").top + 0.5,
      }
    })
    expect(geometry.ratio).toBeCloseTo(1360 / 860, 3)
    expect(geometry.columnX - geometry.titleX).toBeCloseTo(13 * geometry.scale, 0)
    expect(geometry.stageRatio).toBeCloseTo(725 / 654, 2)
    expect(geometry.phoneX).toBeCloseTo(0.5, 2)
    expect(geometry.separated && geometry.dotsClear).toBe(true)
    await page.screenshot({ path: info.outputPath("deeplens.png") })
    await showcase.getByRole("button", { name: "场景 8", exact: true }).click()
    await expect(showcase.locator(".scene-count")).toHaveText("08 / 08")
    await showcase.getByRole("button", { name: /拍照上传/ }).click()
    await expect(canvas).toHaveAttribute("data-scene-index", "0")
    if (width < 760) await page.getByRole("button", { name: "展开左栏", exact: true }).click()
    await page.getByRole("button", { name: "产业洞察", exact: true }).click()
    await expectPageBrandBar(page, page.getByRole("heading", { name: "产业洞察专家团" }))
  })

  test(`landing header, footer and favicon use the standalone brand mark at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route("**/*.mp4", (route) => route.abort())
    await page.goto("/landing/index.html")
    const header = page.locator(".topbar .brand img")
    await ready(header, "/brand/logo.svg")
    await expect(page.locator(".topbar .brand")).toContainText("DeepInsight")
    if (!baseline) await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/brand/logo.svg")
    await page.screenshot({ path: info.outputPath("landing-header.png") })
    const footer = page.locator(".prime-brand img")
    await footer.scrollIntoViewIfNeeded()
    await ready(footer, "/brand/logo.svg")
    await page.screenshot({ path: info.outputPath("landing-footer.png") })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })

  test(`product introduction uses the standalone mark without clipping at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/product-intro/index.html")
    await ready(page.locator(".brand-mark"), "/brand/logo.svg")
    if (!baseline) await expect(page.locator(".brand-mark")).toHaveCSS("border-radius", "0px")
    await page.screenshot({ path: info.outputPath("product-intro.png") })
  })
}

test("public SVG responses retain the supplied artwork and proper MIME", async ({ request }) => {
  test.skip(!!baseline)
  for (const [file, bytes] of [
    ["logo.svg", 2583],
    ["mobileai-horizontal.svg", 10868],
  ] as const) {
    const response = await request.get(`/brand/${file}`)
    expect(response.status()).toBe(200)
    expect(response.headers()["content-type"]).toContain("image/svg+xml")
    expect((await response.body()).length).toBe(bytes)
  }
})
