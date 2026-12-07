import { describe, expect, test } from "bun:test"
import { CMCC_DEEP_RESEARCH_PRODUCT, cmccHistoryProduct } from "./cmcc-history-product"

describe("CMCC history product labels", () => {
  test("labels declared research and Lingxi types independently of loaded messages", () => {
    expect(CMCC_DEEP_RESEARCH_PRODUCT.label).toBe("深度研究")
    expect(cmccHistoryProduct("deepinsight", "deepinsight/deepinsight-team-lead")).toBe(CMCC_DEEP_RESEARCH_PRODUCT)
    expect(cmccHistoryProduct("deepinsight", "build", "deepinsight/deepinsight-team-lead")).toBe(
      CMCC_DEEP_RESEARCH_PRODUCT,
    )
    expect(cmccHistoryProduct("deepinsight", "deepinsight/deepinsight-quick")).toBe(CMCC_DEEP_RESEARCH_PRODUCT)
    expect(cmccHistoryProduct("deepinsight", "build", "deepinsight/deepinsight-quick")).toBe(CMCC_DEEP_RESEARCH_PRODUCT)
    expect(cmccHistoryProduct("deepinsight", "build", "build")).toBe(CMCC_DEEP_RESEARCH_PRODUCT)
    expect(cmccHistoryProduct("deepinsight", "mstock/mstock")).toBe(CMCC_DEEP_RESEARCH_PRODUCT)
    expect(cmccHistoryProduct("lingxi", "deepinsight/deepinsight-quick")?.label).toBe("通用对话")
  })

  test("maps supported agent types to Chinese product labels", () => {
    const cases = [
      ["DeepInsight", "深度研究"],
      ["lingxi", "通用对话"],
      ["deeplens", "拍照即懂"],
      ["zhengqi-visit-intel", "AI+政企"],
      ["deepinspect", "AI+巡察"],
      ["deeptrading", "AI+财经"],
      ["mstock", "多股对比"],
      ["shoppers-pro", "AI+推荐"],
      ["ai-for-science-team", "AI+科研"],
      ["ai-scientist", "AI+科研"],
      ["deepgeo", "AI+位置"],
    ] as const

    for (const [agentType, label] of cases) {
      expect(cmccHistoryProduct(agentType)?.label).toBe(label)
    }
  })

  test("normalizes whitespace and case without exposing unknown technical names", () => {
    expect(cmccHistoryProduct("  DEEPTRADING  ")?.label).toBe("AI+财经")
    expect(cmccHistoryProduct("unsupported-agent")).toBeUndefined()
    expect(cmccHistoryProduct(undefined)).toBeUndefined()
  })

  test("recognizes DeepLens by its recorded agent when the binding is missing", () => {
    const product = cmccHistoryProduct("deeplens")
    expect(cmccHistoryProduct(undefined, "deeplens/deeplens-quick")).toBe(product)
    expect(cmccHistoryProduct(undefined, "build", "deeplens/deeplens-quick")).toBe(product)
    expect(cmccHistoryProduct("deepinsight", "deeplens/deeplens-quick")).toBe(CMCC_DEEP_RESEARCH_PRODUCT)
    expect(cmccHistoryProduct(undefined, "build")).toBeUndefined()
  })

  test("uses a distinct palette for each visible product", () => {
    const agentTypes = [
      "deepinsight",
      "deeplens",
      "zhengqi-visit-intel",
      "deepinspect",
      "deeptrading",
      "shoppers-pro",
      "ai-for-science-team",
      "deepgeo",
    ]
    const products = agentTypes.map((agentType) => cmccHistoryProduct(agentType))

    expect(products.every(Boolean)).toBe(true)
    expect(new Set(products.map((product) => product?.backgroundColor)).size).toBe(agentTypes.length)
  })
})
