"use client";

import { useId, useState } from "react";
import {
  formatEvaluation,
  evaluationBalance,
} from "@/lib/bagchal-zero/display";
import type { AnalysisReport } from "@/lib/bagchal-zero/analysis.worker";
import { formatMove } from "@/lib/game/notation";
import type { Move } from "@/lib/game/types";

export function evaluationTone(score: number | null | undefined) {
  return score == null || score === 0
    ? "analysis-score-balanced"
    : score > 0
      ? "analysis-score-hunter"
      : "analysis-score-defender";
}

export function AnalysisGraph({
  scores,
  results,
  moves,
  index,
  onNavigate,
}: {
  scores: (number | null)[];
  results: (AnalysisReport | undefined)[];
  moves: Move[];
  index: number;
  onNavigate: (index: number) => void;
}) {
  const id = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const x = (i: number) => 38 + (i * 540) / Math.max(1, moves.length);
  const y = (score: number) => 75 - evaluationBalance(score) * 55;
  const selected = hover ?? index;
  const move = selected ? moves[selected - 1] : undefined;
  const change = (i: number) =>
    i > 0 && scores[i] != null && scores[i - 1] != null
      ? scores[i]! - scores[i - 1]!
      : null;
  const text = `${selected === 0 ? "Start" : `${selected}. ${move ? formatMove(move) : ""}`} · ${formatEvaluation(scores[selected])} · change ${formatEvaluation(change(selected))}`;
  const color = (i: number, score: number) => {
    const classification = results[i - 1]?.move?.classification;
    return classification === "Blunder"
      ? "var(--analysis-blunder)"
      : classification === "Mistake"
        ? "var(--analysis-mistake)"
        : classification === "Inaccuracy"
          ? "var(--analysis-inaccuracy)"
          : score > 0
            ? "var(--analysis-hunter-ink)"
            : score < 0
              ? "var(--analysis-defender-ink)"
              : "var(--text)";
  };
  return (
    <section className="analysis-chart" aria-label="Evaluation history">
      <div className="analysis-chart-heading">
        <h2>Evaluation history</h2>
        <div className="analysis-chart-readout">
          <span>
            Selected ·{" "}
            <b className={evaluationTone(scores[index])}>
              {formatEvaluation(scores[index])}
            </b>
          </span>
          <span
            className={
              hover === null
                ? "analysis-chart-hover-hidden"
                : evaluationTone(scores[hover])
            }
            aria-hidden={hover === null}
          >
            {hover === null ? "\u00a0" : text}
          </span>
        </div>
      </div>
      <svg
        viewBox="0 0 600 165"
        className="analysis-graph"
        aria-label="Evaluation graph"
      >
        <defs>
          <clipPath id={`${id}-positive`}>
            <rect x="38" y="20" width="540" height="55" />
          </clipPath>
          <clipPath id={`${id}-negative`}>
            <rect x="38" y="75" width="540" height="55" />
          </clipPath>
        </defs>
        <text x="31" y="25" textAnchor="end" className="analysis-axis-hunter">
          +
        </text>
        <text x="31" y="79" textAnchor="end">
          0
        </text>
        <text
          x="31"
          y="130"
          textAnchor="end"
          className="analysis-axis-defender"
        >
          −
        </text>
        {scores.slice(1).map((score, offset) => {
          const previous = scores[offset];
          if (score == null || previous == null) return null;
          const points = `${x(offset)},75 ${x(offset)},${y(previous)} ${x(offset + 1)},${y(score)} ${x(offset + 1)},75`;
          return (
            <g key={offset}>
              <polygon
                points={points}
                className="analysis-chart-positive"
                clipPath={`url(#${id}-positive)`}
              />
              <polygon
                points={points}
                className="analysis-chart-negative"
                clipPath={`url(#${id}-negative)`}
              />
              <line
                x1={x(offset)}
                y1={y(previous)}
                x2={x(offset + 1)}
                y2={y(score)}
                className="analysis-chart-line analysis-line-hunter"
                clipPath={`url(#${id}-positive)`}
              />
              <line
                x1={x(offset)}
                y1={y(previous)}
                x2={x(offset + 1)}
                y2={y(score)}
                className="analysis-chart-line analysis-line-defender"
                clipPath={`url(#${id}-negative)`}
              />
            </g>
          );
        })}
        <line
          x1="38"
          y1="75"
          x2="578"
          y2="75"
          className="analysis-chart-zero"
        />
        <line
          x1={x(index)}
          y1="20"
          x2={x(index)}
          y2="130"
          className="analysis-chart-marker"
        />
        {scores.map((score, i) =>
          score == null ? null : (
            <g
              key={i}
              role="button"
              tabIndex={0}
              aria-label={`Go to position ${i}: ${formatEvaluation(score)}`}
              onClick={() => onNavigate(i)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onNavigate(i);
                }
              }}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            >
              <title>{`${i === 0 ? "Start" : `${i}. ${formatMove(moves[i - 1])}`} · ${formatEvaluation(score)} · change ${formatEvaluation(change(i))}`}</title>
              <circle cx={x(i)} cy={y(score)} r="10" fill="transparent" />
              <circle
                cx={x(i)}
                cy={y(score)}
                r={index === i ? 5 : 3.5}
                fill={color(i, score)}
              />
            </g>
          ),
        )}
        {[0, Math.floor(moves.length / 2), moves.length]
          .filter((v, i, values) => values.indexOf(v) === i)
          .map((i) => (
            <text key={i} x={x(i)} y="151" textAnchor="middle">
              {i === 0 ? "Start" : `Move ${Math.ceil(i / 2)}`}
            </text>
          ))}
      </svg>
    </section>
  );
}
