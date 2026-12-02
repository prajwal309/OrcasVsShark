import { applyMove } from "@/lib/game/apply-move";
import { NODES } from "@/lib/game/graph";
import { getLegalMoves } from "@/lib/game/legal-moves";
import { createPositionKey } from "@/lib/game/position-key";
import type { GameState, Move } from "@/lib/game/types";
import { EVALUATION_WEIGHTS } from "./config";
import { evaluate, WIN_SCORE } from "./evaluate";

export type Candidate = { move: Move; score: number; pv: Move[] };
export interface SearchOptions {
  maxDepth: number;
  timeMs: number;
  maxNodes?: number;
  tableSize?: number;
  tacticalExtensions?: number;
  weights?: typeof EVALUATION_WEIGHTS;
  now?: () => number;
  cancelled?: () => boolean;
  onDepth?: (depth: number) => void;
  onIteration?: (result: PositionSearch) => void;
}
export interface PositionSearch {
  candidates: Candidate[];
  previousCandidates?: Candidate[];
  depth: number;
  nodes: number;
  complete: boolean;
  terminalScore: number | null;
  durationMs?: number;
  nodesPerSecond?: number;
  tableProbes?: number;
  tableHits?: number;
  iterations?: SearchIteration[];
}
export interface SearchIteration {
  depth: number;
  nodes: number;
  durationMs: number;
  score: number;
  best: Move;
  pv: Move[];
}
type Entry = {
  key: string;
  depth: number;
  score: number;
  bound: "exact" | "lower" | "upper";
  pv: Move[];
};
const TIMEOUT = Symbol("timeout");
export class AnalysisCancelled extends Error {
  constructor() {
    super("Analysis cancelled");
  }
}
const sameMove = (a: Move, b: Move) => JSON.stringify(a) === JSON.stringify(b);

// Deterministic 32-bit Zobrist keys; the full position key verifies collisions.
let seed = 0x712a4f3d;
function randomKey() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed >>> 0;
}
const pieces = NODES.map(() => [randomKey(), randomKey()]);
const turns = [randomKey(), randomKey()];
const placed = Array.from({ length: 21 }, randomKey);
const captured = Array.from({ length: 21 }, randomKey);
function hash(state: GameState): number {
  let value =
    turns[state.turn === "orcas" ? 0 : 1] ^
    placed[state.sharksPlaced] ^
    captured[state.sharksCaptured];
  for (let i = 0; i < NODES.length; i++) {
    const piece = state.board[NODES[i]];
    if (piece) value ^= pieces[i][piece === "orca" ? 0 : 1];
  }
  return value >>> 0;
}

