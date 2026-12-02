import { describe, expect, it } from "vitest";
import {
  analyzePosition,
  describeMove,
  reconstructGame,
} from "@/lib/bagchal-zero/analysis";
import { CLASSIFICATION_THRESHOLDS } from "@/lib/bagchal-zero/config";
import {
  evaluationBalance,
  formatEvaluation,
} from "@/lib/bagchal-zero/display";
import {
  evaluate,
  positionFeatures,
  WIN_SCORE,
} from "@/lib/bagchal-zero/evaluate";
import { searchPosition } from "@/lib/bagchal-zero/search";
import { applyMove } from "@/lib/game/apply-move";
import { createInitialState } from "@/lib/game/initial-state";
import { getLegalMoves, isLegalMove } from "@/lib/game/legal-moves";
import { createPositionKey } from "@/lib/game/position-key";
import type { GameState, Move } from "@/lib/game/types";
import victories from "../fixtures/victories.json";

const games = (["orcas", "sharks"] as const).map((winner) => ({
  winner,
  moves: victories[winner] as Move[],
}));
const statesFor = (moves: Move[]) =>
  reconstructGame(moves, createInitialState());
const limits = { timeMs: 60_000, now: () => 0 };

// Deliberately uses neither pruning nor a transposition table.
function reference(
  state: GameState,
  depth: number,
  extensions: number,
): number {
  if (state.result) return evaluate(state);
  if (depth <= 0) {
    if (
      extensions === 0 ||
      !getLegalMoves({ ...state, turn: "orcas", result: null }).some(
        (move) => move.kind === "capture",
      )
    )
      return evaluate(state);
    depth = 1;
    extensions--;
  }
  const moves = getLegalMoves(state);
  if (!moves.length) return evaluate(state);
  const scores = moves.map((move) =>
    reference(applyMove(state, move), depth - 1, extensions),
  );
  return state.turn === "orcas" ? Math.max(...scores) : Math.min(...scores);
}

