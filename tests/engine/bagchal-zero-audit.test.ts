import { describe, expect, it } from "vitest";
import {
  analyzeGame,
  analyzePosition,
  describeMove,
  reconstructGame,
} from "@/lib/bagchal-zero/analysis";
import {
  CLASSIFICATION_THRESHOLDS,
  EVALUATION_WEIGHTS,
} from "@/lib/bagchal-zero/config";
import {
  evaluationBalance,
  formatEvaluation,
} from "@/lib/bagchal-zero/display";
import {
  evaluate,
  positionFeatures,
  WIN_SCORE,
} from "@/lib/bagchal-zero/evaluate";
import { searchPosition, type PositionSearch } from "@/lib/bagchal-zero/search";
import { applyMove } from "@/lib/game/apply-move";
import { createInitialState } from "@/lib/game/initial-state";
import { getLegalMoves, isLegalMove } from "@/lib/game/legal-moves";
import { createPositionKey } from "@/lib/game/position-key";
import type { GameState, Move } from "@/lib/game/types";
import victories from "../fixtures/victories.json";
import { tacticalFixtures } from "../fixtures/analysis-tactics";

const games = (["orcas", "sharks"] as const).map((winner) => ({
  winner,
  moves: victories[winner] as Move[],
}));
const statesFor = (moves: Move[]) =>
  reconstructGame(moves, createInitialState());
const limits = { timeMs: 60_000, now: () => 0 };

