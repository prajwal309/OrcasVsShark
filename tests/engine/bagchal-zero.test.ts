import { describe, expect, it } from "vitest";
import {
  analyzeGame,
  analyzePosition,
  classifyMove,
  reconstructGame,
} from "@/lib/bagchal-zero/analysis";
import { evaluate, WIN_SCORE } from "@/lib/bagchal-zero/evaluate";
import { AnalysisCancelled, searchPosition } from "@/lib/bagchal-zero/search";
import {
  evaluationBalance,
  formatEvaluation,
} from "@/lib/bagchal-zero/display";
import { applyMove } from "@/lib/game/apply-move";
import { createInitialState } from "@/lib/game/initial-state";
import { isLegalMove } from "@/lib/game/legal-moves";
import type { GameState, Move } from "@/lib/game/types";
import victories from "../fixtures/victories.json";

const replay = (moves: Move[]) =>
  reconstructGame(moves, createInitialState()).at(-1)!;
const limits = { maxDepth: 1, timeMs: 60_000, now: () => 0 };

describe("BagchalZero", () => {
  it("reconstructs the recorded game without mutating its initial state and rejects illegal history", () => {
    const initial = createInitialState();
    const moves = (victories.orcas as Move[]).slice(0, 5);
    const states = reconstructGame(moves, initial);
    expect(states).toHaveLength(6);
    expect(states.at(-1)).toEqual(replay(moves));
    expect(initial).toEqual(createInitialState());
    expect(() =>
      reconstructGame([{ kind: "place", to: "a1" }], initial),
    ).toThrow();
  });

  it.each(["orcas", "sharks"] as const)(
    "finds a forced immediate %s win with canonical legal moves",
    (winner) => {
      const moves = victories[winner] as Move[];
      const state = replay(moves.slice(0, -1));
      const found = searchPosition(state, limits);
      expect(found.depth).toBe(1);
      expect(
        found.candidates.every((candidate) =>
          isLegalMove(state, candidate.move),
        ),
      ).toBe(true);
      expect(applyMove(state, found.candidates[0].move).result?.winner).toBe(
        winner,
      );
      expect(found.candidates[0].score).toBe(
        winner === "orcas" ? WIN_SCORE : -WIN_SCORE,
      );
      const terminal = applyMove(state, found.candidates[0].move);
      expect(searchPosition(terminal, limits).terminalScore).toBe(
        evaluate(terminal),
      );
    },
  );

  it("detects a missed immediate capture and scores both player perspectives", () => {
    const state: GameState = {
      ...createInitialState(),
      turn: "orcas",
      sharksPlaced: 5,
      sharksCaptured: 4,
      board: { a1: "orca", e1: "orca", a5: "orca", e5: "orca", b1: "shark" },
    };
    const missed: Move = { kind: "step", from: "a1", to: "a2" };
    const result = analyzePosition(state, missed, 0, limits);
    expect(result.best?.kind).toBe("capture");
    expect(result.loss).toBeGreaterThan(0);
    expect(result.explanations).toContain(
      "An immediate capture was available.",
    );
    expect(result.provisional).toBe(true);
    expect(
      evaluate({
        ...state,
        result: { winner: "orcas", reason: "five-captures" },
      }),
    ).toBe(WIN_SCORE);
    expect(
      evaluate({
        ...state,
        result: { winner: "sharks", reason: "immobilization" },
      }),
    ).toBe(-WIN_SCORE);
  });

  it("uses configured loss thresholds and does not label insufficient search as a blunder", () => {
    expect(classifyMove(100, false)).toBe("Inaccuracy");
    expect(classifyMove(200, false)).toBe("Mistake");
    expect(classifyMove(400, false)).toBe("Blunder");
    expect(classifyMove(100_000, true)).toBe("Provisional");
    expect(
      classifyMove(100, false, { inaccuracy: 150, mistake: 300, blunder: 500 }),
    ).toBe("Good");
  });

  it.each(["orcas", "sharks"] as const)(
    "measures evaluation loss from the %s player's perspective",
    (side) => {
      const moves = victories[side] as Move[];
      const state = replay(moves.slice(0, -1));
      const ranked = searchPosition(state, limits).candidates;
      const actual = ranked.at(-1)!;
      const result = analyzePosition(state, actual.move, 0, limits);
      expect(result.side).toBe(side);
      expect(result.loss).toBe(
        (side === "orcas" ? 1 : -1) * (ranked[0].score - actual.score),
      );
      expect(result.loss).toBeGreaterThanOrEqual(0);
    },
  );

  it("never treats repeated positions as automatic draws", () => {
    const initial = createInitialState();
    const repeated = {
      ...initial,
      history: [initial.history[0], initial.history[0], initial.history[0]],
    };
    const a = searchPosition(initial, limits);
    const b = searchPosition(repeated, limits);
    expect(b.candidates).toEqual(a.candidates);
    expect(b.terminalScore).toBeNull();
  });

  it("cancels before completing a search and reports progressive positions", () => {
    expect(() =>
      searchPosition(createInitialState(), {
        ...limits,
        cancelled: () => true,
      }),
    ).toThrow(AnalysisCancelled);
    const moves = (victories.orcas as Move[]).slice(0, 2);
    const reported: number[] = [];
    const result = analyzeGame(moves, createInitialState(), {
      ...limits,
      onPosition: (position) => reported.push(position.index),
    });
    expect(reported).toEqual([0, 1]);
    expect(result).toHaveLength(2);
  });

  it("reports only completed iterations and respects the node limit", () => {
    const depths: number[] = [];
    const result = searchPosition(createInitialState(), {
      maxDepth: 20,
      timeMs: 60_000,
      maxNodes: 200,
      now: () => 0,
      onIteration: (iteration) => {
        expect(iteration.complete).toBe(false);
        expect(iteration.candidates.length).toBeGreaterThan(0);
        depths.push(iteration.depth);
      },
    });
    expect(result.nodes).toBeLessThanOrEqual(200);
    expect(result.complete).toBe(false);
    expect(result.depth).toBe(depths.at(-1) ?? 0);
    expect(result.depth).toBeLessThan(20);
  });

  it("formats capture-weight units and bounds the evaluation bar", () => {
    expect(formatEvaluation(720)).toBe("+2.40");
    expect(formatEvaluation(-405)).toBe("−1.35");
    expect(formatEvaluation(0)).toBe("0.00");
    expect(formatEvaluation(WIN_SCORE)).toBe("+Win");
    expect(evaluationBalance(0)).toBe(0);
    expect(evaluationBalance(300)).toBeGreaterThan(0);
    expect(evaluationBalance(-300)).toBeLessThan(0);
    expect(evaluationBalance(20_000)).toBeLessThan(1);
    expect(evaluationBalance(WIN_SCORE)).toBe(1);
  });
});
