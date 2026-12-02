import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GameAnalysis } from "@/components/game/game-analysis";
import { AnalysisGraph } from "@/components/game/analysis-graph";
import { createInitialState } from "@/lib/game/initial-state";
import { reconstructGame, describeMove } from "@/lib/bagchal-zero/analysis";
import type { Move } from "@/lib/game/types";
import type { PositionSearch } from "@/lib/bagchal-zero/search";
import type { AnalysisRequest } from "@/lib/bagchal-zero/analysis.worker";

class TestWorker {
  static instances: TestWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  postMessage = vi.fn<(request: AnalysisRequest) => void>();
  terminate = vi.fn();
  constructor() {
    TestWorker.instances.push(this);
  }
  reply(data: Record<string, unknown>) {
    const requestId = this.postMessage.mock.calls.at(-1)?.[0].requestId;
    this.onmessage?.({ data: { requestId, ...data } } as MessageEvent);
  }
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  TestWorker.instances = [];
});

it("streams completed depths, prioritizes navigation, and resumes unfinished work", () => {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", TestWorker);
  const moves: Move[] = [
    { kind: "place", to: "c3" },
    { kind: "step", from: "a1", to: "a2" },
  ];
  const states = reconstructGame(moves, createInitialState());
  render(
    <GameAnalysis
      moves={moves}
      initialState={states[0]}
      theme="tigers-goats"
      onClose={() => {}}
    />,
  );
  act(() => vi.runAllTimers());
  const first = TestWorker.instances[0];
  expect(first.postMessage.mock.calls[0][0].state).toEqual(states[0]);
  const search: PositionSearch = {
    candidates: [{ move: moves[0], score: 300, pv: [moves[0]] }],
    depth: 1,
    nodes: 21,
    complete: false,
    terminalScore: null,
  };
  act(() =>
    first.reply({
      kind: "result",
      report: {
        index: 0,
        mode: "standard",
        search,
        move: describeMove(states[0], moves[0], 0, search),
      },
      finished: false,
    }),
  );
  expect(screen.getByText("1 / 20")).toBeVisible();
  expect(
    screen.getByRole("meter", { name: "Position evaluation" }),
  ).toHaveAttribute("aria-valuetext", expect.stringContaining("+1.00"));
  const bar = screen.getByRole("meter", { name: "Position evaluation" });
  const zero = bar.querySelector(".analysis-eval-zero");
  expect(zero).toBeInTheDocument();
  expect(bar.querySelector("strong")).toHaveClass("analysis-score-hunter");
  expect(
    screen
      .getByRole("button", { name: "c3, empty" })
      .querySelector(".analysis-best-ring"),
  ).toBeInTheDocument();
  expect(
    parseFloat(
      bar.querySelector<HTMLElement>(".analysis-eval-hunter")!.style.height,
    ),
  ).toBeGreaterThan(50);
  fireEvent.click(screen.getByRole("button", { name: /^Next$/ }));
  expect(first.terminate).toHaveBeenCalledOnce();
  const second = TestWorker.instances[1];
  expect(second.postMessage).toHaveBeenCalledWith(
    expect.objectContaining({ index: 1, state: states[1] }),
  );
  act(() =>
    second.reply({
      requestId: first.postMessage.mock.calls[0][0].requestId,
      kind: "result",
      report: { index: 1, mode: "standard", search },
      finished: true,
    }),
  );
  expect(screen.getByText("Position 1 / 2")).toBeVisible();
  expect(bar.querySelector("strong")).toHaveTextContent("—");
  const secondSearch = {
    ...search,
    candidates: [{ move: moves[1], score: -300, pv: [moves[1]] }],
  };
  act(() =>
    second.reply({
      kind: "result",
      report: {
        index: 1,
        mode: "standard",
        search: secondSearch,
        move: describeMove(states[1], moves[1], 1, secondSearch),
      },
      finished: false,
    }),
  );
  expect(bar.querySelector(".analysis-eval-zero")).toBe(zero);
  expect(bar.querySelector("strong")).toHaveClass("analysis-score-defender");
  expect(
    screen
      .getByRole("button", { name: "a1, tiger" })
      .querySelector(".analysis-best-ring"),
  ).toBeInTheDocument();
  expect(
    screen
      .getByRole("button", { name: "a2, empty" })
      .querySelector(".analysis-best-ring"),
  ).toBeInTheDocument();
  expect(
    parseFloat(
      bar.querySelector<HTMLElement>(".analysis-eval-hunter")!.style.height,
    ),
  ).toBeLessThan(50);
  act(() =>
    second.reply({
      kind: "result",
      report: {
        index: 1,
        mode: "standard",
        search: {
          ...secondSearch,
          candidates: [{ ...secondSearch.candidates[0], score: 0 }],
        },
        move: null,
      },
      finished: false,
    }),
  );
  expect(bar.querySelector(".analysis-eval-zero")).toBe(zero);
  expect(bar.querySelector("strong")).toHaveClass("analysis-score-balanced");
  expect(bar.querySelector(".analysis-eval-hunter")).toHaveStyle({
    height: "50%",
  });
  fireEvent.click(screen.getByRole("button", { name: "Cancel analysis" }));
  expect(second.terminate).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Resume analysis" }));
  expect(TestWorker.instances[2].postMessage).toHaveBeenCalledWith(
    expect.objectContaining({ index: 1 }),
  );
  fireEvent.click(screen.getByRole("button", { name: /Go to position 0/ }));
  expect(screen.getByText(/Position 0 \/ 2/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Move 1, \+c3/ }));
  expect(screen.getByText(/Position 1 \/ 2/)).toBeVisible();
  expect(screen.getByRole("button", { name: "c3, goat" })).toBeVisible();
  expect(screen.getByRole("button", { name: /Move 1, \+c3/ })).toHaveAttribute(
    "aria-current",
    "step",
  );
  fireEvent.click(screen.getByRole("button", { name: /Go to position 0/ }));
  fireEvent.click(
    screen.getByRole("button", { name: "Play variation through +c3" }),
  );
  expect(screen.getByText(/exploring 1 alternative/)).toBeVisible();
  expect(states[0].board.c3).toBeUndefined();
});

