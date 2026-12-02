import { applyMove } from "@/lib/game/apply-move";
import { createPositionKey } from "@/lib/game/position-key";
import type { GameState, Move, Side } from "@/lib/game/types";
import {
  CLASSIFICATION_THRESHOLDS,
  EVALUATION_WEIGHTS,
  RELIABLE_SEARCH_DEPTH,
} from "./config";
import { positionFeatures, WIN_SCORE } from "./evaluate";
import {
  AnalysisCancelled,
  searchPosition,
  type Candidate,
  type PositionSearch,
  type SearchOptions,
} from "./search";

export type Classification =
  "Good" | "Inaccuracy" | "Mistake" | "Blunder" | "Provisional";
export interface MoveAnalysis {
  index: number;
  side: Side;
  actual: Move;
  best: Move | null;
  before: number | null;
  after: number | null;
  loss: number | null;
  candidates: Candidate[];
  pv: Move[];
  depth: number;
  provisional: boolean;
  classification: Classification;
  explanations: string[];
}
export interface AnalysisOptions extends SearchOptions {
  thresholds?: typeof CLASSIFICATION_THRESHOLDS;
  onPosition?: (result: MoveAnalysis, total: number) => void;
  cache?: Map<string, PositionSearch>;
}
const sameMove = (a: Move, b: Move) => JSON.stringify(a) === JSON.stringify(b);

export function reconstructGame(
  moves: readonly Move[],
  initialState: GameState,
): GameState[] {
  const states = [initialState];
  for (const move of moves)
    states.push(applyMove(states[states.length - 1], move));
  return states;
}

export function classifyMove(
  loss: number,
  provisional: boolean,
  thresholds = CLASSIFICATION_THRESHOLDS,
): Classification {
  if (provisional) return "Provisional";
  if (loss >= thresholds.blunder) return "Blunder";
  if (loss >= thresholds.mistake) return "Mistake";
  if (loss >= thresholds.inaccuracy) return "Inaccuracy";
  return "Good";
}

export function analyzePosition(
  state: GameState,
  actual: Move,
  index: number,
  options: AnalysisOptions,
): MoveAnalysis {
  if (options.cancelled?.()) throw new AnalysisCancelled();
  const key = `${createPositionKey(state)}:${options.maxDepth}:${options.timeMs}:${options.maxNodes ?? "unlimited"}:${options.tableSize ?? 20000}:${options.tacticalExtensions ?? 2}:${JSON.stringify(options.weights ?? EVALUATION_WEIGHTS)}`;
  let result = options.cache?.get(key);
  if (!result) {
    result = searchPosition(state, options);
    if (result.depth > 0 && options.cache) {
      if (options.cache.size >= 256)
        options.cache.delete(options.cache.keys().next().value!);
      options.cache.set(key, result);
    }
  }
  return describeMove(state, actual, index, result, options.thresholds);
}

export function describeMove(
  state: GameState,
  actual: Move,
  index: number,
  result: PositionSearch,
  thresholds = CLASSIFICATION_THRESHOLDS,
): MoveAnalysis {
  const next = applyMove(state, actual);
  const best = result.candidates[0];
  const played = result.candidates.find((candidate) =>
    sameMove(candidate.move, actual),
  );
  const direction = state.turn === "orcas" ? 1 : -1;
  const unavoidableLoss = best && direction * best.score === -WIN_SCORE;
  const loss =
    best && played
      ? unavoidableLoss
        ? 0
        : Math.max(0, direction * (best.score - played.score))
      : null;
  const previousBest = result.previousCandidates?.[0];
  const previousPlayed = result.previousCandidates?.find((candidate) =>
    sameMove(candidate.move, actual),
  );
  const previousLoss =
    previousBest && previousPlayed
      ? direction * previousBest.score === -WIN_SCORE
        ? 0
        : Math.max(0, direction * (previousBest.score - previousPlayed.score))
      : null;
  const stable =
    result.depth >= RELIABLE_SEARCH_DEPTH &&
    best &&
    previousBest &&
    sameMove(best.move, previousBest.move) &&
    loss !== null &&
    previousLoss !== null &&
    classifyMove(loss, false, thresholds) ===
      classifyMove(previousLoss, false, thresholds);
  const provisional =
    !played || result.depth < 2 || (!result.complete && !stable);
  const beforeFeatures = positionFeatures(state);
  const afterFeatures = positionFeatures(next);
  const explanations: string[] = [];
  if (
    state.turn === "sharks" &&
    afterFeatures.threatened > beforeFeatures.threatened
  )
    explanations.push("This move exposes more defenders to immediate capture.");
  if (
    state.turn === "sharks" &&
    afterFeatures.threatened < beforeFeatures.threatened
  )
    explanations.push("This move reduces immediate capture threats.");
  if (
    state.turn === "sharks" &&
    afterFeatures.mobility < beforeFeatures.mobility
  )
    explanations.push("This move reduces hunter mobility.");
  if (
    state.turn === "sharks" &&
    afterFeatures.mobility > beforeFeatures.mobility
  )
    explanations.push("This move increases hunter mobility.");
  if (
    state.turn === "orcas" &&
    actual.kind !== "capture" &&
    beforeFeatures.captures > 0
  )
    explanations.push("An immediate capture was available.");
  if (
    best &&
    played &&
    direction * best.score === WIN_SCORE &&
    direction * played.score !== WIN_SCORE
  )
    explanations.push(
      "The best move finds a forced winning sequence within the search.",
    );
  else if (played && direction * played.score === WIN_SCORE)
    explanations.push(
      "This move finds a forced winning sequence within the search.",
    );
  return {
    index,
    side: state.turn,
    actual,
    best: best?.move ?? null,
    before: best?.score ?? null,
    after: played?.score ?? null,
    loss,
    candidates: result.candidates.slice(0, 3),
    pv: best?.pv ?? [],
    depth: result.depth,
    provisional,
    classification:
      loss === null
        ? "Provisional"
        : classifyMove(loss, provisional, thresholds),
    explanations,
  };
}

export function analyzeGame(
  moveHistory: readonly Move[],
  initialState: GameState,
  options: AnalysisOptions,
): MoveAnalysis[] {
  const states = reconstructGame(moveHistory, initialState);
  const cache = options.cache ?? new Map<string, PositionSearch>();
  return moveHistory.map((move, index) => {
    const result = analyzePosition(states[index], move, index, {
      ...options,
      cache,
    });
    options.onPosition?.(result, moveHistory.length);
    return result;
  });
}
