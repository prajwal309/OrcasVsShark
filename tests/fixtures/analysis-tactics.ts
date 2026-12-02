import type { Move } from "@/lib/game/types";

type TacticalFixture = {
  game: "orcas" | "sharks";
  ply: number;
  best: Move;
  explanation: string;
};

// Legal positions from complete recorded games; expectations use two-ply minimax.
export const tacticalFixtures: TacticalFixture[] = [
  {
    game: "orcas",
    ply: 1,
    best: { kind: "step", from: "a1", to: "b2" },
    explanation: "Develop a hunter during placement.",
  },
  {
    game: "orcas",
    ply: 5,
    best: { kind: "step", from: "e1", to: "e2" },
    explanation: "Improve a hunter's position during placement.",
  },
  {
    game: "orcas",
    ply: 11,
    best: { kind: "capture", from: "a2", over: "a3", to: "a4" },
    explanation: "Take the available defender.",
  },
  {
    game: "orcas",
    ply: 17,
    best: { kind: "capture", from: "b2", over: "c3", to: "d4" },
    explanation: "Choose between competing capture opportunities.",
  },
  {
    game: "orcas",
    ply: 21,
    best: { kind: "capture", from: "d5", over: "c5", to: "b5" },
    explanation: "Capture while hunters have restricted mobility.",
  },
  {
    game: "orcas",
    ply: 39,
    best: { kind: "capture", from: "a5", over: "b5", to: "c5" },
    explanation: "Capture when two hunters are trapped.",
  },
  {
    game: "orcas",
    ply: 49,
    best: { kind: "capture", from: "c3", over: "c2", to: "c1" },
    explanation: "Win immediately with the fifth capture.",
  },
  {
    game: "orcas",
    ply: 55,
    best: { kind: "capture", from: "c3", over: "b3", to: "a3" },
    explanation: "Choose a winning capture among several threats.",
  },
  {
    game: "orcas",
    ply: 59,
    best: { kind: "capture", from: "c1", over: "b2", to: "a3" },
    explanation: "Win by capturing a threatened defender.",
  },
  {
    game: "orcas",
    ply: 61,
    best: { kind: "capture", from: "b1", over: "b2", to: "b3" },
    explanation: "Finish the endgame with a fifth capture.",
  },
  {
    game: "orcas",
    ply: 10,
    best: { kind: "place", to: "a4" },
    explanation: "Place a defender when a capture is threatened.",
  },
  {
    game: "orcas",
    ply: 16,
    best: { kind: "place", to: "d4" },
    explanation: "Respond to a capture threat in placement.",
  },
  {
    game: "orcas",
    ply: 24,
    best: { kind: "place", to: "c1" },
    explanation: "Defend against a threatened capture.",
  },
  {
    game: "orcas",
    ply: 30,
    best: { kind: "place", to: "c1" },
    explanation: "Choose a defensive placement among alternatives.",
  },
  {
    game: "orcas",
    ply: 40,
    best: { kind: "step", from: "b4", to: "a5" },
    explanation: "Move a defender in a restricted endgame.",
  },
  {
    game: "orcas",
    ply: 58,
    best: { kind: "step", from: "b3", to: "a3" },
    explanation: "Defend against an immediate winning capture.",
  },
  {
    game: "orcas",
    ply: 60,
    best: { kind: "step", from: "b2", to: "c1" },
    explanation: "Remove a defender from the threatened square.",
  },
  {
    game: "sharks",
    ply: 30,
    best: { kind: "place", to: "e1" },
    explanation: "Place to restrict hunters facing a capture threat.",
  },
  {
    game: "sharks",
    ply: 36,
    best: { kind: "place", to: "b2" },
    explanation: "Further restrict already trapped hunters.",
  },
  {
    game: "sharks",
    ply: 40,
    best: { kind: "step", from: "c4", to: "c5" },
    explanation: "Immobilize the last mobile hunter to win.",
  },
];
