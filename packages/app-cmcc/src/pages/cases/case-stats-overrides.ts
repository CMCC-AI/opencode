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
}

export function caseStatsOverride(caseCode: string | undefined) {
  if (!caseCode) return undefined
  return CASE_STATS_OVERRIDES[caseCode]
}