it("rejects a worker response associated with the wrong position", () => {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", TestWorker);
  render(
    <GameAnalysis
      moves={[{ kind: "place", to: "c3" }]}
      initialState={createInitialState()}
      theme="ocean"
      onClose={() => {}}
    />,
  );
  act(() => vi.runAllTimers());
  act(() =>
    TestWorker.instances[0].reply({
      kind: "result",
      report: { index: 1, mode: "standard" },
      finished: true,
    }),
  );
  expect(screen.getByRole("status")).toHaveTextContent(
    "Analysis worker returned a result for the wrong position.",
  );
});

it("navigates recorded positions, blunders, and alternative lines without changing history", () => {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", TestWorker);
  const moves: Move[] = [
    { kind: "place", to: "c3" },
    { kind: "step", from: "a1", to: "a2" },
  ];
  const original = structuredClone(moves);
  const states = reconstructGame(moves, createInitialState());
  render(
    <GameAnalysis
      moves={moves}
      initialState={states[0]}
      theme="ocean"
      onClose={() => {}}
    />,
  );
  act(() => vi.runAllTimers());
  const worker = TestWorker.instances[0];
  for (let index = 0; index < 2; index++) {
    const search: PositionSearch = {
      candidates: [{ move: moves[index], score: 0, pv: [moves[index]] }],
      depth: 3,
      nodes: 100,
      complete: true,
      terminalScore: null,
    };
    const move = {
      ...describeMove(states[index], moves[index], index, search),
      classification: "Blunder" as const,
      provisional: false,
    };
    act(() =>
      worker.reply({
        kind: "result",
        report: { index, mode: "standard", search, move },
        finished: true,
      }),
    );
  }
  fireEvent.click(screen.getByRole("button", { name: /Next blunder/ }));
  expect(screen.getByText("Position 1 / 2")).toBeVisible();
  expect(screen.getByRole("button", { name: "c3, shark" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Next blunder/ }));
  expect(screen.getByText("Position 2 / 2")).toBeVisible();
  expect(screen.getByRole("button", { name: "a2, orca" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "‹ Previous blunder" }));
  expect(screen.getByText("Position 1 / 2")).toBeVisible();
  fireEvent.keyDown(window, { key: "ArrowLeft" });
  expect(screen.getByText("Position 0 / 2")).toBeVisible();
  fireEvent.keyDown(window, { key: "ArrowRight" });
  expect(screen.getByText("Position 1 / 2")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Last" }));
  expect(screen.getByText("Position 2 / 2")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "First" }));
  expect(screen.getByText("Position 0 / 2")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "b2, empty" }));
  expect(screen.getByText(/exploring 1 alternative/)).toBeVisible();
  fireEvent.click(
    screen.getByRole("button", { name: /Return to game position/ }),
  );
  expect(screen.getByRole("button", { name: "b2, empty" })).toBeVisible();
  expect(moves).toEqual(original);
});

it("shows a symmetric zero baseline and navigates graph positions", () => {
  const onNavigate = vi.fn();
  const { container } = render(
    <AnalysisGraph
      scores={[300, -300, 0]}
      results={[]}
      moves={[
        { kind: "place", to: "c3" },
        { kind: "step", from: "a1", to: "a2" },
      ]}
      index={1}
      onNavigate={onNavigate}
    />,
  );
  const baseline = container.querySelector(".analysis-chart-zero");
  expect(baseline).toHaveAttribute("y1", "75");
  expect(baseline).toHaveAttribute("y2", "75");
  expect(
    container.querySelector(".analysis-chart-positive"),
  ).toBeInTheDocument();
  expect(
    container.querySelector(".analysis-chart-negative"),
  ).toBeInTheDocument();
  expect(screen.getByText("−1.00", { selector: "b" })).toHaveClass(
    "analysis-score-defender",
  );
  const point = screen.getByRole("button", { name: "Go to position 2: 0.00" });
  fireEvent.mouseEnter(point);
  expect(screen.getByText(/change \+1.00/, { selector: "span" })).toBeVisible();
  fireEvent.click(point);
  expect(onNavigate).toHaveBeenCalledWith(2);
});

it("cancels the worker and ignores stale responses", () => {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", TestWorker);
  render(
    <GameAnalysis
      moves={[{ kind: "place", to: "c3" }]}
      initialState={createInitialState()}
      theme="ocean"
      onClose={() => {}}
    />,
  );
  act(() => vi.runAllTimers());
  const worker = TestWorker.instances[0];
  expect(worker.postMessage).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Cancel analysis" }));
  expect(worker.terminate).toHaveBeenCalledOnce();
  act(() =>
    worker.onmessage?.({
      data: { kind: "error", message: "stale" },
    } as MessageEvent),
  );
  expect(screen.getByRole("status")).toHaveTextContent("Analysis cancelled.");
});