describe("BagchalZero audit", () => {
  it("inspects fixture solutions", () => {
    for (const [game, indices] of [[games[0], [10, 16, 20, 24, 30, 40, 48, 54, 58, 60]], [games[1], [2, 8, 14, 20, 26, 30, 32, 34, 36, 38, 40]]] as const) {
      const states = statesFor(game.moves);
      for (const i of indices) {
        const state = states[i];
        const candidates = getLegalMoves(state).map((move) => ({ move, score: reference(applyMove(state, move), 1, 0) }));
        candidates.sort((a, b) => (state.turn === "orcas" ? b.score - a.score : a.score - b.score));
        console.log(game.winner, i, JSON.stringify(candidates[0]), candidates.at(-1)?.score, positionFeatures(state));
      }
    }
  }, 30000);
  it("agrees with exhaustive minimax at each completed depth with and without a transposition table", () => {
    const opening = statesFor(games[0].moves);
    const ending = statesFor(games[1].moves);
    const cases = [
      { state: opening[0], depth: 2 },
      { state: opening[1], depth: 2 },
      { state: ending[34], depth: 5 },
      { state: ending[35], depth: 5 },
    ];
    let deepest = 0;
    for (const { state, depth } of cases) {
      for (const tableSize of [0, 20_000]) {
        const search = searchPosition(state, { ...limits, maxDepth: depth, tableSize, tacticalExtensions: 0 });
        deepest = Math.max(deepest, search.depth);
        for (const iteration of search.iterations!) {
          expect(iteration.score).toBe(reference(state, iteration.depth, 0));
          expect(iteration.pv[0]).toEqual(iteration.best);
          let position = state;
          for (const move of iteration.pv) {
            expect(isLegalMove(position, move)).toBe(true);
            position = applyMove(position, move);
          }
        }
        for (const candidate of search.candidates)
          expect(candidate.score).toBe(reference(applyMove(state, candidate.move), search.depth - 1, 0));
      }
    }
    expect(deepest).toBe(5);
  }, 30000);

  it("agrees with exhaustive minimax when tactical extensions are enabled", () => {
    const state = statesFor(games[0].moves).at(-3)!;
    const search = searchPosition(state, { ...limits, maxDepth: 2 });
    for (const candidate of search.candidates)
      expect(candidate.score).toBe(reference(applyMove(state, candidate.move), search.depth - 1, 2));
  }, 30000);
  it.each(games)(
    "replays every $winner-game ply without mutating recorded states",
    ({ moves, winner }) => {
      const initial = createInitialState();
      const originalMoves = structuredClone(moves);
      const states = reconstructGame(moves, initial);
      const board = { ...initial.board };
      let placed = 0;
      let captured = 0;
      expect(states[0]).toEqual(initial);
      for (let i = 0; i < moves.length; i++) {
        const move = moves[i];
        expect(isLegalMove(states[i], move)).toBe(true);
        if (move.kind === "place") {
          board[move.to] = "shark";
          placed++;
        } else {
          board[move.to] = board[move.from];
          delete board[move.from];
          if (move.kind === "capture") {
            delete board[move.over];
            captured++;
          }
        }
        const state = states[i + 1];
        expect(state.board).toEqual(board);
        expect(state.ply).toBe(i + 1);
        expect(state.turn).toBe((i + 1) % 2 ? "orcas" : "sharks");
        expect(state.sharksPlaced).toBe(placed);
        expect(state.sharksCaptured).toBe(captured);
        expect(state.phase).toBe(
          placed === 20 ? "shark-movement" : "shark-placement",
        );
        expect(
          Object.values(state.board).filter((piece) => piece === "shark"),
        ).toHaveLength(placed - captured);
        expect(state.history.at(-1)).toBe(createPositionKey(state));
        expect(applyMove(states[i], move)).toEqual(state);
      }
      expect(states.at(-1)?.result?.winner).toBe(winner);
      expect(moves).toEqual(originalMoves);
      expect(states[0]).toEqual(createInitialState());
      for (let i = states.length - 1; i >= 0; i--)
        expect(states[i]).toEqual(statesFor(moves.slice(0, i))[i]);
    },
  );

  it("uses side-to-move, phase and piece counts in position keys", () => {
    const initial = createInitialState();
    const key = createPositionKey(initial);
    expect(createPositionKey({ ...initial, turn: "orcas" })).not.toBe(key);
    expect(createPositionKey({ ...initial, phase: "shark-movement" })).not.toBe(
      key,
    );
    expect(createPositionKey({ ...initial, sharksPlaced: 1 })).not.toBe(key);
    expect(createPositionKey({ ...initial, sharksCaptured: 1 })).not.toBe(key);
    expect(
      createPositionKey(applyMove(initial, { kind: "place", to: "c3" })),
    ).not.toBe(key);
  });

  it("reports deterministic features, meaningful raw changes and extreme terminal scores", () => {
    const orcaStates = statesFor(games[0].moves);
    const sharkStates = statesFor(games[1].moves);
    const initial = orcaStates[0];
    expect(evaluate(initial)).toBe(evaluate(initial));
    const capturePosition = orcaStates.find(
      (state) => positionFeatures(state).captures > 0,
    )!;
    const capture = getLegalMoves({
      ...capturePosition,
      turn: "orcas",
      result: null,
    }).find((move) => move.kind === "capture")!;
    const hunterTurn = {
      ...capturePosition,
      turn: "orcas" as const,
      result: null,
    };
    expect(positionFeatures(hunterTurn).threatened).toBeGreaterThan(0);
    expect(applyMove(hunterTurn, capture).sharksCaptured).toBe(
      hunterTurn.sharksCaptured + 1,
    );
    expect(evaluate(orcaStates.at(-1)!)).toBe(WIN_SCORE);
    expect(evaluate(sharkStates.at(-1)!)).toBe(-WIN_SCORE);
    expect(positionFeatures(sharkStates.at(-1)!).trapped).toBe(4);
    expect(new Set(orcaStates.map((state) => evaluate(state))).size).toBeGreaterThan(10);
    expect(new Set(sharkStates.map((state) => evaluate(state))).size).toBeGreaterThan(10);
    expect(formatEvaluation(evaluate(initial))).toBe(
      `+${(evaluate(initial) / 300).toFixed(2)}`,
    );
    expect(formatEvaluation(300)).not.toBe(formatEvaluation(330));
    expect(evaluationBalance(330)).toBeGreaterThan(evaluationBalance(300));
    expect(evaluationBalance(-330)).toBeLessThan(evaluationBalance(-300));
  });

  it("compares best and played moves at the same horizon for both players", () => {
    for (const { moves } of games) {
      const states = statesFor(moves);
      for (const state of [states[0], states[1], states.at(-2)!]) {
        const search = searchPosition(state, {
          ...limits,
          maxDepth: 2,
          tacticalExtensions: 0,
        });
        const best = describeMove(
          state,
          search.candidates[0].move,
          state.ply,
          search,
        );
        const worst = describeMove(
          state,
          search.candidates.at(-1)!.move,
          state.ply,
          search,
        );
        expect(best.loss).toBe(0);
        expect(worst.loss).toBeGreaterThanOrEqual(0);
        expect(worst.after).toBe(search.candidates.at(-1)!.score);
      }
    }
  });

  it("classifies stable completed iterations under a budget, not incomplete iterations or unavoidable losses", () => {
    const state = statesFor(games[0].moves).at(-2)!;
    const search = searchPosition(state, {
      ...limits,
      maxDepth: 3,
      tacticalExtensions: 0,
    });
    const best = search.candidates[0];
    const worst = search.candidates.at(-1)!;
    const stable = {
      ...search,
      depth: 3,
      complete: false,
      previousCandidates: search.candidates,
    };
    const result = describeMove(state, worst.move, 0, stable);
    expect(result.provisional).toBe(false);
    expect(result.loss).toBeGreaterThanOrEqual(
      CLASSIFICATION_THRESHOLDS.mistake,
    );
    expect(["Mistake", "Blunder"]).toContain(result.classification);
    expect(describeMove(state, best.move, 0, stable).loss).toBe(0);
    expect(
      describeMove(state, worst.move, 0, {
        ...stable,
        previousCandidates: undefined,
      }).provisional,
    ).toBe(true);
    const forcedLoss = {
      ...stable,
      candidates: stable.candidates.map((candidate) => ({
        ...candidate,
        score: -WIN_SCORE,
      })),
      previousCandidates: stable.candidates.map((candidate) => ({
        ...candidate,
        score: -WIN_SCORE,
      })),
    };
    expect(describeMove(state, worst.move, 0, forcedLoss).loss).toBe(0);
  });
});