export function searchPosition(
  state: GameState,
  options: SearchOptions,
): PositionSearch {
  if (
    !Number.isInteger(options.maxDepth) ||
    options.maxDepth < 1 ||
    !Number.isFinite(options.timeMs) ||
    options.timeMs <= 0 ||
    (options.tableSize !== undefined &&
      (!Number.isInteger(options.tableSize) || options.tableSize < 0)) ||
    (options.maxNodes !== undefined &&
      (!Number.isInteger(options.maxNodes) || options.maxNodes < 1)) ||
    (options.tacticalExtensions !== undefined &&
      (!Number.isInteger(options.tacticalExtensions) ||
        options.tacticalExtensions < 0 ||
        options.tacticalExtensions > 4))
  )
    throw new Error("Invalid analysis search limits.");
  const now = options.now ?? (() => performance.now());
  const started = now();
  const deadline = started + options.timeMs;
  const table = new Map<number, Entry>();
  const limit = options.tableSize ?? 20_000;
  const weights = options.weights ?? EVALUATION_WEIGHTS;
  const extensionLimit = options.tacticalExtensions ?? 2;
  let nodes = 0;
  let tableProbes = 0;
  let tableHits = 0;
  const check = () => {
    if (options.cancelled?.()) throw new AnalysisCancelled();
    if (now() >= deadline) throw TIMEOUT;
    if (options.maxNodes !== undefined && nodes >= options.maxNodes)
      throw TIMEOUT;
  };
  const initial = getLegalMoves(state);
  if (!initial.length)
    return {
      candidates: [],
      depth: 0,
      nodes,
      complete: true,
      terminalScore: state.result ? evaluate(state, weights) : null,
      durationMs: Math.max(0, now() - started),
      nodesPerSecond: 0,
      tableProbes: 0,
      tableHits: 0,
      iterations: [],
    };
  const direction = state.turn === "orcas" ? 1 : -1;
  const order = (moves: Move[], preferred?: Move) =>
    [...moves].sort(
      (a, b) =>
        (preferred && sameMove(b, preferred) ? 100 : 0) +
        (b.kind === "capture" ? 10 : 0) -
        (preferred && sameMove(a, preferred) ? 100 : 0) -
        (a.kind === "capture" ? 10 : 0),
    );

  function search(
    position: GameState,
    depth: number,
    alpha: number,
    beta: number,
    extensions: number,
  ): { score: number; pv: Move[] } {
    check();
    nodes++;
    if (position.result) return { score: evaluate(position, weights), pv: [] };
    if (depth <= 0) {
      if (extensions <= 0)
        return { score: evaluate(position, weights), pv: [] };
      const hunters = getLegalMoves({
        ...position,
        turn: "orcas",
        result: null,
      });
      if (!hunters.some((m) => m.kind === "capture"))
        return { score: evaluate(position, weights), pv: [] };
      // Extend both captures and defensive replies; never declare repetition a draw.
      depth = 1;
      extensions--;
    }
    const key = createPositionKey(position),
      hashKey = hash(position);
    const entry = table.get(hashKey);
    const cached = entry?.key === key ? entry : undefined;
    if (extensions === extensionLimit && limit > 0) {
      tableProbes++;
      if (cached && cached.depth >= depth) tableHits++;
    }
    const originalAlpha = alpha,
      originalBeta = beta;
    // Extension budget affects the horizon, so only cache the regular search.
    if (cached && extensions === extensionLimit && cached.depth >= depth) {
      if (cached.bound === "exact")
        return { score: cached.score, pv: cached.pv };
      if (cached.bound === "lower") alpha = Math.max(alpha, cached.score);
      else beta = Math.min(beta, cached.score);
      if (alpha >= beta) return { score: cached.score, pv: cached.pv };
    }
    const moves = order(getLegalMoves(position), cached?.pv[0]);
    if (!moves.length) return { score: evaluate(position, weights), pv: [] };
    const maximizing = position.turn === "orcas";
    let best = maximizing ? -Infinity : Infinity;
    let pv: Move[] = [];
    for (const move of moves) {
      const child = search(
        applyMove(position, move),
        depth - 1,
        alpha,
        beta,
        extensions,
      );
      if (maximizing ? child.score > best : child.score < best) {
        best = child.score;
        pv = [move, ...child.pv];
      }
      if (maximizing) alpha = Math.max(alpha, best);
      else beta = Math.min(beta, best);
      if (alpha >= beta) break;
    }
    if (extensions === extensionLimit && limit > 0) {
      if (table.size >= limit && !table.has(hashKey))
        table.delete(table.keys().next().value!);
      table.set(hashKey, {
        key,
        depth,
        score: best,
        pv,
        bound:
          best <= originalAlpha
            ? "upper"
            : best >= originalBeta
              ? "lower"
              : "exact",
      });
    }
    return { score: best, pv };
  }

  // No incomplete iteration is used to compare moves.
  let candidates: Candidate[] = [];
  let previousCandidates: Candidate[] | undefined;
  let reached = 0;
  let complete = true;
  const iterations: SearchIteration[] = [];
  const snapshot = (finished: boolean): PositionSearch => {
    const durationMs = Math.max(0, now() - started);
    return {
      candidates,
      previousCandidates,
      depth: reached,
      nodes,
      complete: finished,
      terminalScore: null,
      durationMs,
      nodesPerSecond:
        durationMs > 0 ? Math.round((nodes * 1000) / durationMs) : 0,
      tableProbes,
      tableHits,
      iterations: [...iterations],
    };
  };
  for (let depth = 1; depth <= options.maxDepth; depth++) {
    try {
      const iteration: Candidate[] = [];
      for (const move of order(initial, candidates[0]?.move)) {
        check();
        const child = search(
          applyMove(state, move),
          depth - 1,
          -Infinity,
          Infinity,
          extensionLimit,
        );
        iteration.push({ move, score: child.score, pv: [move, ...child.pv] });
      }
      iteration.sort((a, b) => direction * (b.score - a.score));
      previousCandidates = candidates.length ? candidates : undefined;
      candidates = iteration;
      reached = depth;
      iterations.push({
        depth,
        nodes,
        durationMs: Math.max(0, now() - started),
        score: candidates[0].score,
        best: candidates[0].move,
        pv: candidates[0].pv,
      });
      options.onDepth?.(depth);
      options.onIteration?.(snapshot(false));
      if (Math.abs(candidates[0].score) === WIN_SCORE) break;
    } catch (error) {
      if (error !== TIMEOUT) throw error;
      complete = false;
      break;
    }
  }
  return snapshot(complete);
}
