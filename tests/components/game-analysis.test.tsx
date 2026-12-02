import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GameAnalysis } from "@/components/game/game-analysis";
import { createInitialState } from "@/lib/game/initial-state";
import { reconstructGame, describeMove } from "@/lib/bagchal-zero/analysis";
import type { Move } from "@/lib/game/types";
import type { PositionSearch } from "@/lib/bagchal-zero/search";

class TestWorker {
  static instances: TestWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() {
    TestWorker.instances.push(this);
  }
  reply(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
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
  fireEvent.click(screen.getByRole("button", { name: "Next", exact: true }));
  expect(first.terminate).toHaveBeenCalledOnce();
  const second = TestWorker.instances[1];
  expect(second.postMessage).toHaveBeenCalledWith(
    expect.objectContaining({ index: 1 }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancel analysis" }));
  expect(second.terminate).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Resume analysis" }));
  expect(TestWorker.instances[2].postMessage).toHaveBeenCalledWith(
    expect.objectContaining({ index: 1 }),
  );
  fireEvent.click(screen.getByRole("button", { name: /Go to position 0/ }));
  expect(screen.getByText(/Position 0 \/ 2/)).toBeVisible();
  expect(screen.getByRole("button", { name: /Move 1, \+c3/ })).toHaveAttribute(
    "aria-current",
    "step",
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Play variation through +c3" }),
  );
  expect(screen.getByText(/exploring 1 alternative/)).toBeVisible();
  expect(states[0].board.c3).toBeUndefined();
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
