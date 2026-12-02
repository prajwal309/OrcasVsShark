"use client";

import { useEffect, useEffectEvent, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CirclePause,
  CirclePlay,
  Cpu,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Board } from "@/components/board/board";
import { applyMove } from "@/lib/game/apply-move";
import { getLegalMoves, getLegalMovesFrom } from "@/lib/game/legal-moves";
import { formatMove } from "@/lib/game/notation";
import {
  reconstructGame,
  type Classification,
  type MoveAnalysis,
} from "@/lib/bagchal-zero/analysis";
import { ANALYSIS_MODES, type AnalysisMode } from "@/lib/bagchal-zero/config";
import {
  evaluationBalance,
  formatEvaluation,
} from "@/lib/bagchal-zero/display";
import { themeLabels, type BoardTheme } from "@/lib/presentation/board-themes";
import type { GameState, Move, NodeId, Side } from "@/lib/game/types";
import { AnalysisGraph, evaluationTone } from "./analysis-graph";
import { useAnalysis } from "./use-analysis";

function moveMark(move: MoveAnalysis | null | undefined) {
  if (!move || move.provisional)
    return { mark: "·", label: "Provisional", className: "provisional" };
  if (move.classification === "Blunder")
    return { mark: "??", label: "Blunder", className: "blunder" };
  if (move.classification === "Mistake")
    return { mark: "?", label: "Mistake", className: "mistake" };
  if (move.classification === "Inaccuracy")
    return { mark: "?!", label: "Inaccuracy", className: "inaccuracy" };
  if (move.loss === 0) return { mark: "!", label: "Great", className: "great" };
  return { mark: "✓", label: "Good", className: "good" };
}

