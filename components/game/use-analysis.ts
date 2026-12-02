"use client";

import { useEffect, useRef, useState } from "react";
import type { AnalysisMode } from "@/lib/bagchal-zero/config";
import type {
  AnalysisReport,
  AnalysisResponse,
} from "@/lib/bagchal-zero/analysis.worker";
import type { GameState, Move } from "@/lib/game/types";

export function useAnalysis(states: GameState[], moves: Move[]) {
  const [results, setResults] = useState<(AnalysisReport | undefined)[]>([]);
  const [mode, setMode] = useState<AnalysisMode>("standard");
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState<number | null>(null);
  const [completed, setCompleted] = useState(0);
  const [message, setMessage] = useState("");
  const worker = useRef<Worker | null>(null);
  const active = useRef(false);
  const selected = useRef(0);
  const current = useRef<number | null>(null);
  const done = useRef(new Set<number>());
  const chosenMode = useRef<AnalysisMode>("standard");
  const forceIndex = useRef<number | null>(null);
  const requestId = useRef(0);

  function terminate() {
    worker.current?.terminate();
    worker.current = null;
    current.current = null;
  }
  function fail(text: string) {
    active.current = false;
    terminate();
    setBusy(false);
    setWorking(null);
    setMessage(text);
  }
  function schedule() {
    if (!active.current) return;
    const priority = selected.current;
    const next = !done.current.has(priority)
      ? priority
      : states.findIndex((_, i) => !done.current.has(i));
    if (next < 0) {
      active.current = false;
      setBusy(false);
      setWorking(null);
      return;
    }
    try {
      const instance =
        worker.current ??
        new Worker(
          new URL("../../lib/bagchal-zero/analysis.worker.ts", import.meta.url),
        );
      worker.current = instance;
      current.current = next;
      const request = ++requestId.current;
      setWorking(next);
      instance.onmessage = (event: MessageEvent<AnalysisResponse>) => {
        if (worker.current !== instance) return;
        const response = event.data;
        if (response.requestId !== request || current.current !== next) return;
        if (response.kind === "error") {
          fail(response.message);
          return;
        }
        if (
          response.report.index !== next ||
          response.report.mode !== chosenMode.current
        ) {
          fail("Analysis worker returned a result for the wrong position.");
          return;
        }
        setResults((previous) => {
          const old = previous[response.report.index];
          if (old && old.search.depth > response.report.search.depth)
            return previous;
          const updated = [...previous];
          updated[response.report.index] = response.report;
          return updated;
        });
        if (response.finished) {
          done.current.add(response.report.index);
          setCompleted(
            [...done.current].filter((i) => i < moves.length).length,
          );
          current.current = null;
          schedule();
        }
      };
      instance.onerror = () => {
        if (worker.current === instance)
          fail("Analysis worker failed. Please try again.");
      };
      instance.onmessageerror = () => {
        if (worker.current === instance)
          fail("Analysis worker returned an invalid response.");
      };
      instance.postMessage({
        requestId: request,
        state: states[next],
        move: moves[next],
        index: next,
        mode: chosenMode.current,
        force: forceIndex.current === next,
      });
      if (forceIndex.current === next) forceIndex.current = null;
    } catch {
      fail("Analysis is unavailable in this browser.");
    }
  }
  function resume() {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setMessage("");
    schedule();
  }
  function cancel() {
    active.current = false;
    terminate();
    setBusy(false);
    setWorking(null);
    setMessage("Analysis cancelled. Resume to continue.");
  }
  function prioritize(index: number) {
    selected.current = index;
    if (
      active.current &&
      current.current !== index &&
      !done.current.has(index)
    ) {
      terminate();
      schedule();
    }
  }
  function changeMode(value: AnalysisMode) {
    chosenMode.current = value;
    setMode(value);
    done.current.clear();
    setCompleted(0);
    setMessage("Select Resume analysis to use the new mode.");
  }
  function deepen(index: number) {
    chosenMode.current = "deep";
    setMode("deep");
    done.current.delete(index);
    selected.current = index;
    forceIndex.current = index;
    if (active.current) terminate();
    active.current = true;
    setBusy(true);
    setMessage("");
    schedule();
  }
  const initialStart = useRef(resume);
  useEffect(() => {
    const timer = window.setTimeout(() => initialStart.current(), 0);
    return () => {
      window.clearTimeout(timer);
      active.current = false;
      terminate();
    };
  }, []);
  return {
    results,
    mode,
    busy,
    working,
    completed,
    message,
    cancel,
    resume,
    prioritize,
    changeMode,
    deepen,
  };
}
