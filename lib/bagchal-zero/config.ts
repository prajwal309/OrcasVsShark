export interface EvaluationWeights {
  captured: number;
  mobility: number;
  trapped: number;
  captureMoves: number;
  threatened: number;
  connectivity: number;
  coverage: number;
  escape: number;
}

export const EVALUATION_WEIGHTS: Record<
  "placement" | "movement",
  EvaluationWeights
> = {
  placement: {
    captured: 300,
    mobility: 12,
    trapped: 150,
    captureMoves: 20,
    threatened: 35,
    connectivity: 3,
    coverage: 2,
    escape: 4,
  },
  movement: {
    captured: 340,
    mobility: 16,
    trapped: 180,
    captureMoves: 25,
    threatened: 45,
    connectivity: 4,
    coverage: 3,
    escape: 6,
  },
};

export const CLASSIFICATION_THRESHOLDS = {
  inaccuracy: 80,
  mistake: 180,
  blunder: 350,
};
export const RELIABLE_SEARCH_DEPTH = 3;

export const ANALYSIS_MODES = {
  quick: { maxDepth: 12, timeMs: 250, maxNodes: 10_000 },
  standard: { maxDepth: 20, timeMs: 1000, maxNodes: 40_000 },
  deep: { maxDepth: 20, timeMs: 5000, maxNodes: 150_000 },
} as const;
export type AnalysisMode = keyof typeof ANALYSIS_MODES;
