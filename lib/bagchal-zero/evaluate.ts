import { ADJACENCY, NODES } from "@/lib/game/graph";
import { getLegalMovesFrom } from "@/lib/game/legal-moves";
import type { GameState } from "@/lib/game/types";
import { EVALUATION_WEIGHTS, type EvaluationWeights } from "./config";

export const WIN_SCORE = 100_000;

export function positionFeatures(state: GameState) {
  const hunterState = { ...state, turn: "orcas" as const, result: null };
  let mobility = 0,
    trapped = 0,
    captures = 0,
    connectivity = 0,
    coverage = 0,
    escape = 0;
  const threatened = new Set<string>();
  for (const node of NODES) {
    if (state.board[node] === "orca") {
      const moves = getLegalMovesFrom(hunterState, node);
      mobility += moves.length;
      if (!moves.length) trapped++;
      for (const move of moves) {
        if (move.kind === "capture") {
          captures++;
          threatened.add(move.over);
        } else {
          escape += ADJACENCY[move.to].filter((n) => !state.board[n]).length;
        }
      }
    } else if (state.board[node] === "shark") {
      connectivity += ADJACENCY[node].filter(
        (n) => state.board[n] === "shark",
      ).length;
      coverage += ADJACENCY[node].length;
    }
  }
  return {
    mobility,
    trapped,
    captures,
    threatened: threatened.size,
    connectivity,
    coverage,
    escape,
  };
}

/** Scores are always from the hunter (Orca/Tiger) perspective. */
export function evaluate(
  state: GameState,
  weights: typeof EVALUATION_WEIGHTS = EVALUATION_WEIGHTS,
): number {
  if (state.result)
    return state.result.winner === "orcas" ? WIN_SCORE : -WIN_SCORE;
  const f = positionFeatures(state);
  const w: EvaluationWeights =
    weights[state.phase === "shark-placement" ? "placement" : "movement"];
  const score =
    state.sharksCaptured * w.captured +
    f.mobility * w.mobility -
    f.trapped * w.trapped +
    f.captures * w.captureMoves +
    f.threatened * w.threatened -
    f.connectivity * w.connectivity -
    f.coverage * w.coverage +
    f.escape * w.escape;
  return Math.max(-WIN_SCORE + 1, Math.min(WIN_SCORE - 1, score));
}
