import { describe, expect, test } from "bun:test"
import { caseStatsOverride } from "./case-stats-overrides"

describe("caseStatsOverride", () => {
  test("overrides elapsed time and report length for the targeted case", () => {
    expect(caseStatsOverride("09e7292f-b202-4344-aa18-6ecea57eeaff")).toEqual({
      elapsedMs: 4_402_000, // 1小时13分钟22秒
      reportCharCount: 31_000, // 3.1万字
    })
  })

  test("overrides only the report length for the second case", () => {
    expect(caseStatsOverride("b3596681-029d-4ff5-9feb-dc1d54af2aae")).toEqual({
      reportCharCount: 25_000, // 2.5万字
    })
  })

  test("leaves every other case untouched", () => {
    expect(caseStatsOverride("00000000-0000-0000-0000-000000000000")).toBeUndefined()
    expect(caseStatsOverride("")).toBeUndefined()
    expect(caseStatsOverride(undefined)).toBeUndefined()
  })
})
