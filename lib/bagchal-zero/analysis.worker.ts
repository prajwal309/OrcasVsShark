import { createPositionKey } from "@/lib/game/position-key";
import type { GameState, Move } from "@/lib/game/types";
import { describeMove, type MoveAnalysis } from "./analysis";
import { ANALYSIS_MODES, type AnalysisMode } from "./config";
import { searchPosition, type PositionSearch } from "./search";

export type AnalysisRequest = {
  requestId: number;
  state: GameState;
  move?: Move;
  index: number;
  mode: AnalysisMode;
  force?: boolean;
};
export type AnalysisReport = {
  index: number;
  mode: AnalysisMode;
  search: PositionSearch;
  move: MoveAnalysis | null;
};
export type AnalysisResponse =
  | {
      kind: "result";
      requestId: number;
      report: AnalysisReport;
      finished: boolean;
    }
  | { kind: "error"; requestId: number; message: string };

const cache = new Map<string, PositionSearch>();
self.onmessage = (event: MessageEvent<AnalysisRequest>) => {
  try {
    const { state, move, index, mode, force, requestId } = event.data;
    const limits = ANALYSIS_MODES[mode];
    if (!limits) throw new Error("Invalid analysis mode.");
    const key = `${createPositionKey(state)}:${mode}`;
    const report = (search: PositionSearch, finished: boolean) => {
      const payload: AnalysisReport = {
        index,
        mode,
        search,
        move: move ? describeMove(state, move, index, search) : null,
      };
      self.postMessage({
        kind: "result",
        requestId,
        report: payload,
        finished,
      } satisfies AnalysisResponse);
    };
    let result = force ? undefined : cache.get(key);
    if (!result) {
      result = searchPosition(state, {
        ...limits,
        onIteration: (iteration) => report(iteration, false),
      });
      if (result.complete || result.depth > 0) {
        if (cache.size >= 256) cache.delete(cache.keys().next().value!);
        cache.set(key, result);
      }
    }
    report(result, true);
  } catch (error) {
    self.postMessage({
      kind: "error",
      requestId: event.data.requestId,
      message: error instanceof Error ? error.message : "Analysis failed.",
    } satisfies AnalysisResponse);
  }
};
