// Frontend-only stat overrides for individual published cases, keyed by caseCode.
// Corrects the displayed metrics for specific cases without touching backend data;
// cases not listed here are completely unaffected.
export const CASE_STATS_OVERRIDES: Record<string, { elapsedMs?: number; reportCharCount?: number }> = {
  "09e7292f-b202-4344-aa18-6ecea57eeaff": {
    elapsedMs: (3_600 + 13 * 60 + 22) * 1_000, // 1小时13分钟22秒
    reportCharCount: 31_000, // 3.1万字
  },
  "b3596681-029d-4ff5-9feb-dc1d54af2aae": {
    reportCharCount: 25_000, // 2.5万字
  },
  "c66bcd38-69c0-4474-a351-1729c5952ac1": {
    elapsedMs: (3_600 + 14 * 60 + 32) * 1_000, // 1小时14分钟32秒
  },
  "d7a0a8f3-ac53-4011-909b-645beae97b3c": {
    elapsedMs: (3_600 + 11 * 60 + 3) * 1_000, // 1小时11分钟3秒
  },
}

export function caseStatsOverride(caseCode: string | undefined) {
  if (!caseCode) return undefined
  return CASE_STATS_OVERRIDES[caseCode]
}