export function GameAnalysis({
  moves,
  initialState,
  theme,
  motion = true,
  onClose,
}: {
  moves: Move[];
  initialState: GameState;
  theme: BoardTheme;
  motion?: boolean;
  onClose: () => void;
}) {
  const [states] = useState(() => reconstructGame(moves, initialState));
  const [index, setIndex] = useState(0);
  const [variation, setVariation] = useState<GameState[]>([]);
  const [selected, setSelected] = useState<NodeId | null>(null);
  const engine = useAnalysis(states, moves);
  const labels = themeLabels(theme);
  const report = engine.results[index];
  const result = index > 0 ? engine.results[index - 1]?.move : null;
  const position = variation.at(-1) ?? states[index];
  const score = variation.length
    ? null
    : (report?.search.terminalScore ??
      report?.search.candidates[0]?.score ??
      (index === moves.length ? engine.results[index - 1]?.move?.after : null));
  const scores = states.map(
    (_, i) =>
      engine.results[i]?.search.terminalScore ??
      engine.results[i]?.search.candidates[0]?.score ??
      (i === moves.length ? engine.results[i - 1]?.move?.after : null) ??
      null,
  );
  const currentMark = moveMark(result);

  function navigate(next: number) {
    const target = Math.max(0, Math.min(moves.length, next));
    setIndex(target);
    setVariation([]);
    setSelected(null);
    engine.prioritize(target);
  }
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      (event.target instanceof Element &&
        event.target.closest(
          ".game-board, input, select, textarea, [contenteditable=true]",
        ))
    )
      return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      navigate(index - 1);
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      navigate(index + 1);
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  function onNode(node: NodeId) {
    const candidate = getLegalMoves(position).find(
      (move) =>
        move.to === node && (move.kind === "place" || move.from === selected),
    );
    if (candidate) {
      setVariation((previous) => [...previous, applyMove(position, candidate)]);
      setSelected(null);
    } else if (
      position.board[node] === (position.turn === "orcas" ? "orca" : "shark")
    ) {
      setSelected(selected === node ? null : node);
    }
  }
  function playLine(line: Move[], length: number) {
    let next = states[index];
    const positions: GameState[] = [];
    for (const move of line.slice(0, length)) {
      next = applyMove(next, move);
      positions.push(next);
    }
    setVariation(positions);
    setSelected(null);
  }
  function navigateCategory(side: Side, category: Classification | "Best") {
    const matches = moves.flatMap((_, i) => {
      const move = engine.results[i]?.move;
      if (!move || move.provisional || move.side !== side) return [];
      const match =
        category === "Best"
          ? move.loss === 0
          : move.classification === category;
      return match ? [i + 1] : [];
    });
    const next = matches.find((i) => i > index) ?? matches[0];
    if (next !== undefined) navigate(next);
  }
  function nextBlunder(direction: 1 | -1) {
    for (
      let i = direction > 0 ? index : index - 2;
      i >= 0 && i < moves.length;
      i += direction
    ) {
      if (engine.results[i]?.move?.classification === "Blunder") {
        navigate(i + 1);
        return;
      }
    }
  }
  function summary(side: Side) {
    const sideMoves = moves.flatMap((_, i) =>
      states[i].turn === side ? [engine.results[i]?.move] : [],
    );
    const reliable = sideMoves.filter(
      (move): move is MoveAnalysis =>
        !!move && !move.provisional && move.loss !== null,
    );
    const accuracy =
      sideMoves.length > 0 && reliable.length === sideMoves.length
        ? `${Math.round(reliable.reduce((sum, move) => sum + 100 / (1 + move.loss! / 200), 0) / reliable.length)}%`
        : "—";
    return { reliable, accuracy };
  }
  const legal = selected ? getLegalMovesFrom(position, selected) : [];
  const workingDepth =
    engine.working === null
      ? 0
      : (engine.results[engine.working]?.search.depth ?? 0);
  const progress = moves.length
    ? Math.round((engine.completed * 100) / moves.length)
    : 100;
  return (
    <div className={`site-shell theme-${theme} ${motion ? "" : "no-motion"}`}>
      <main className="main-content analysis-page">
        <header className="analysis-header">
          <div>
            <p className="analysis-eyebrow">POST-GAME REVIEW</p>
            <h1>
              BagchalZero <span>analysis</span>
            </h1>
          </div>
          <button className="analysis-back" onClick={onClose}>
            <ArrowLeft size={16} aria-hidden="true" /> Back to game
          </button>
        </header>
        <div className="analysis-layout">
          <div className="analysis-board-column">
            <div className="analysis-board-row">
              <div
                className="analysis-eval-bar"
                role="meter"
                aria-label="Position evaluation"
                aria-valuemin={-100}
                aria-valuemax={100}
                aria-valuenow={Math.round(evaluationBalance(score) * 100)}
                aria-valuetext={
                  score == null
                    ? "Evaluation unavailable"
                    : `${formatEvaluation(score)}, positive favors ${labels.sides.orcas}`
                }
              >
                <div
                  className="analysis-eval-hunter"
                  style={{ height: `${(evaluationBalance(score) + 1) * 50}%` }}
                />
                <span className="analysis-eval-zero" aria-hidden="true" />
                <strong className={evaluationTone(score)}>
                  {formatEvaluation(score)}
                </strong>
              </div>
              <div className="board-surface analysis-board-surface">
                <Board
                  state={position}
                  selected={selected}
                  moves={legal}
                  flipped={false}
                  onNode={onNode}
                  theme={theme}
                  motionEnabled={false}
                  recommendedMove={
                    variation.length ? null : report?.search.candidates[0]?.move
                  }
                  mistakeMove={
                    variation.length ||
                    !result ||
                    !["Mistake", "Blunder"].includes(result.classification)
                      ? null
                      : result.actual
                  }
                />
              </div>
            </div>
            <div className="analysis-board-toolbar">
              <div>
                <strong>
                  Position {index} / {moves.length}
                </strong>
                <span>
                  {variation.length
                    ? ` · exploring ${variation.length} alternative move(s)`
                    : ` · ${labels.sides[states[index].turn]} to move`}
                </span>
              </div>
              {variation.length > 0 && (
                <button
                  className="analysis-return"
                  onClick={() => {
                    setVariation([]);
                    setSelected(null);
                  }}
                >
                  <RotateCcw size={14} /> Return to game position
                </button>
              )}
              <div className="analysis-controls" aria-label="Move navigation">
                <button
                  aria-label="First"
                  title="First move"
                  onClick={() => navigate(0)}
                  disabled={index === 0}
                >
                  <ChevronsLeft size={19} />
                </button>
                <button
                  aria-label="Previous"
                  title="Previous move"
                  onClick={() => navigate(index - 1)}
                  disabled={index === 0}
                >
                  <ChevronLeft size={19} />
                </button>
                <button
                  aria-label="Next"
                  title="Next move"
                  onClick={() => navigate(index + 1)}
                  disabled={index === moves.length}
                >
                  <ChevronRight size={19} />
                </button>
                <button
                  aria-label="Last"
                  title="Last move"
                  onClick={() => navigate(moves.length)}
                  disabled={index === moves.length}
                >
                  <ChevronsRight size={19} />
                </button>
              </div>
            </div>
            <AnalysisGraph
              scores={scores}
              results={engine.results}
              moves={moves}
              index={index}
              onNavigate={navigate}
            />
            <p className="analysis-scale">
              Positive favors {labels.sides.orcas}; negative favors{" "}
              {labels.sides.sharks}. One unit equals the placement-phase weight
              of one captured {labels.defender.toLowerCase()}. Scores are
              heuristic, not chess centipawns.
            </p>
          </div>
          <aside className="analysis-sidebar" aria-label="Analysis details">
            <section className="analysis-panel analysis-engine">
              <div className="analysis-panel-heading">
                <div className="analysis-engine-icon">
                  <Cpu size={18} />
                </div>
                <div>
                  <h2>BagchalZero</h2>
                  <p>LOCAL ANALYSIS ENGINE</p>
                </div>
                <strong
                  className={`analysis-engine-score ${evaluationTone(score)}`}
                >
                  {variation.length ? "—" : formatEvaluation(score)}
                </strong>
              </div>
              <div className="analysis-engine-meta">
                <span>
                  Depth{" "}
                  <b>
                    {variation.length ? "—" : (report?.search.depth ?? 0)} /{" "}
                    {ANALYSIS_MODES[report?.mode ?? engine.mode].maxDepth}
                  </b>
                </span>
                <span>
                  {variation.length
                    ? "Exploring"
                    : report?.search.complete
                      ? "Complete"
                      : "Provisional"}
                </span>
              </div>
              {!variation.length && report?.search.durationMs !== undefined && (
                <div className="analysis-search-stats">
                  {report.search.nodes.toLocaleString()} nodes ·{" "}
                  {(report.search.nodesPerSecond ?? 0).toLocaleString()} nodes/s
                  · {(report.search.durationMs / 1000).toFixed(2)}s · TT{" "}
                  {report.search.tableProbes
                    ? Math.round(
                        ((report.search.tableHits ?? 0) * 100) /
                          report.search.tableProbes,
                      )
                    : 0}
                  % hits
                </div>
              )}
              <div className="analysis-progress-track">
                <span style={{ width: `${progress}%` }} />
              </div>
              <div className="analysis-progress-text" role="status">
                {engine.busy
                  ? `Analyzing position ${(engine.working ?? 0) + 1} of ${states.length} · depth ${workingDepth} · ${progress}%`
                  : engine.message ||
                    `Analyzed ${engine.completed} of ${moves.length} moves · ${progress}%`}
              </div>
              <div className="analysis-engine-actions">
                <label>
                  <span className="sr-only">Analysis mode</span>
                  <select
                    value={engine.mode}
                    disabled={engine.busy}
                    onChange={(event) =>
                      engine.changeMode(event.target.value as AnalysisMode)
                    }
                  >
                    {Object.keys(ANALYSIS_MODES).map((name) => (
                      <option key={name} value={name}>
                        {name[0].toUpperCase() + name.slice(1)}
                      </option>
                    ))}
                  </select>
                </label>
                {engine.busy ? (
                  <button onClick={engine.cancel}>
                    <CirclePause size={15} /> Cancel analysis
                  </button>
                ) : (
                  <button onClick={engine.resume}>
                    <CirclePlay size={15} /> Resume analysis
                  </button>
                )}
                <button
                  onClick={() => engine.deepen(index)}
                  disabled={variation.length > 0}
                >
                  <Sparkles size={15} /> Deeper
                </button>
              </div>
              <h3 className="analysis-section-label">BEST CONTINUATIONS</h3>
              {variation.length ? (
                <p className="analysis-empty">
                  Return to the recorded position to view engine lines.
                </p>
              ) : report?.search.candidates.length ? (
                <ol className="analysis-candidates">
                  {report.search.candidates.slice(0, 3).map((candidate, i) => (
                    <li key={JSON.stringify(candidate.move)}>
                      <span className="analysis-candidate-rank">{i + 1}</span>
                      <strong className={evaluationTone(candidate.score)}>
                        {formatEvaluation(candidate.score)}
                      </strong>
                      <div className="analysis-pv">
                        {candidate.pv.map((move, n) => (
                          <button
                            key={n}
                            onClick={() => playLine(candidate.pv, n + 1)}
                            title={`Play variation through ${formatMove(move)}`}
                            aria-label={`Play variation through ${formatMove(move)}`}
                          >
                            {formatMove(move)}
                          </button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="analysis-empty">
                  {states[index].result
                    ? "Game over."
                    : "Waiting for a completed search."}
                </p>
              )}
            </section>
            <section className="analysis-panel analysis-history">
              <div className="analysis-section-heading">
                <h2>Move history</h2>
                <span>{moves.length} PLIES</span>
              </div>
              <div className="analysis-move-list">
                {moves.length ? (
                  moves.map((move, i) => {
                    const mark = moveMark(engine.results[i]?.move);
                    return (
                      <button
                        key={i}
                        className={index === i + 1 ? "is-current" : ""}
                        onClick={() => navigate(i + 1)}
                        aria-current={index === i + 1 ? "step" : undefined}
                        aria-label={`Move ${i + 1}, ${formatMove(move)}, ${mark.label}`}
                      >
                        <span
                          className={
                            states[i].turn === "orcas"
                              ? "analysis-score-hunter"
                              : "analysis-score-defender"
                          }
                        >
                          {i + 1}.
                        </span>{" "}
                        {formatMove(move)}{" "}
                        <b className={`mark-${mark.className}`}>{mark.mark}</b>
                      </button>
                    );
                  })
                ) : (
                  <p className="analysis-empty">No moves recorded.</p>
                )}
              </div>
              <div className="analysis-blunder-controls">
                <button onClick={() => nextBlunder(-1)}>
                  ‹ Previous blunder
                </button>
                <button onClick={() => nextBlunder(1)}>Next blunder ›</button>
              </div>
              {result && (
                <div className="analysis-move-detail">
                  <div className="analysis-section-heading">
                    <h3>
                      Move {index} · {formatMove(result.actual)}
                    </h3>
                    <span className={`mark-${currentMark.className}`}>
                      {currentMark.mark} {currentMark.label}
                    </span>
                  </div>
                  <div className="analysis-detail-grid">
                    <span>
                      Best <b>{result.best ? formatMove(result.best) : "—"}</b>
                    </span>
                    <span>
                      Before{" "}
                      <b className={evaluationTone(result.before)}>
                        {formatEvaluation(result.before)}
                      </b>
                    </span>
                    <span>
                      After{" "}
                      <b className={evaluationTone(result.after)}>
                        {formatEvaluation(result.after)}
                      </b>
                    </span>
                    <span>
                      Loss <b>{formatEvaluation(result.loss)}</b>
                    </span>
                  </div>
                  {result.explanations.map((text) => (
                    <p key={text}>{text}</p>
                  ))}
                </div>
              )}
            </section>
            <section className="analysis-panel analysis-summary">
              <div className="analysis-section-heading">
                <h2>Game summary</h2>
                <span>RELIABLE MOVES ONLY</span>
              </div>
              <div className="analysis-summary-table">
                <div className="analysis-summary-row analysis-summary-head">
                  <span>Side</span>
                  <span>Accuracy</span>
                  <span>Best</span>
                  <span>?!</span>
                  <span>?</span>
                  <span>??</span>
                </div>
                {(["orcas", "sharks"] as const).map((side) => {
                  const { reliable, accuracy } = summary(side);
                  return (
                    <div className="analysis-summary-row" key={side}>
                      <strong
                        className={
                          side === "orcas"
                            ? "analysis-score-hunter"
                            : "analysis-score-defender"
                        }
                      >
                        {labels.sides[side]}
                      </strong>
                      <span>{accuracy}</span>
                      {(
                        ["Best", "Inaccuracy", "Mistake", "Blunder"] as const
                      ).map((category) => {
                        const count = reliable.filter((move) =>
                          category === "Best"
                            ? move.loss === 0
                            : move.classification === category,
                        ).length;
                        return (
                          <button
                            key={category}
                            aria-label={`${labels.sides[side]} ${category}: ${count}`}
                            disabled={!count}
                            onClick={() => navigateCategory(side, category)}
                          >
                            {count}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
              <p>
                Accuracy is shown only when every move for that side has a
                reliable evaluation.
              </p>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
