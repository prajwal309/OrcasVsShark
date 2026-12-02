import { it } from "vitest";
import { reconstructGame } from "@/lib/bagchal-zero/analysis";
import { searchPosition } from "@/lib/bagchal-zero/search";
import { createInitialState } from "@/lib/game/initial-state";
import type { Move } from "@/lib/game/types";
import victories from "../fixtures/victories.json";

const states = reconstructGame(
  victories.sharks as Move[],
  createInitialState(),
);
it("benchmarks bounded analysis search", async ({ bench }) => {
  for (const [name, position] of [
    ["opening", states[0]],
    ["middle", states[20]],
    ["endgame", states[states.length - 2]],
  ] as const) {
    await bench(name, () =>
      searchPosition(position, { maxDepth: 3, timeMs: 30 }),
    ).run({ time: 200, warmupTime: 50 });
  }
}, 15000);
