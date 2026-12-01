import { createSignal, lazy, Show, type Component, type ParentComponent } from "solid-js"

type Parts = [
  ParentComponent<{ sessionID: () => string; active: () => boolean }>,
  Component<{ readOnly?: boolean }>,
  Component<{ readOnly?: boolean }>,
]

function historyView(load: () => Promise<Parts>) {
  return lazy(async () => {
    const [Provider, Process, Results] = await load()
    const View: Component<{ id: string }> = (props) => {
      const [results, setResults] = createSignal(false)
      return (
        <Provider sessionID={() => props.id} active={() => true}>
          <div class="di-mobile-research">
            <div class="di-mobile-research-tabs" role="group" aria-label="研究详情">
              <button type="button" aria-pressed={!results()} onClick={() => setResults(false)}>研究内容</button>
              <button type="button" aria-pressed={results()} onClick={() => setResults(true)}>研究结果</button>
            </div>
            <div class="di-mobile-research-content">
              <Show when={results()} fallback={<Process readOnly />}><Results readOnly /></Show>
            </div>
          </div>
        </Provider>
      )
    }
    return { default: View }
  })
}

export const workbenches = {
  "deepinsight": historyView(() => Promise.all([
    import("../session/deepinsight/workbench-context").then((m) => m.DeepInsightWorkbenchProvider),
    import("../session/deepinsight/deepinsight-session-view").then((m) => m.DeepInsightSessionView),
    import("../session/deepinsight/deepinsight-results-panel").then((m) => m.DeepInsightResultsPanel),
  ])),
  "deeptrading": historyView(() => Promise.all([
    import("../session/deeptrading/workbench-context").then((m) => m.DeepTradingWorkbenchProvider),
    import("../session/deeptrading/deeptrading-session-view").then((m) => m.DeepTradingSessionView),
    import("../session/deeptrading/deeptrading-results-panel").then((m) => m.DeepTradingResultsPanel),
  ])),
  "shoppers-pro": historyView(() => Promise.all([
    import("../session/shoppers/workbench-context").then((m) => m.ShoppersWorkbenchProvider),
    import("../session/shoppers/shoppers-session-view").then((m) => m.ShoppersSessionView),
    import("../session/shoppers/shoppers-results-panel").then((m) => m.ShoppersResultsPanel),
  ])),
  "deepinspect": historyView(() => Promise.all([
    import("../session/deepinspect/workbench-context").then((m) => m.DeepInspectWorkbenchProvider),
    import("../session/deepinspect/deepinspect-session-view").then((m) => m.DeepInspectSessionView),
    import("../session/deepinspect/deepinspect-results-panel").then((m) => m.DeepInspectResultsPanel),
  ])),
  "zhengqi-visit-intel": historyView(() => Promise.all([
    import("../session/zhengqi/workbench-context").then((m) => m.ZhengqiWorkbenchProvider),
    import("../session/zhengqi/zhengqi-session-view").then((m) => m.ZhengqiSessionView),
    import("../session/zhengqi/zhengqi-results-panel").then((m) => m.ZhengqiResultsPanel),
  ])),
  "deepgeo": historyView(() => Promise.all([
    import("../session/deepgeo/workbench-context").then((m) => m.DeepGeoWorkbenchProvider),
    import("../session/deepgeo/deepgeo-session-view").then((m) => m.DeepGeoSessionView),
    import("../session/deepgeo/deepgeo-results-panel").then((m) => m.DeepGeoResultsPanel),
  ])),
  "ai-for-science-team": historyView(() => Promise.all([
    import("../session/ai-science/workbench-context").then((m) => m.AiScienceWorkbenchProvider),
    import("../session/ai-science/ai-science-session-view").then((m) => m.AiScienceSessionView),
    import("../session/ai-science/ai-science-results-panel").then((m) => m.AiScienceResultsPanel),
  ])),
  "mstock": historyView(() => Promise.all([
    import("../session/mstock/workbench-context").then((m) => m.MstockWorkbenchProvider),
    import("../session/mstock/mstock-session-view").then((m) => m.MstockSessionView),
    import("../session/mstock/mstock-results-panel").then((m) => m.MstockResultsPanel),
  ])),
}

export type MobileWorkbench = keyof typeof workbenches

export function hasWorkbench(id: string): id is MobileWorkbench {
  return Object.hasOwn(workbenches, id)
}
