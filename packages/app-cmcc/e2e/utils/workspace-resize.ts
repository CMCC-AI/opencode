import { expect, type Locator, type Page } from "@playwright/test"

export async function expectWorkspaceDrag(page: Page, panel: Locator) {
  const handle = panel.getByRole("separator", { name: "调整工作区宽度" })
  const width = () => panel.evaluate((element) => Math.round(element.getBoundingClientRect().width))
  const dragBy = async (offset: number) => {
    const box = (await handle.boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + offset, y, { steps: 4 })
    await page.mouse.up()
  }
  await expect(handle).toBeVisible()
  const before = await width()
  await dragBy(-60)
  await expect.poll(width).toBe(before + 60)
  await dragBy(30)
  await expect.poll(width).toBe(before + 30)
  return before + 30
}
