import { EVALUATION_WEIGHTS } from "./config";
import { WIN_SCORE } from "./evaluate";

// One display unit uses the placement-phase weight of one captured defender.
const UNIT = EVALUATION_WEIGHTS.placement.captured;
export function formatEvaluation(score: number | null | undefined): string {
  if (score == null) return "—";
  if (score === WIN_SCORE) return "+Win";
  if (score === -WIN_SCORE) return "−Win";
  const value = score / UNIT;
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(2)}`;
}

export function evaluationBalance(score: number | null | undefined): number {
  if (score == null) return 0;
  if (Math.abs(score) === WIN_SCORE) return Math.sign(score);
  return Math.max(-0.94, Math.min(0.94, Math.tanh(score / (UNIT * 4))));
}
