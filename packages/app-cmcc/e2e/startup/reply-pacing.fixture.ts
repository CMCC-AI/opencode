import { expect, type Page } from "@playwright/test"

export const replyBurst = "澄".repeat(448)

// Sample painted frames, not intermediate DOM mutations within the same flush.
export async function observeReplyPaints(page: Page, selector: string) {
  await page.addInitScript(({ selector, marker, total }) => {
    let previous = 0
    const sample = () => {
      const size = document.querySelector(selector)?.textContent?.split(marker).length ?? 1
      const count = size - 1
      if (count > 0 && count !== previous) {
        previous = count
        performance.mark("cmcc-reply-paint", { detail: count })
      }
      if (count < total) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  }, { selector, marker: replyBurst[0]!, total: replyBurst.length * 2 })
}

export async function checkBurst(page: Page, end: number, paced: boolean | "history") {
  const read = () => page.evaluate(() =>
    performance.getEntriesByName("cmcc-reply-paint").map((entry) => (entry as PerformanceMark).detail as number),
  )
  await expect.poll(async () => (await read()).at(-1)).toBe(end)
  const start = end - replyBurst.length
  const paints = await read()
  if (paced === "history") expect(paints).toEqual([end])
  else expect(paints.some((n) => n > start && n < end), JSON.stringify(paints)).toBe(paced)
}