function reversibleDetour(state: GameState): Move[] | null {
  for (const first of getLegalMoves(state)) {
    if (first.kind !== "step") continue;
    const one = applyMove(state, first);
    if (one.result) continue;
    for (const second of getLegalMoves(one)) {
      if (second.kind !== "step") continue;
      const two = applyMove(one, second);
      if (two.result) continue;
      const backFirst: Move = { kind: "step", from: first.to, to: first.from };
      if (!isLegalMove(two, backFirst)) continue;
      const three = applyMove(two, backFirst);
      if (three.result) continue;
      const backSecond: Move = {
        kind: "step",
        from: second.to,
        to: second.from,
      };
      if (!isLegalMove(three, backSecond)) continue;
      const four = applyMove(three, backSecond);
      if (!four.result && createPositionKey(four) === createPositionKey(state))
        return [first, second, backFirst, backSecond];
    }
  }
  return null;
}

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
  it("finds a forced second capture across legal defensive replies", () => {
    const states = statesFor(games[0].moves);
    const state = states[35];
    const first: Move = { kind: "capture", from: "e1", over: "d1", to: "c1" };
    const afterCapture = applyMove(state, first);
    for (const reply of getLegalMoves(afterCapture))
      expect(
        getLegalMoves(applyMove(afterCapture, reply)).some(
          (move) => move.kind === "capture",
        ),
      ).toBe(true);
    const search = searchPosition(state, {
      ...limits,
      maxDepth: 3,
      tacticalExtensions: 0,
    });
    expect(search.candidates[0].move).toEqual(first);
    expect(search.candidates[0].score).toBe(reference(state, 3, 0));
    expect(search.candidates[0].pv[2].kind).toBe("capture");
  });
  it.each(tacticalFixtures)(
    "$game ply $ply: $explanation",
    ({ game, ply, best }) => {
      const state = statesFor(victories[game] as Move[])[ply];
      const expected = reference(applyMove(state, best), 1, 0);
      const scores = getLegalMoves(state).map((move) =>
        reference(applyMove(state, move), 1, 0),
      );
      expect(expected).toBe(
        state.turn === "orcas" ? Math.max(...scores) : Math.min(...scores),
      );
      const result = searchPosition(state, {
        ...limits,
        maxDepth: 2,
        tacticalExtensions: 0,
      });
      expect(
        result.candidates.find(
          (candidate) =>
            JSON.stringify(candidate.move) === JSON.stringify(best),
        )?.score,
      ).toBe(expected);
      expect(result.candidates[0].score).toBe(expected);
      const direction = state.turn === "orcas" ? 1 : -1;
      expect(
        direction *
          (result.candidates[0].score - result.candidates.at(-1)!.score),
      ).toBeGreaterThan(0);
    },
  );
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
        const search = searchPosition(state, {
          ...limits,
          maxDepth: depth,
          tableSize,
          tacticalExtensions: 0,
        });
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
          expect(candidate.score).toBe(
            reference(applyMove(state, candidate.move), search.depth - 1, 0),
          );
      }
    }
    expect(deepest).toBe(5);
  }, 30000);

  it("agrees with exhaustive minimax when tactical extensions are enabled", () => {
    const orcaStates = statesFor(games[0].moves);
    const sharkStates = statesFor(games[1].moves);
    for (const state of [
      orcaStates[35],
      orcaStates[39],
      sharkStates[30],
      orcaStates.at(-3)!,
    ]) {
      for (const tableSize of [0, 20_000]) {
        const search = searchPosition(state, {
          ...limits,
          maxDepth: 3,
          tableSize,
        });
        for (const iteration of search.iterations!)
          expect(iteration.score).toBe(reference(state, iteration.depth, 2));
        for (const candidate of search.candidates)
          expect(candidate.score).toBe(
            reference(applyMove(state, candidate.move), search.depth - 1, 2),
          );
      }
    }
  }, 30000);

  it("reports actual completed iterations and bounded search statistics", () => {
    let clock = 0;
    const streamed: number[] = [];
    const result = searchPosition(statesFor(games[1].moves)[34], {
      maxDepth: 5,
      timeMs: 60_000,
      maxNodes: 10_000,
      now: () => clock++,
      tacticalExtensions: 0,
      onIteration: (iteration) => streamed.push(iteration.depth),
    });
    expect(result.iterations?.map((iteration) => iteration.depth)).toEqual(
      streamed,
    );
    expect(result.depth).toBe(streamed.at(-1));
    expect(result.depth).toBe(5);
    expect(result.nodes).toBeLessThanOrEqual(10_000);
    expect(result.durationMs).toBeGreaterThan(0);
    expect(result.nodesPerSecond).toBeGreaterThan(0);
    expect(result.tableHits).toBeLessThanOrEqual(result.tableProbes!);
    expect(result.iterations!.map((iteration) => iteration.nodes)).toEqual(
      [...result.iterations!]
        .map((iteration) => iteration.nodes)
        .sort((a, b) => a - b),
    );
  });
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

  it.each(games)(
    "analyzes the complete $winner game without changing its history",
    ({ moves, winner }) => {
      const before = structuredClone(moves);
      const states = statesFor(moves);
      const reports = analyzeGame(moves, states[0], {
        ...limits,
        maxDepth: 2,
        tacticalExtensions: 0,
      });
      expect(reports).toHaveLength(moves.length);
      for (let i = 0; i < reports.length; i++) {
        const report = reports[i];
        expect(report.side).toBe(states[i].turn);
        expect(report.actual).toEqual(moves[i]);
        expect(report.loss).not.toBeNull();
        expect(report.loss).toBeGreaterThanOrEqual(0);
        expect(report.best && isLegalMove(states[i], report.best)).toBe(true);
        expect(report.after).toBe(
          reference(applyMove(states[i], moves[i]), report.depth - 1, 0),
        );
      }
      expect(reports.at(-1)?.after).toBe(
        winner === "orcas" ? WIN_SCORE : -WIN_SCORE,
      );
      expect(
        new Set(reports.map((report) => report.before)).size,
      ).toBeGreaterThan(10);
      expect(moves).toEqual(before);
    },
    30000,
  );

  it("analyzes three complete legal games containing repeated-position detours", () => {
    const base = games[0];
    const states = statesFor(base.moves);
    const variants: Move[][] = [];
    for (let i = 40; i < base.moves.length && variants.length < 3; i++) {
      const detour = reversibleDetour(states[i]);
      if (detour)
        variants.push([
          ...base.moves.slice(0, i),
          ...detour,
          ...base.moves.slice(i),
        ]);
    }
    expect(variants).toHaveLength(3);
    for (const moves of variants) {
      const states = statesFor(moves);
      expect(states.at(-1)?.result?.winner).toBe("orcas");
      expect(new Set(states.map(createPositionKey)).size).toBeLessThan(
        states.length,
      );
      const reports = analyzeGame(moves, states[0], {
        ...limits,
        maxDepth: 2,
        tacticalExtensions: 0,
      });
      expect(reports).toHaveLength(moves.length);
      expect(reports.at(-1)?.after).toBe(WIN_SCORE);
      expect(
        reports.every((report) => report.loss !== null && report.loss >= 0),
      ).toBe(true);
    }
  }, 30000);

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

  it("does not reuse cached results across positions or different tactical horizons", () => {
    const states = statesFor(games[0].moves);
    const cache = new Map<string, PositionSearch>();
    const options = { ...limits, maxDepth: 1, cache, tacticalExtensions: 0 };
    const first = analyzePosition(states[0], games[0].moves[0], 0, options);
    const second = analyzePosition(states[1], games[0].moves[1], 1, options);
    expect(cache.size).toBe(2);
    expect(first.side).not.toBe(second.side);
    analyzePosition(states[0], games[0].moves[0], 0, options);
    expect(cache.size).toBe(2);
    analyzePosition(states[0], games[0].moves[0], 0, {
      ...options,
      tacticalExtensions: 1,
    });
    expect(cache.size).toBe(3);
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
    expect(evaluate(orcaStates[1])).toBeGreaterThan(0);
    expect(evaluate(sharkStates[34])).toBeLessThan(0);
    const tactical = orcaStates[11];
    expect(
      evaluate(
        applyMove(tactical, {
          kind: "capture",
          from: "a2",
          over: "a3",
          to: "a4",
        }),
      ),
    ).toBeGreaterThan(evaluate(tactical));
    expect(
      new Set(orcaStates.map((state) => evaluate(state))).size,
    ).toBeGreaterThan(10);
    expect(
      new Set(sharkStates.map((state) => evaluate(state))).size,
    ).toBeGreaterThan(10);
    expect(formatEvaluation(evaluate(initial))).toBe(
      `+${(evaluate(initial) / 300).toFixed(2)}`,
    );
    expect(formatEvaluation(300)).not.toBe(formatEvaluation(330));
    expect(evaluationBalance(330)).toBeGreaterThan(evaluationBalance(300));
    expect(evaluationBalance(-330)).toBeLessThan(evaluationBalance(-300));
  });

  it("applies every configured static feature with the intended side perspective", () => {
    const states = [
      ...statesFor(games[0].moves),
      ...statesFor(games[1].moves),
    ].filter((state) => !state.result);
    const features = [
      ["captured", 1],
      ["mobility", 1],
      ["trapped", -1],
      ["captureMoves", 1],
      ["threatened", 1],
      ["connectivity", -1],
      ["coverage", -1],
      ["escape", 1],
    ] as const;
    for (const [feature, sign] of features) {
      const read = (state: GameState) => {
        const values = positionFeatures(state);
        return feature === "captured"
          ? state.sharksCaptured
          : feature === "captureMoves"
            ? values.captures
            : values[feature];
      };
      const state = states.find((position) => read(position) > 0)!;
      expect(state).toBeDefined();
      const zero: typeof EVALUATION_WEIGHTS.placement = {
        captured: 0,
        mobility: 0,
        trapped: 0,
        captureMoves: 0,
        threatened: 0,
        connectivity: 0,
        coverage: 0,
        escape: 0,
      };
      const weights = {
        placement: { ...zero, [feature]: 1 },
        movement: { ...zero, [feature]: 1 },
      };
      expect(evaluate(state, weights)).toBe(sign * read(state));
    }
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

  it.each([11, 60])(
    "classifies a confirmed inferior move for the side to play at ply %i",
    (ply) => {
      const state = statesFor(games[0].moves)[ply];
      const search = searchPosition(state, {
        ...limits,
        maxDepth: 2,
        tacticalExtensions: 0,
      });
      const best = describeMove(state, search.candidates[0].move, ply, search);
      const worst = describeMove(
        state,
        search.candidates.at(-1)!.move,
        ply,
        search,
      );
      expect(best.classification).toBe("Good");
      expect(best.loss).toBe(0);
      expect(worst.provisional).toBe(false);
      expect(["Mistake", "Blunder"]).toContain(worst.classification);
      expect(worst.loss).toBeGreaterThanOrEqual(
        CLASSIFICATION_THRESHOLDS.mistake,
      );
    },
  );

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
